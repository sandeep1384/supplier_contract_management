from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.errors import NotAuthenticated
from app.models import User
from app.schemas.user import LoginIn, MeOut, TokenOut
from app.security import create_access_token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: DB) -> TokenOut:
    """Demo sign-in as a synthetic user (no password). Swap for SSO later (NFR-03)."""
    user = db.scalar(select(User).where(User.email == body.email.strip()))
    if user is None:
        raise NotAuthenticated("Unknown user")
    return TokenOut(access_token=create_access_token(user.id), user=MeOut.model_validate(user))


@router.get("/me", response_model=MeOut)
def me(user: CurrentUser) -> User:
    return user
