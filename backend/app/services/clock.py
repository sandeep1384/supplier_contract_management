"""Demo clock and on-demand runs of the daily renewal check."""

from datetime import timedelta

from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import Forbidden
from app.schemas.admin import AdvanceOut, RunOut
from app.services import app_settings, audit, renewal_engine
from app.services.notifications import OutboxNotifier


def run_now(db: Session, actor_id: int | None) -> RunOut:
    """Run the daily check for the current business date (also used by the scheduler)."""
    today = app_settings.get_business_date(db)
    result = renewal_engine.run_daily(db, today, OutboxNotifier(db))
    out = RunOut(
        business_date=today,
        contracts_checked=result.contracts_checked,
        alerts_sent=result.alerts_sent,
        escalations=result.escalations,
    )
    audit.record(db, "renewals.run", business_date=today, actor_id=actor_id, details=out.model_dump())
    db.commit()
    return out


def advance(db: Session, days: int, actor_id: int) -> AdvanceOut:
    """Move the simulated date forward one day at a time, running the daily job for each day."""
    if not get_settings().demo_mode:
        raise Forbidden("The clock can only be moved in demo mode")
    start = app_settings.get_business_date(db)
    notifier = OutboxNotifier(db)
    alerts_sent = 0
    current = start
    for _ in range(days):
        current += timedelta(days=1)
        app_settings.set_business_date(db, current)
        alerts_sent += renewal_engine.run_daily(db, current, notifier).alerts_sent
        db.commit()  # each simulated day is its own transaction, like the real scheduler
    audit.record(
        db,
        "clock.advanced",
        business_date=current,
        actor_id=actor_id,
        details={"from": start, "to": current, "alerts_sent": alerts_sent},
    )
    db.commit()
    return AdvanceOut(business_date=current, days_run=days, alerts_sent=alerts_sent)
