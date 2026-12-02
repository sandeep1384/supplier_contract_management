"""User directory and out-of-office delegation (REN-09)."""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ValidationFailed
from app.models import User
from app.schemas.user import DelegationIn
from app.services import audit


def list_users(db: Session) -> list[User]:
    return list(db.scalars(select(User).order_by(User.name)))


def set_delegation(db: Session, user: User, data: DelegationIn, today: date) -> User:
    if data.out_of_office and data.delegate_id is None:
        raise ValidationFailed({"delegate_id": "Name a delegate while you are out of office"})
    if data.delegate_id is not None:
        if data.delegate_id == user.id:
            raise ValidationFailed({"delegate_id": "You cannot delegate to yourself"})
        if db.get(User, data.delegate_id) is None:
            raise ValidationFailed({"delegate_id": "Unknown user"})

    before = {"out_of_office": user.out_of_office, "delegate_id": user.delegate_id}
    user.out_of_office = data.out_of_office
    user.delegate_id = data.delegate_id
    audit.record(
        db,
        "user.delegation_changed",
        business_date=today,
        actor_id=user.id,
        details={"old": before, "new": data.model_dump()},
    )
    db.commit()
    db.refresh(user)
    return user
