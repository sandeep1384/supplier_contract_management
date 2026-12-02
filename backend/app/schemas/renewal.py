from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models import DecisionType, TaskStatus


class DecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: DecisionType
    reason: str = Field(min_length=1, max_length=2000)


class PersonRef(BaseModel):
    id: int
    name: str


class DecidedBy(PersonRef):
    on_behalf_of: PersonRef | None


class DecisionOut(BaseModel):
    id: int
    contract_id: int
    term_end_date: date
    decision: DecisionType
    reason: str
    decided_by: DecidedBy
    decided_at: datetime
    next_step: str


class TaskContractRef(BaseModel):
    id: int
    contract_ref: str
    title: str
    end_date: date
    notice_deadline: date


class TaskOut(BaseModel):
    id: int
    contract: TaskContractRef
    assignee: PersonRef
    due_date: date
    status: TaskStatus
    term_end_date: date
    escalated_on: date | None
    escalated_to: PersonRef | None
    closed_on: date | None
    overdue: bool
    relation: str  # why I see it: "owner", "delegate" or "escalation"
