"""Pure renewal date rules: no database, no I/O, so every rule is unit-tested in one place.

Two reminder series per contract term:
  * expiry series: EARLY_REVIEW (high tier, 120-180 days) then EXPIRY_90 / 60 / 30 before the end date
  * notice series: NOTICE_30 / 14 before the notice deadline (only when there is a notice period)

Catch-up rule: when several reminders in a series are due at once (the job was down, or the
contract was registered late), only the latest one is sent; the older ones are recorded as skipped.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from enum import StrEnum
from typing import Any

EXPIRY_SERIES = "expiry"
NOTICE_SERIES = "notice"

EARLY_REVIEW = "EARLY_REVIEW"
ESCALATION = "ESCALATION"
NOTICE_MISSED = "NOTICE_MISSED"
EXPIRED_UNDECIDED = "EXPIRED_UNDECIDED"


class RenewalStatus(StrEnum):
    upcoming = "upcoming"  # no reminder due yet
    decision_due = "decision_due"  # reminders have started; "Decision pending" (REN-06)
    escalated = "escalated"  # manager has been notified (REN-05)
    notice_missed = "notice_missed"  # notice deadline passed with no decision
    expired_undecided = "expired_undecided"  # end date passed with no decision
    decided = "decided"  # a person recorded Renew / Renegotiate / Exit
    closed = "closed"  # contract closed in the register


@dataclass(frozen=True)
class RenewalRules:
    """Configurable reminder rules, stored in app_settings under "renewal_rules"."""

    expiry_offsets: tuple[int, ...] = (90, 60, 30)
    notice_offsets: tuple[int, ...] = (30, 14)
    escalation_days_after_final_expiry_alert: int = 7
    escalation_days_before_notice: int = 14

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> "RenewalRules":
        default = cls()
        data = data or {}
        return cls(
            expiry_offsets=tuple(sorted(data.get("expiry_offsets", default.expiry_offsets), reverse=True)),
            notice_offsets=tuple(sorted(data.get("notice_offsets", default.notice_offsets), reverse=True)),
            escalation_days_after_final_expiry_alert=int(
                data.get("escalation_days_after_final_expiry_alert", default.escalation_days_after_final_expiry_alert)
            ),
            escalation_days_before_notice=int(
                data.get("escalation_days_before_notice", default.escalation_days_before_notice)
            ),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "expiry_offsets": list(self.expiry_offsets),
            "notice_offsets": list(self.notice_offsets),
            "escalation_days_after_final_expiry_alert": self.escalation_days_after_final_expiry_alert,
            "escalation_days_before_notice": self.escalation_days_before_notice,
        }


@dataclass(frozen=True)
class Milestone:
    kind: str
    series: str
    date: date
    anchor: date  # the deadline this reminder warns about; it is never sent after the anchor

    @property
    def key(self) -> tuple[str, date]:
        return (self.kind, self.date)


def notice_deadline(end_date: date, notice_days: int) -> date:
    return end_date - timedelta(days=notice_days)


def reminder_schedule(
    end_date: date, notice_days: int, review_lead_days: int | None, rules: RenewalRules
) -> list[Milestone]:
    """All reminder milestones for one term, sorted by date."""
    milestones: list[Milestone] = []
    if review_lead_days:
        milestones.append(Milestone(EARLY_REVIEW, EXPIRY_SERIES, end_date - timedelta(days=review_lead_days), end_date))
    for days in rules.expiry_offsets:
        milestones.append(Milestone(f"EXPIRY_{days}", EXPIRY_SERIES, end_date - timedelta(days=days), end_date))
    if notice_days > 0:
        deadline = notice_deadline(end_date, notice_days)
        for days in rules.notice_offsets:
            milestones.append(Milestone(f"NOTICE_{days}", NOTICE_SERIES, deadline - timedelta(days=days), deadline))
    return sorted(milestones, key=lambda m: (m.date, m.kind))


def escalation_date(end_date: date, notice_days: int, rules: RenewalRules) -> date:
    """7 days after the final expiry alert, or 14 days before the notice deadline, whichever is first (REN-05)."""
    final_expiry_alert = end_date - timedelta(days=min(rules.expiry_offsets))
    candidates = [final_expiry_alert + timedelta(days=rules.escalation_days_after_final_expiry_alert)]
    if notice_days > 0:
        candidates.append(notice_deadline(end_date, notice_days) - timedelta(days=rules.escalation_days_before_notice))
    return min(candidates)


def plan_reminders(
    schedule: list[Milestone], today: date, recorded: set[tuple[str, date]]
) -> tuple[list[Milestone], list[Milestone]]:
    """Decide which due reminders to send and which to record as skipped.

    Per series: of the due, unrecorded reminders later than the last recorded one, send only the
    latest, and only if its deadline has not passed yet. Everything else that is due is skipped.
    """
    to_send: list[Milestone] = []
    to_skip: list[Milestone] = []
    for series in (EXPIRY_SERIES, NOTICE_SERIES):
        items = [m for m in schedule if m.series == series]
        last_recorded = max((m.date for m in items if m.key in recorded), default=None)
        due = [m for m in items if m.date <= today and m.key not in recorded]
        fresh = [m for m in due if last_recorded is None or m.date > last_recorded]
        to_skip.extend(m for m in due if m not in fresh)
        if not fresh:
            continue
        latest = fresh[-1]
        if today <= latest.anchor:
            to_send.append(latest)
            to_skip.extend(fresh[:-1])
        else:
            to_skip.extend(fresh)
    return to_send, to_skip


def next_deadline(today: date, end_date: date, notice_days: int) -> date:
    """The notice deadline while it is still ahead, otherwise the end date."""
    deadline = notice_deadline(end_date, notice_days)
    return deadline if notice_days > 0 and today <= deadline else end_date


def severity(status: RenewalStatus, days_to_next_deadline: int) -> str:
    if status in (RenewalStatus.notice_missed, RenewalStatus.expired_undecided):
        return "critical"
    if status == RenewalStatus.escalated:
        return "high"
    if status == RenewalStatus.decision_due:
        return "high" if days_to_next_deadline <= 14 else "medium"
    return "low"
