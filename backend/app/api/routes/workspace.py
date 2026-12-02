"""Signed-in user's workspace: tasks, delegation, directory lookups, dashboard and outbox."""

from fastapi import APIRouter, Query
from sqlalchemy import or_, select

from app.api.deps import DB, CurrentUser, Today
from app.models import OutboxMessage, Role, Supplier, TaskStatus, User
from app.schemas.admin import DashboardSummary, OutboxOut
from app.schemas.common import Page, SupplierOut
from app.schemas.renewal import TaskOut
from app.schemas.user import DelegationIn, MeOut, UserOut
from app.services import dashboard as dashboard_service
from app.services import tasks as task_service
from app.services import users as user_service
from app.services.pagination import paginate

router = APIRouter()


@router.get("/dashboard/summary", response_model=DashboardSummary, tags=["dashboard"])
def dashboard_summary(db: DB, user: CurrentUser, today: Today) -> DashboardSummary:
    return dashboard_service.summary(db, user, today)


@router.get("/tasks", response_model=list[TaskOut], tags=["tasks"])
def my_tasks(db: DB, user: CurrentUser, today: Today, status: TaskStatus | None = TaskStatus.open) -> list[TaskOut]:
    return task_service.list_tasks(db, user, today, status)


@router.put("/users/me/delegation", response_model=MeOut, tags=["users"])
def set_delegation(body: DelegationIn, db: DB, user: CurrentUser, today: Today) -> User:
    return user_service.set_delegation(db, user, body, today)


@router.get("/users", response_model=list[UserOut], tags=["users"])
def list_users(db: DB, _: CurrentUser) -> list[User]:
    return user_service.list_users(db)


@router.get("/suppliers", response_model=list[SupplierOut], tags=["suppliers"])
def search_suppliers(
    db: DB, _: CurrentUser, q: str | None = Query(None, max_length=100), limit: int = Query(20, ge=1, le=100)
) -> list[Supplier]:
    stmt = select(Supplier).order_by(Supplier.name).limit(limit)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Supplier.name.ilike(pattern), Supplier.erp_supplier_id.ilike(pattern)))
    return list(db.scalars(stmt))


@router.get("/outbox", response_model=Page[OutboxOut], tags=["outbox"])
def outbox(
    db: DB,
    user: CurrentUser,
    contract_id: int | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=200),
) -> Page[OutboxOut]:
    """Simulated emails: all for Procurement, only your own for everyone else."""
    stmt = select(OutboxMessage).order_by(OutboxMessage.id.desc())
    if user.role != Role.procurement:
        stmt = stmt.where(OutboxMessage.to_email == user.email)
    if contract_id is not None:
        stmt = stmt.where(OutboxMessage.contract_id == contract_id)
    return paginate(db, stmt, page, size, OutboxOut.model_validate)
