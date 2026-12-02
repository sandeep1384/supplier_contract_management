"""Contract service: register, update, read and list contracts."""

from datetime import date
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, aliased, contains_eager

from app.domain import renewal_rules as rr
from app.domain.renewal_rules import RenewalStatus
from app.errors import Conflict, NotFound, ValidationFailed
from app.models import Contract, ContractStatus, Supplier, Tier, User
from app.schemas.common import Page, SupplierOut, UserRef
from app.schemas.contract import (
    ContractCore,
    ContractCreate,
    ContractListItem,
    ContractOut,
    ContractUpdate,
    Permissions,
    RenewalInfo,
)
from app.services import access, app_settings, audit, renewal_engine
from app.services.decisions import decision_out
from app.services.notifications import Notifier
from app.services.renewal_queries import due_within, renewal_status
from app.services.tasks import close_open_tasks

KEY_FIELDS = (
    "title", "supplier_id", "owner_id", "division", "start_date", "end_date", "notice_days",
    "auto_renew", "value", "tier", "review_lead_days", "confidential", "status",
)  # fmt: skip
NULLABLE_FIELDS = {"review_lead_days"}
WINDOWS = (30, 60, 90, 180)


# --- validation ----------------------------------------------------------------------------------


def validate_terms(
    *, start_date: date, end_date: date, notice_days: int, tier: Tier, review_lead_days: int | None
) -> None:
    """Cross-field rules shared by create, update and CSV import (mirrors the DB CHECK constraints)."""
    errors: dict[str, str] = {}
    if end_date <= start_date:
        errors["end_date"] = "End date must be after the start date"
    if not 0 <= notice_days <= 365:
        errors["notice_days"] = "Notice period must be 0-365 days"
    if tier == Tier.high and review_lead_days is None:
        errors["review_lead_days"] = "High-tier contracts need a first review 120-180 days before expiry"
    if tier == Tier.standard and review_lead_days is not None:
        errors["review_lead_days"] = "Review lead days only apply to high-tier contracts"
    if errors:
        raise ValidationFailed(errors)


def _supplier(db: Session, erp_supplier_id: str) -> Supplier:
    supplier = db.scalar(select(Supplier).where(Supplier.erp_supplier_id == erp_supplier_id))
    if supplier is None:
        raise ValidationFailed({"erp_supplier_id": "Unknown ERP supplier ID; suppliers come from the ERP mirror"})
    return supplier


def _user(db: Session, user_id: int, field: str = "owner_id") -> User:
    user = db.get(User, user_id)
    if user is None:
        raise ValidationFailed({field: "Unknown user"})
    return user


def _snapshot(contract: Contract) -> dict[str, Any]:
    return {name: getattr(contract, name) for name in KEY_FIELDS}


# --- commands ------------------------------------------------------------------------------------


def insert_contract(db: Session, data: ContractCreate, actor_id: int, today: date, notifier: Notifier) -> Contract:
    """Validate, insert, audit and run the renewal engine for one contract. Does not commit."""
    validate_terms(
        start_date=data.start_date,
        end_date=data.end_date,
        notice_days=data.notice_days,
        tier=data.tier,
        review_lead_days=data.review_lead_days,
    )
    supplier = _supplier(db, data.erp_supplier_id)
    owner = _user(db, data.owner_id)
    if db.scalar(select(Contract.id).where(Contract.contract_ref == data.contract_ref)):
        raise Conflict(f"Contract reference {data.contract_ref} already exists")

    contract = Contract(
        **data.model_dump(exclude={"erp_supplier_id", "owner_id"}),
        supplier=supplier,
        owner=owner,
        status=ContractStatus.active,
    )
    db.add(contract)
    db.flush()
    audit.record(
        db,
        "contract.created",
        business_date=today,
        actor_id=actor_id,
        contract_id=contract.id,
        details={"contract_ref": contract.contract_ref, "fields": _snapshot(contract)},
    )
    renewal_engine.process_contract(db, contract, today, app_settings.get_rules(db), notifier)
    return contract


def create_contract(db: Session, data: ContractCreate, actor_id: int, today: date, notifier: Notifier) -> Contract:
    contract = insert_contract(db, data, actor_id, today, notifier)
    db.commit()
    return contract


