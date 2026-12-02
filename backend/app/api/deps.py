"""Shared FastAPI dependencies: DB session, current user, role guards, business date, notifier."""

from datetime import date
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import Forbidden, NotAuthenticated
from app.models import Role, User
from app.security import decode_access_token
from app.services import app_settings
from app.services.notifications import Notifier, OutboxNotifier

DB = Annotated[Session, Depends(get_db)]

_bearer = HTTPBearer(auto_error=False)


def get_current_user(
    db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> User:
    if credentials is None:
        raise NotAuthenticated("Missing bearer token")
    user = db.get(User, decode_access_token(credentials.credentials))
    if user is None:
        raise NotAuthenticated("Unknown user")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_procurement(user: CurrentUser) -> User:
    if user.role != Role.procurement:
        raise Forbidden("Only Procurement can do this")
    return user


ProcurementUser = Annotated[User, Depends(require_procurement)]


def get_today(db: DB) -> date:
    return app_settings.get_business_date(db)


Today = Annotated[date, Depends(get_today)]


def get_notifier(db: DB) -> Notifier:
    return OutboxNotifier(db)


NotifierDep = Annotated[Notifier, Depends(get_notifier)]
