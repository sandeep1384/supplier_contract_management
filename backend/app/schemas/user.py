from pydantic import BaseModel, ConfigDict, Field

from app.models import Role
from app.schemas.common import ORMModel, UserRef


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class UserOut(ORMModel):
    id: int
    name: str
    email: str
    role: Role
    division: str | None


class MeOut(UserOut):
    out_of_office: bool
    manager: UserRef | None
    delegate: UserRef | None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: MeOut


class DelegationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    out_of_office: bool
    delegate_id: int | None = None
