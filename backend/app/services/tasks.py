"""Decision tasks: the owner's to-do for a contract term (REN-05, REN-09)."""

from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, aliased, joinedload

from app.models import Contract, DecisionTask, TaskStatus, User
from app.schemas.renewal import PersonRef, TaskContractRef, TaskOut
from app.services import audit


def list_tasks(db: Session, user: User, today: date, status: TaskStatus | None = TaskStatus.open) -> list[TaskOut]:
    """Tasks I own, tasks of an out-of-office colleague who delegated to me, and tasks escalated to me."""
    owner = aliased(User)
    stmt = (
        select(DecisionTask)
        .join(Contract, Contract.id == DecisionTask.contract_id)
        .join(owner, owner.id == DecisionTask.assignee_id)
        .options(
            joinedload(DecisionTask.contract),
            joinedload(DecisionTask.assignee),
            joinedload(DecisionTask.escalated_user),
        )
        .where(
            or_(
                DecisionTask.assignee_id == user.id,
                (owner.delegate_id == user.id) & owner.out_of_office.is_(True),
                DecisionTask.escalated_to == user.id,
            )
        )
        .order_by(DecisionTask.due_date, DecisionTask.id)
    )
    if status is not None:
        stmt = stmt.where(DecisionTask.status == status)
    return [task_out(t, user, today) for t in db.scalars(stmt)]


def task_out(task: DecisionTask, viewer: User, today: date) -> TaskOut:
    if task.assignee_id == viewer.id:
        relation = "owner"
    elif task.escalated_to == viewer.id:
        relation = "escalation"
    else:
        relation = "delegate"
    c = task.contract
    return TaskOut(
        id=task.id,
        contract=TaskContractRef(
            id=c.id, contract_ref=c.contract_ref, title=c.title, end_date=c.end_date, notice_deadline=c.notice_deadline
        ),
        assignee=PersonRef(id=task.assignee.id, name=task.assignee.name),
        due_date=task.due_date,
        status=task.status,
        term_end_date=task.term_end_date,
        escalated_on=task.escalated_on,
        escalated_to=PersonRef(id=task.escalated_user.id, name=task.escalated_user.name) if task.escalated_user else None,
        closed_on=task.closed_on,
        overdue=task.status == TaskStatus.open and (task.escalated_on is not None or today > task.due_date),
        relation=relation,
    )


def close_open_tasks(
    db: Session, contract: Contract, today: date, *, reason: str, actor_id: int | None, term_end_date: date | None = None
) -> int:
    """Close open tasks for a term (or every term when term_end_date is None)."""
    stmt = select(DecisionTask).where(DecisionTask.contract_id == contract.id, DecisionTask.status == TaskStatus.open)
    if term_end_date is not None:
        stmt = stmt.where(DecisionTask.term_end_date == term_end_date)
    tasks = db.scalars(stmt).all()
    for task in tasks:
        task.status = TaskStatus.done
        task.closed_on = today
        audit.record(
            db,
            "task.closed",
            business_date=today,
            actor_id=actor_id,
            contract_id=contract.id,
            details={"task_id": task.id, "reason": reason},
        )
    return len(tasks)
