from collections.abc import Callable
from typing import Any, TypeVar

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models import AuditLog
from app.schemas.admin import AuditOut
from app.schemas.common import Page

O = TypeVar("O")


def paginate(db: Session, stmt: Select[Any], page: int, size: int, to_out: Callable[[Any], O]) -> Page[O]:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.scalars(stmt.limit(size).offset((page - 1) * size)).unique().all()
    return Page[O](items=[to_out(r) for r in rows], page=page, size=size, total=total)


def audit_out(entry: AuditLog) -> AuditOut:
    return AuditOut(
        id=entry.id,
        logged_at=entry.logged_at,
        business_date=entry.business_date,
        actor_id=entry.actor_id,
        actor_name=entry.actor.name if entry.actor else None,
        action=entry.action,
        contract_id=entry.contract_id,
        details=entry.details,
    )


def paginate_audit(db: Session, stmt: Select[tuple[AuditLog]], page: int, size: int) -> Page[AuditOut]:
    return paginate(db, stmt, page, size, audit_out)
