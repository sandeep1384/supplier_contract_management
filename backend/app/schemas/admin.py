"""Schemas for dashboard, outbox, audit, imports and the demo clock."""

import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class DashboardSummary(BaseModel):
    business_date: date
    notice_due_30: int
    upcoming: int
    decision_due: int
    escalated: int
    notice_missed: int
    expired_undecided: int
    decided: int
    due_in_days: dict[str, int]  # contracts with expiry or notice date in the next 30/60/90/180 days


class OutboxOut(ORMModel):
    id: int
    contract_id: int | None
    to_email: str
    subject: str
    body: str
    sent_on: date


class AuditOut(ORMModel):
    id: int
    logged_at: datetime
    business_date: date
    actor_id: int | None
    actor_name: str | None
    action: str
    contract_id: int | None
    details: dict[str, Any]


class ImportIssueOut(ORMModel):
    id: int
    batch_id: uuid.UUID
    row_no: int
    raw_row: dict[str, Any]
    problems: list[str]
    created_at: datetime


class ImportResult(BaseModel):
    batch_id: uuid.UUID
    rows: int
    created: int
    flagged: int
    issues: list[ImportIssueOut]


class ClockOut(BaseModel):
    business_date: date
    demo_mode: bool


class AdvanceIn(BaseModel):
    days: int = Field(ge=1, le=366)


class AdvanceOut(BaseModel):
    business_date: date
    days_run: int
    alerts_sent: int


class RunOut(BaseModel):
    business_date: date
    contracts_checked: int
    alerts_sent: int
    escalations: int
