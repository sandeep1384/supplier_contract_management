"""SQL expressions for renewal status, so lists, the dashboard and the engine filter in the database."""

from datetime import date, timedelta

from sqlalchemy import ColumnElement, and_, case, exists, func, literal_column, null, or_

from app.domain.renewal_rules import EXPIRED_UNDECIDED, RenewalRules, RenewalStatus
from app.models import Contract, ContractStatus, DecisionTask, RenewalAlert, RenewalDecision, TaskStatus, Tier


def _days(n: int) -> ColumnElement[int]:
    # Inline trusted integers from config, so "date - n" stays a plain date - integer in SQL.
    return literal_column(str(int(n)))


def decided_this_term() -> ColumnElement[bool]:
    return exists().where(
        RenewalDecision.contract_id == Contract.id,
        RenewalDecision.term_end_date == Contract.end_date,
    )


def escalated_this_term() -> ColumnElement[bool]:
    return exists().where(
        DecisionTask.contract_id == Contract.id,
        DecisionTask.term_end_date == Contract.end_date,
        DecisionTask.status == TaskStatus.open,
        DecisionTask.escalated_on.is_not(None),
    )


def expired_alert_sent() -> ColumnElement[bool]:
    return exists().where(
        RenewalAlert.contract_id == Contract.id,
        RenewalAlert.term_end_date == Contract.end_date,
        RenewalAlert.kind == EXPIRED_UNDECIDED,
    )


def first_reminder_date(rules: RenewalRules) -> ColumnElement:
    """SQL twin of min(reminder_schedule(...)).date. PostgreSQL LEAST ignores NULLs."""
    return func.least(
        Contract.end_date - _days(max(rules.expiry_offsets)),
        case((Contract.tier == Tier.high, Contract.end_date - Contract.review_lead_days), else_=null()),
        case((Contract.notice_days > 0, Contract.notice_deadline - _days(max(rules.notice_offsets))), else_=null()),
    )


def renewal_status(today: date, rules: RenewalRules) -> ColumnElement[str]:
    return case(
        (Contract.status == ContractStatus.closed, RenewalStatus.closed.value),
        (decided_this_term(), RenewalStatus.decided.value),
        (Contract.end_date < today, RenewalStatus.expired_undecided.value),
        (and_(Contract.notice_days > 0, Contract.notice_deadline < today), RenewalStatus.notice_missed.value),
        (escalated_this_term(), RenewalStatus.escalated.value),
        (first_reminder_date(rules) <= today, RenewalStatus.decision_due.value),
        else_=RenewalStatus.upcoming.value,
    )


def due_within(today: date, days: int) -> ColumnElement[bool]:
    """Expiry or notice deadline falls in [today, today + days] (REN-08, DASH-02)."""
    until = today + timedelta(days=days)
    return or_(
        Contract.end_date.between(today, until),
        and_(Contract.notice_days > 0, Contract.notice_deadline.between(today, until)),
    )
