"""Notification adapter. The MVP writes to the outbox table; SMTP or Outlook can replace it later."""

from datetime import date
from typing import Protocol

from sqlalchemy.orm import Session

from app.domain import renewal_rules as rr
from app.models import Contract, OutboxMessage


class Notifier(Protocol):
    def send(self, *, to: str, subject: str, body: str, sent_on: date, contract_id: int | None = None) -> None: ...


class OutboxNotifier:
    """Writes simulated emails to outbox_messages in the caller's transaction."""

    def __init__(self, db: Session):
        self.db = db

    def send(self, *, to: str, subject: str, body: str, sent_on: date, contract_id: int | None = None) -> None:
        self.db.add(OutboxMessage(to_email=to, subject=subject, body=body, sent_on=sent_on, contract_id=contract_id))


def alert_headline(kind: str, contract: Contract) -> str:
    if kind == rr.EARLY_REVIEW:
        return f"Early review: {contract.review_lead_days} days to expiry"
    if kind.startswith("EXPIRY_"):
        return f"{kind.removeprefix('EXPIRY_')} days to expiry"
    if kind.startswith("NOTICE_"):
        return f"{kind.removeprefix('NOTICE_')} days to notice deadline"
    return {
        rr.ESCALATION: "ESCALATION: renewal decision overdue",
        rr.NOTICE_MISSED: "URGENT: notice deadline missed",
        rr.EXPIRED_UNDECIDED: "URGENT: contract expired with no decision",
    }.get(kind, kind)


def render_alert(kind: str, contract: Contract, today: date) -> tuple[str, str]:
    """Subject and body naming the contract, its dates and the decision needed (REN-02)."""
    headline = alert_headline(kind, contract)
    subject = f"[Renewal] {headline} - {contract.contract_ref} {contract.title}"
    notice = (
        f"Notice deadline: {contract.notice_deadline.isoformat()} ({contract.notice_days} days' notice)"
        if contract.notice_days > 0
        else "Notice deadline: none (no notice period)"
    )
    body = "\n".join(
        [
            f"{headline}.",
            "",
            f"Contract: {contract.contract_ref} - {contract.title}",
            f"Supplier: {contract.supplier.name} ({contract.supplier.erp_supplier_id})",
            f"Owner: {contract.owner.name}",
            f"End date: {contract.end_date.isoformat()}",
            notice,
            f"Auto-renews: {'yes' if contract.auto_renew else 'no'}",
            "",
            "Decision required: record Renew, Renegotiate or Exit with a reason.",
            "Nothing renews automatically; the contract stays 'Decision pending' until a person acts.",
            f"Open the contract: /contracts/{contract.id}",
            f"(Business date {today.isoformat()})",
        ]
    )
    return subject, body
