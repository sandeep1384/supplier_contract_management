from fastapi import APIRouter, Query

from app.api.deps import DB, CurrentUser, NotifierDep, ProcurementUser, Today
from app.domain.renewal_rules import RenewalStatus
from app.errors import NotFound
from app.schemas.admin import AuditOut
from app.schemas.common import Page
from app.schemas.contract import AlertOut, ContractCreate, ContractListItem, ContractOut, ContractUpdate
from app.schemas.renewal import DecisionIn, DecisionOut
from app.services import contracts as contract_service
from app.services import decisions as decision_service
from app.services import renewal_engine
from app.services.audit import audit_query
from app.services.pagination import paginate_audit

router = APIRouter(prefix="/contracts", tags=["contracts"])


@router.get("", response_model=Page[ContractListItem])
def list_contracts(
    db: DB,
    user: CurrentUser,
    today: Today,
    window: int | None = Query(None, description="30, 60, 90 or 180 days"),
    division: str | None = None,
    status: RenewalStatus | None = None,
    owner_id: int | None = None,
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=200),
) -> Page[ContractListItem]:
    return contract_service.list_contracts(
        db, user, today, window=window, division=division, status=status, owner_id=owner_id, q=q, page=page, size=size
    )


@router.post("", response_model=ContractOut, status_code=201)
def create_contract(body: ContractCreate, db: DB, user: ProcurementUser, today: Today, notifier: NotifierDep) -> ContractOut:
    contract = contract_service.create_contract(db, body, user.id, today, notifier)
    return contract_service.contract_detail(db, user, contract, today)


@router.get("/{contract_id}", response_model=ContractOut)
def get_contract(contract_id: int, db: DB, user: CurrentUser, today: Today) -> ContractOut:
    contract = contract_service.get_visible_contract(db, user, contract_id)
    return contract_service.contract_detail(db, user, contract, today)


@router.put("/{contract_id}", response_model=ContractOut)
def update_contract(
    contract_id: int, body: ContractUpdate, db: DB, user: ProcurementUser, today: Today, notifier: NotifierDep
) -> ContractOut:
    contract = contract_service.get_visible_contract(db, user, contract_id)
    contract = contract_service.update_contract(db, contract, body, user.id, today, notifier)
    return contract_service.contract_detail(db, user, contract, today)


@router.get("/{contract_id}/alerts", response_model=list[AlertOut])
def get_alerts(contract_id: int, db: DB, user: CurrentUser, today: Today) -> list[AlertOut]:
    contract = contract_service.get_visible_contract(db, user, contract_id)
    return renewal_engine.alert_timeline(db, contract, today)


@router.get("/{contract_id}/decision", response_model=DecisionOut)
def get_decision(contract_id: int, db: DB, user: CurrentUser) -> DecisionOut:
    contract = contract_service.get_visible_contract(db, user, contract_id)
    decision = renewal_engine.current_decision(db, contract)
    if decision is None:
        raise NotFound("No decision recorded for the current term")
    return decision_service.decision_out(decision, contract)


@router.post("/{contract_id}/decision", response_model=DecisionOut, status_code=201)
def record_decision(
    contract_id: int, body: DecisionIn, db: DB, user: CurrentUser, today: Today, notifier: NotifierDep
) -> DecisionOut:
    contract = contract_service.get_visible_contract(db, user, contract_id)
    return decision_service.record_decision(db, contract, user, body, today, notifier)


@router.get("/{contract_id}/audit", response_model=Page[AuditOut])
def get_contract_audit(
    contract_id: int,
    db: DB,
    user: CurrentUser,
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=200),
) -> Page[AuditOut]:
    contract_service.get_visible_contract(db, user, contract_id)
    return paginate_audit(db, audit_query(contract_id=contract_id), page, size)
