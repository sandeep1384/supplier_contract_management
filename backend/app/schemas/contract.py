from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain.renewal_rules import RenewalStatus
from app.models import ContractStatus, Tier
from app.schemas.common import ORMModel, SupplierOut, UserRef
from app.schemas.renewal import DecisionOut

_STRICT_INPUT = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ContractCreate(BaseModel):
    """REG-01: every field needed to track a renewal. Cross-field rules live in the contract service."""

    model_config = _STRICT_INPUT

    contract_ref: str = Field(min_length=1, max_length=50)
    title: str = Field(min_length=1, max_length=200)
    erp_supplier_id: str = Field(min_length=1, max_length=50)
    division: str = Field(min_length=1, max_length=50)
    owner_id: int
    start_date: date
    end_date: date
    notice_days: int = Field(ge=0, le=365)
    auto_renew: bool
    value: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    tier: Tier = Tier.standard
    review_lead_days: int | None = Field(default=None, ge=120, le=180)
    confidential: bool = False


class ContractUpdate(BaseModel):
    """PUT body: only the fields sent are changed. contract_ref is immutable."""

    model_config = _STRICT_INPUT

    title: str | None = Field(default=None, min_length=1, max_length=200)
    erp_supplier_id: str | None = Field(default=None, min_length=1, max_length=50)
    division: str | None = Field(default=None, min_length=1, max_length=50)
    owner_id: int | None = None
    start_date: date | None = None
    end_date: date | None = None
    notice_days: int | None = Field(default=None, ge=0, le=365)
    auto_renew: bool | None = None
    value: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    tier: Tier | None = None
    review_lead_days: int | None = Field(default=None, ge=120, le=180)
    confidential: bool | None = None
    status: ContractStatus | None = None


class ContractCore(ORMModel):
    id: int
    contract_ref: str
    title: str
    division: str
    start_date: date
    end_date: date
    notice_days: int
    notice_deadline: date
    auto_renew: bool
    value: Decimal
    tier: Tier
    review_lead_days: int | None
    confidential: bool
    status: ContractStatus
    created_at: datetime


class RenewalInfo(BaseModel):
    status: RenewalStatus
    severity: str
    next_deadline: date
    days_to_next_deadline: int
    escalation_date: date
    decision: DecisionOut | None


class Permissions(BaseModel):
    can_edit: bool
    can_decide: bool


class AlertOut(BaseModel):
    kind: str
    milestone_date: date
    status: Literal["planned", "sent", "skipped"]
    sent_on: date | None = None
    recipients: list[str] = []


class ContractOut(ContractCore):
    supplier: SupplierOut
    owner: UserRef
    renewal: RenewalInfo
    permissions: Permissions
    alerts: list[AlertOut]


class ContractListItem(BaseModel):
    id: int
    contract_ref: str
    title: str
    supplier_name: str
    owner_name: str
    division: str
    end_date: date
    notice_deadline: date
    auto_renew: bool
    tier: Tier
    renewal_status: RenewalStatus
    severity: str
    days_to_next_deadline: int