def update_contract(
    db: Session, contract: Contract, data: ContractUpdate, actor_id: int, today: date, notifier: Notifier
) -> Contract:
    """Change key fields; every change is logged old -> new (REG-05)."""
    incoming = data.model_dump(exclude_unset=True)
    empty = {f: f"{f} cannot be empty" for f, v in incoming.items() if v is None and f not in NULLABLE_FIELDS}
    if empty:
        raise ValidationFailed(empty)

    if "erp_supplier_id" in incoming:
        incoming["supplier_id"] = _supplier(db, incoming.pop("erp_supplier_id")).id
    if "owner_id" in incoming:
        _user(db, incoming["owner_id"])
    if incoming.get("tier") == Tier.standard and "review_lead_days" not in incoming:
        incoming["review_lead_days"] = None  # moving to standard tier drops the early review

    terms = ("start_date", "end_date", "notice_days", "tier", "review_lead_days")
    validate_terms(**{f: incoming.get(f, getattr(contract, f)) for f in terms})

    previous_term = contract.end_date
    changes: dict[str, dict[str, Any]] = {}
    for name, new in incoming.items():
        old = getattr(contract, name)
        if old != new:
            changes[name] = {"old": old, "new": new}
            setattr(contract, name, new)
    if not changes:
        return contract

    db.flush()
    db.refresh(contract)  # reload generated notice_deadline and relationships
    if contract.status == ContractStatus.closed:
        close_open_tasks(db, contract, today, reason="contract closed", actor_id=actor_id)
    elif contract.end_date != previous_term:
        close_open_tasks(
            db, contract, today, reason="end date changed; new term", actor_id=actor_id, term_end_date=previous_term
        )

    audit.record(
        db, "contract.updated", business_date=today, actor_id=actor_id, contract_id=contract.id, details={"changes": changes}
    )
    renewal_engine.process_contract(db, contract, today, app_settings.get_rules(db), notifier)
    db.commit()
    return contract


# --- queries -------------------------------------------------------------------------------------


def get_visible_contract(db: Session, user: User, contract_id: int) -> Contract:
    """404 for unknown ids and for contracts the user may not see, with no hint that they exist (ACC-02)."""
    contract = db.scalar(select(Contract).where(Contract.id == contract_id, access.visibility_clause(user)))
    if contract is None:
        raise NotFound("Contract not found")
    return contract


def contract_detail(db: Session, user: User, contract: Contract, today: date) -> ContractOut:
    rules = app_settings.get_rules(db)
    status = RenewalStatus(db.scalar(select(renewal_status(today, rules)).where(Contract.id == contract.id)))
    decision = renewal_engine.current_decision(db, contract)
    deadline = rr.next_deadline(today, contract.end_date, contract.notice_days)
    days = (deadline - today).days
    core = ContractCore.model_validate(contract).model_dump()
    return ContractOut(
        **core,
        supplier=SupplierOut.model_validate(contract.supplier),
        owner=UserRef.model_validate(contract.owner),
        renewal=RenewalInfo(
            status=status,
            severity=rr.severity(status, days),
            next_deadline=deadline,
            days_to_next_deadline=days,
            escalation_date=rr.escalation_date(contract.end_date, contract.notice_days, rules),
            decision=decision_out(decision, contract) if decision else None,
        ),
        permissions=Permissions(
            can_edit=access.can_edit(user),
            can_decide=access.can_decide(user, contract)
            and status not in (RenewalStatus.decided, RenewalStatus.closed),
        ),
        alerts=renewal_engine.alert_timeline(db, contract, today),
    )


def list_contracts(
    db: Session,
    user: User,
    today: date,
    *,
    window: int | None = None,
    division: str | None = None,
    status: RenewalStatus | None = None,
    owner_id: int | None = None,
    q: str | None = None,
    page: int = 1,
    size: int = 50,
) -> Page[ContractListItem]:
    """Renewals dashboard list (REN-08, DASH-02), filtered by access in SQL."""
    if window is not None and window not in WINDOWS:
        raise ValidationFailed({"window": f"Window must be one of {', '.join(map(str, WINDOWS))} days"})

    owner = aliased(User)
    status_expr = renewal_status(today, app_settings.get_rules(db))
    filters = [access.visibility_clause(user)]
    if window is not None:
        filters.append(due_within(today, window))
    if division:
        filters.append(Contract.division == division)
    if owner_id is not None:
        filters.append(Contract.owner_id == owner_id)
    if status is not None:
        filters.append(status_expr == status.value)
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Contract.contract_ref.ilike(pattern),
                Contract.title.ilike(pattern),
                Supplier.name.ilike(pattern),
                Supplier.erp_supplier_id.ilike(pattern),
            )
        )

    def joined(stmt):
        return stmt.join(Supplier, Supplier.id == Contract.supplier_id).join(owner, owner.id == Contract.owner_id)

    total = db.scalar(joined(select(func.count(Contract.id))).where(*filters)) or 0
    rows = db.execute(
        joined(select(Contract, status_expr.label("renewal_status")))
        .options(contains_eager(Contract.supplier), contains_eager(Contract.owner.of_type(owner)))
        .where(*filters)
        .order_by(Contract.notice_deadline, Contract.id)
        .limit(size)
        .offset((page - 1) * size)
    ).all()

    items = []
    for contract, status_value in rows:
        renewal = RenewalStatus(status_value)
        days = (rr.next_deadline(today, contract.end_date, contract.notice_days) - today).days
        items.append(
            ContractListItem(
                id=contract.id,
                contract_ref=contract.contract_ref,
                title=contract.title,
                supplier_name=contract.supplier.name,
                owner_name=contract.owner.name,
                division=contract.division,
                end_date=contract.end_date,
                notice_deadline=contract.notice_deadline,
                auto_renew=contract.auto_renew,
                tier=contract.tier,
                renewal_status=renewal,
                severity=rr.severity(renewal, days),
                days_to_next_deadline=days,
            )
        )
    return Page[ContractListItem](items=items, page=page, size=size, total=total)
