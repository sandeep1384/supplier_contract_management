"""Daily renewal check. Run it in ONE process only (set SCHEDULER_ENABLED on a single instance)."""

import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.config import get_settings
from app.db import SessionLocal
from app.services import clock

log = logging.getLogger(__name__)


def run_daily_job() -> None:
    with SessionLocal() as db:
        result = clock.run_now(db, actor_id=None)
    log.info("Renewal check for %s: %s alerts sent", result.business_date, result.alerts_sent)


def start_scheduler() -> BackgroundScheduler:
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        run_daily_job,
        CronTrigger(hour=get_settings().scheduler_hour, minute=0),
        id="daily-renewal-check",
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    scheduler.start()
    return scheduler
