"""Renewal engine: the daily check (Flow 1). It sends reminders, escalates and flags missed dates.

It never renews, approves or changes a contract's status (REN-06): only a person records a decision.
Every step is idempotent (alerts are keyed by contract + kind + milestone + term), so the job can
re-run or catch up after downtime without sending duplicates.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from sqlalchemy import and_, select
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.domain import renewal_rules as rr
from app.models import (
    AlertStatus,
    Contract,
    ContractStatus,
    DecisionTask,
    RenewalAlert,
    RenewalDecision,
    TaskStatus,
    User,
)
from app.schemas.contract import AlertOut
from app.services import app_settings, audit
from app.services.notifications import Notifier, render_alert
from app.services.renewal_queries import decided_this_term, expired_alert_sent, first_reminder_date

_UNSET = object()


@dataclass
class ContractOutcome:
    alerts_sent: int = 0
    escalated: bool = False


@dataclass
class RunResult:
    business_date: date
    contracts_checked: int = 0
    alerts_sent: int = 0
    escalations: int = 0


def run_daily(db: Session, today: date, notifier: Notifier) -> RunResult:
    """Check every active, undecided contract whose reminders have started. Caller commits."""
    rules = app_settings.get_rules(db)
    result = RunResult(business_date=today)

    candidates = db.scalars(
        select(Contract)
        .options(joinedload(Contract.owner), joinedload(Contract.supplier))
        .where(
            Contract.status == ContractStatus.active,
            ~decided_this_term(),
            ~expired_alert_sent(),  # fully processed terms drop out of the daily scan
            first_reminder_date(rules) <= today,
        )
        .order_by(Contract.id)
    ).all()
    if not candidates:
        return result

    ids = [c.id for c in candidates]
    same_term = and_(Contract.id == RenewalAlert.contract_id, Contract.end_date == RenewalAlert.term_end_date)
    recorded: dict[int, set[tuple[str, date]]] = defaultdict(set)
    for contract_id, kind, milestone in db.execute(
        select(RenewalAlert.contract_id, RenewalAlert.kind, RenewalAlert.milestone_date)
        .join(Contract, same_term)
        .where(RenewalAlert.contract_id.in_(ids))
    ):
        recorded[contract_id].add((kind, milestone))

    open_tasks = {
        t.contract_id: t
        for t in db.scalars(
            select(DecisionTask)
            .join(Contract, and_(Contract.id == DecisionTask.contract_id, Contract.end_date == DecisionTask.term_end_date))
            .where(DecisionTask.contract_id.in_(ids), DecisionTask.status == TaskStatus.open)
        )
    }

    for contract in candidates:
        outcome = process_contract(
            db, contract, today, rules, notifier, recorded=recorded[contract.id], open_task=open_tasks.get(contract.id)
        )
        result.contracts_checked += 1
        result.alerts_sent += outcome.alerts_sent
        result.escalations += int(outcome.escalated)
    return result


def process_contract(
    db: Session,
    contract: Contract,
    today: date,
    rules: rr.RenewalRules,
    notifier: Notifier,
    *,
    recorded: set[tuple[str, date]] | None = None,
    open_task: DecisionTask | None | object = _UNSET,
) -> ContractOutcome:
    """Run the renewal rules for one contract on one business date. Caller commits."""
    outcome = ContractOutcome()
    if contract.status != ContractStatus.active or current_decision(db, contract) is not None:
        return outcome

    schedule = rr.reminder_schedule(contract.end_date, contract.notice_days, contract.review_lead_days, rules)
    if today < schedule[0].date:
        return outcome

    if recorded is None:
        recorded = _recorded_alerts(db, contract)
    task = _open_task(db, contract) if open_task is _UNSET else open_task
    if task is None:
        task = _create_task(db, contract, today)

    # 1. Reminders: send the latest due one per series, record older ones as skipped.
    to_send, to_skip = rr.plan_reminders(schedule, today, recorded)
    for milestone in to_skip:
        _store_alert(db, contract, milestone.kind, milestone.date, AlertStatus.skipped, today, [], recorded)
    for milestone in to_send:
        _send_alert(db, notifier, contract, milestone.kind, milestone.date, today, _recipients(contract.owner), recorded)
        outcome.alerts_sent += 1

    # 2. Escalation to the owner's manager when no decision by the escalation date (REN-05).
    escalation_on = rr.escalation_date(contract.end_date, contract.notice_days, rules)
    if today >= escalation_on and task.escalated_on is None and (rr.ESCALATION, escalation_on) not in recorded:
        manager = contract.owner.manager
        task.escalated_on = today
        task.escalated_to = manager.id if manager else None
        recipients = _recipients(contract.owner, include_manager=True)
        _send_alert(db, notifier, contract, rr.ESCALATION, escalation_on, today, recipients, recorded)
        audit.record(
            db,
            "task.escalated",
            business_date=today,
            contract_id=contract.id,
            details={"task_id": task.id, "escalated_to": task.escalated_to, "escalation_date": escalation_on},
        )
        outcome.alerts_sent += 1
        outcome.escalated = True

    # 3. Urgent alerts once a deadline has passed undecided. Status is never changed to renewed.
    urgent: list[tuple[str, date]] = []
    if contract.notice_days > 0 and today > contract.notice_deadline:
        urgent.append((rr.NOTICE_MISSED, contract.notice_deadline))
    if today > contract.end_date:
        urgent.append((rr.EXPIRED_UNDECIDED, contract.end_date))
    for kind, milestone in urgent:
        if (kind, milestone) not in recorded:
            recipients = _recipients(contract.owner, include_manager=True)
            _send_alert(db, notifier, contract, kind, milestone, today, recipients, recorded)
            outcome.alerts_sent += 1

    return outcome


def current_decision(db: Session, contract: Contract) -> RenewalDecision | None:
    return db.scalar(
        select(RenewalDecision).where(
            RenewalDecision.contract_id == contract.id, RenewalDecision.term_end_date == contract.end_date
        )
    )


def alert_timeline(db: Session, contract: Contract, today: date) -> list[AlertOut]:
    """Sent and skipped alerts for the current term, plus the reminders still planned (REN-02, REN-03)."""
    rows = db.scalars(
        select(RenewalAlert).where(
            RenewalAlert.contract_id == contract.id, RenewalAlert.term_end_date == contract.end_date
        )
    ).all()
    items = [
        AlertOut(kind=a.kind, milestone_date=a.milestone_date, status=a.status.value, sent_on=a.sent_on, recipients=a.recipients)
        for a in rows
    ]
    if contract.status == ContractStatus.active and current_decision(db, contract) is None:
        rules = app_settings.get_rules(db)
        recorded = {(a.kind, a.milestone_date) for a in rows}
        planned = [
            (m.kind, m.date)
            for m in rr.reminder_schedule(contract.end_date, contract.notice_days, contract.review_lead_days, rules)
        ]
        planned.append((rr.ESCALATION, rr.escalation_date(contract.end_date, contract.notice_days, rules)))
        items += [
            AlertOut(kind=kind, milestone_date=day, status="planned")
            for kind, day in planned
            if (kind, day) not in recorded and day >= today
        ]
    return sorted(items, key=lambda a: (a.milestone_date, a.kind))


# --- helpers -------------------------------------------------------------------------------------


def _recipients(owner: User, *, include_manager: bool = False) -> list[str]:
    """Owner, their active delegate (REN-09), optionally their manager, and Procurement."""
    emails = [owner.email]
    if owner.active_delegate:
        emails.append(owner.active_delegate.email)
    if include_manager and owner.manager:
        emails.append(owner.manager.email)
    emails.append(get_settings().procurement_mailbox)
    return list(dict.fromkeys(emails))


def _recorded_alerts(db: Session, contract: Contract) -> set[tuple[str, date]]:
    rows = db.execute(
        select(RenewalAlert.kind, RenewalAlert.milestone_date).where(
            RenewalAlert.contract_id == contract.id, RenewalAlert.term_end_date == contract.end_date
        )
    )
    return {(kind, milestone) for kind, milestone in rows}


def _open_task(db: Session, contract: Contract) -> DecisionTask | None:
    return db.scalar(
        select(DecisionTask).where(
            DecisionTask.contract_id == contract.id,
            DecisionTask.term_end_date == contract.end_date,
            DecisionTask.status == TaskStatus.open,
        )
    )


def _create_task(db: Session, contract: Contract, today: date) -> DecisionTask:
    due = contract.notice_deadline if contract.notice_days > 0 else contract.end_date
    task = DecisionTask(
        contract_id=contract.id,
        assignee_id=contract.owner_id,
        due_date=due,
        status=TaskStatus.open,
        term_end_date=contract.end_date,
    )
    db.add(task)
    db.flush()
    audit.record(
        db,
        "task.created",
        business_date=today,
        contract_id=contract.id,
        details={"task_id": task.id, "assignee_id": contract.owner_id, "due_date": due},
    )
    return task


def _store_alert(
    db: Session,
    contract: Contract,
    kind: str,
    milestone: date,
    status: AlertStatus,
    today: date,
    recipients: list[str],
    recorded: set[tuple[str, date]],
) -> None:
    db.add(
        RenewalAlert(
            contract_id=contract.id,
            kind=kind,
            milestone_date=milestone,
            term_end_date=contract.end_date,
            status=status,
            sent_on=today if status == AlertStatus.sent else None,
            recipients=recipients,
        )
    )
    recorded.add((kind, milestone))
    audit.record(
        db,
        f"alert.{status.value}",
        business_date=today,
        contract_id=contract.id,
        details={"kind": kind, "milestone_date": milestone, "recipients": recipients},
    )


def _send_alert(
    db: Session,
    notifier: Notifier,
    contract: Contract,
    kind: str,
    milestone: date,
    today: date,
    recipients: list[str],
    recorded: set[tuple[str, date]],
) -> None:
    subject, body = render_alert(kind, contract, today)
    for email in recipients:
        notifier.send(to=email, subject=subject, body=body, sent_on=today, contract_id=contract.id)
    _store_alert(db, contract, kind, milestone, AlertStatus.sent, today, recipients, recorded)
