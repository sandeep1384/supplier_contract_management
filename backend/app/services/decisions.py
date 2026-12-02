"""Decision service (Flow 2): a person records Renew / Renegotiate / Exit for the current term."""

from datetime import date

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import Conflict, Forbidden
from app.models import Contract, ContractStatus, DecisionType, RenewalDecision, User
from app.schemas.renewal import DecidedBy, DecisionIn, DecisionOut, PersonRef
from app.services import access, audit
from app.services.notifications import Notifier
from app.services.renewal_engine import current_decision
from app.services.tasks import close_open_tasks


def next_step(decision: DecisionType, contract: Contract) -> str:
    if decision == DecisionType.exit:
        if contract.notice_days > 0:
            return f"Procurement serves notice to the supplier by {contract.notice_deadline.isoformat()}"
        return f"Procurement confirms the contract ends on {contract.end_date.isoformat()}"
    return "Procurement opens the renewal request in the approval workflow"


def decision_out(decision: RenewalDecision, contract: Contract) -> DecisionOut:
    on_behalf = decision.on_behalf_user
    return DecisionOut(
        id=decision.id,
        contract_id=decision.contract_id,
        term_end_date=decision.term_end_date,
        decision=decision.decision,
        reason=decision.reason,
        decided_by=DecidedBy(
            id=decision.decider.id,
            name=decision.decider.name,
            on_behalf_of=PersonRef(id=on_behalf.id, name=on_behalf.name) if on_behalf else None,
        ),
        decided_at=decision.decided_at,
        next_step=next_step(decision.decision, contract),
    )


def record_decision(
    db: Session, contract: Contract, user: User, data: DecisionIn, today: date, notifier: Notifier
) -> DecisionOut:
    if not access.can_decide(user, contract):
        raise Forbidden("You cannot record a decision for this contract")
    if contract.status != ContractStatus.active:
        raise Conflict("This contract is closed")
    if current_decision(db, contract) is not None:
        raise Conflict("A decision is already recorded for this term")

    on_behalf_of = contract.owner_id if access.acts_as_delegate(user, contract) else None
    decision = RenewalDecision(
        contract_id=contract.id,
        term_end_date=contract.end_date,
        decision=data.decision,
        reason=data.reason,
        decided_by=user.id,
        on_behalf_of=on_behalf_of,
    )
    db.add(decision)
    close_open_tasks(db, contract, today, reason="decision recorded", actor_id=user.id, term_end_date=contract.end_date)

    subject = f"[Renewal] Decision recorded: {data.decision.value.title()} - {contract.contract_ref} {contract.title}"
    body = (
        f"{user.name} recorded '{data.decision.value}' for {contract.contract_ref} (term ending "
        f"{contract.end_date.isoformat()}).\nReason: {data.reason}\nNext step: {next_step(data.decision, contract)}"
    )
    recipients = dict.fromkeys([get_settings().procurement_mailbox, contract.owner.email])
    for email in recipients:
        notifier.send(to=email, subject=subject, body=body, sent_on=today, contract_id=contract.id)

    audit.record(
        db,
        "decision.recorded",
        business_date=today,
        actor_id=user.id,
        contract_id=contract.id,
        details={
            "decision": data.decision,
            "reason": data.reason,
            "term_end_date": contract.end_date,
            "on_behalf_of": on_behalf_of,
        },
    )
    try:
        db.commit()
    except IntegrityError as exc:  # another request recorded a decision first
        db.rollback()
        raise Conflict("A decision is already recorded for this term") from exc
    db.refresh(decision)
    return decision_out(decision, contract)
