"""Enumerations stored as PostgreSQL enum types."""

from enum import StrEnum

from sqlalchemy import Enum


class Role(StrEnum):
    procurement = "procurement"
    owner = "owner"
    manager = "manager"
    leadership = "leadership"


class Tier(StrEnum):
    standard = "standard"
    high = "high"


class ContractStatus(StrEnum):
    active = "active"
    closed = "closed"


class DecisionType(StrEnum):
    renew = "renew"
    renegotiate = "renegotiate"
    exit = "exit"


class AlertStatus(StrEnum):
    sent = "sent"
    skipped = "skipped"


class TaskStatus(StrEnum):
    open = "open"
    done = "done"


def pg_enum(enum_cls: type[StrEnum], name: str) -> Enum:
    """Store the enum *values* (lower-case strings) in a named PostgreSQL enum type."""
    return Enum(enum_cls, name=name, values_callable=lambda members: [m.value for m in members])
