"""Supporting tables: audit log, simulated outbox, import issues and app settings."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Index, Integer, Text, func
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models.user import User


class AuditLog(Base):
    """Append-only evidence (Q24, Q53). A database trigger rejects UPDATE and DELETE."""

    __tablename__ = "audit_log"
    __table_args__ = (
        Index("ix_audit_log_contract_id_logged_at", "contract_id", "logged_at"),
        Index("ix_audit_log_action", "action"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    logged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    business_date: Mapped[date] = mapped_column(Date)
    actor_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))  # null = system
    action: Mapped[str] = mapped_column(Text)
    contract_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("contracts.id"))
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default="{}")

    actor: Mapped[User | None] = relationship()


class OutboxMessage(Base):
    """Simulated email. A real mail adapter can replace the writer without changing callers."""

    __tablename__ = "outbox_messages"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    contract_id: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("contracts.id"), index=True)
    to_email: Mapped[str] = mapped_column(Text, index=True)
    subject: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    sent_on: Mapped[date] = mapped_column(Date)


class ImportIssue(Base):
    """A tracker row that failed validation (REG-04): flagged, never silently dropped."""

    __tablename__ = "import_issues"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    batch_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    row_no: Mapped[int] = mapped_column(Integer)
    raw_row: Mapped[dict[str, Any]] = mapped_column(JSONB)
    problems: Mapped[list[str]] = mapped_column(ARRAY(Text))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AppSetting(Base):
    """Key/value settings: the simulated business date and the reminder rules."""

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[dict[str, Any]] = mapped_column(JSONB)
