"""Append-only audit trail (NFR-05). Every state change goes through record()."""

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any

from sqlalchemy import Select, select
from sqlalchemy.orm import Session, joinedload

from app.models import AuditLog


def to_json(value: Any) -> Any:
    """Make dates, decimals and enums JSON-safe without losing precision (money stays a string)."""
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dict):
        return {str(k): to_json(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [to_json(v) for v in value]
    return value


def record(
    db: Session,
    action: str,
    *,
    business_date: date,
    actor_id: int | None = None,
    contract_id: int | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditLog(
            action=action,
            business_date=business_date,
            actor_id=actor_id,
            contract_id=contract_id,
            details=to_json(details or {}),
        )
    )


def audit_query(
    *, contract_id: int | None = None, action: str | None = None, date_from: date | None = None, date_to: date | None = None
) -> Select[tuple[AuditLog]]:
    stmt = select(AuditLog).options(joinedload(AuditLog.actor)).order_by(AuditLog.id.desc())
    if contract_id is not None:
        stmt = stmt.where(AuditLog.contract_id == contract_id)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if date_from:
        stmt = stmt.where(AuditLog.business_date >= date_from)
    if date_to:
        stmt = stmt.where(AuditLog.business_date <= date_to)
    return stmt
