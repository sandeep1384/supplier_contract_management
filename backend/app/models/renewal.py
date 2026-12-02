"""Renewal decisions, alerts and decision tasks. All are scoped to one contract term (term_end_date)."""

from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models.contract import Contract
from app.models.enums import AlertStatus, DecisionType, TaskStatus, pg_enum
from app.models.user import User


class RenewalDecision(Base):
    """One human decision per contract term. Nothing in the system creates these automatically."""

    __tablename__ = "renewal_decisions"
    __table_args__ = (
        UniqueConstraint("contract_id", "term_end_date"),
        CheckConstraint("length(btrim(reason)) > 0", name="reason_not_blank"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    contract_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("contracts.id"))
    term_end_date: Mapped[date] = mapped_column(Date)
    decision: Mapped[DecisionType] = mapped_column(pg_enum(DecisionType, "renewal_decision_type"))
    reason: Mapped[str] = mapped_column(Text)
    decided_by: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"))
    # Set when a delegate decides for an out-of-office owner ("decided by X as delegate for Y").
    on_behalf_of: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    contract: Mapped[Contract] = relationship()
    decider: Mapped[User] = relationship(foreign_keys=[decided_by])
    on_behalf_user: Mapped[User | None] = relationship(foreign_keys=[on_behalf_of])


class RenewalAlert(Base):
    """Every reminder, escalation and urgent alert. The unique key makes the daily job safe to re-run."""

    __tablename__ = "renewal_alerts"
    __table_args__ = (
        UniqueConstraint("contract_id", "kind", "milestone_date", "term_end_date"),
        Index("ix_renewal_alerts_contract_id_term_end_date", "contract_id", "term_end_date"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    contract_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("contracts.id"))
    # EARLY_REVIEW, EXPIRY_<n>, NOTICE_<n>, ESCALATION, NOTICE_MISSED, EXPIRED_UNDECIDED.
    # Kept as text because the <n> offsets are configurable in app_settings.
    kind: Mapped[str] = mapped_column(String(32))
    milestone_date: Mapped[date] = mapped_column(Date)
    term_end_date: Mapped[date] = mapped_column(Date)
    status: Mapped[AlertStatus] = mapped_column(pg_enum(AlertStatus, "alert_status"))
    sent_on: Mapped[date | None] = mapped_column(Date)
    recipients: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list, server_default="{}")


class DecisionTask(Base):
    """The owner's to-do for a term. At most one open task per contract term."""

    __tablename__ = "decision_tasks"
    __table_args__ = (
        Index(
            "uq_decision_tasks_open_per_term",
            "contract_id",
            "term_end_date",
            unique=True,
            postgresql_where=text("status = 'open'"),
        ),
        Index("ix_decision_tasks_assignee_id_status", "assignee_id", "status"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    contract_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("contracts.id"))
    assignee_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"))
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[TaskStatus] = mapped_column(pg_enum(TaskStatus, "task_status"), default=TaskStatus.open)
    term_end_date: Mapped[date] = mapped_column(Date)
    escalated_on: Mapped[date | None] = mapped_column(Date)
    escalated_to: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    closed_on: Mapped[date | None] = mapped_column(Date)

    contract: Mapped[Contract] = relationship()
    assignee: Mapped[User] = relationship(foreign_keys=[assignee_id])
    escalated_user: Mapped[User | None] = relationship(foreign_keys=[escalated_to])
