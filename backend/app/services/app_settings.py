"""Business date and reminder rules, stored in app_settings so they change without a code change."""

from datetime import date

from sqlalchemy.orm import Session

from app.config import get_settings
from app.domain.renewal_rules import RenewalRules
from app.models import AppSetting

BUSINESS_DATE_KEY = "business_date"
RENEWAL_RULES_KEY = "renewal_rules"


def get_business_date(db: Session) -> date:
    """Real today in normal mode; the simulated date in demo mode (falls back to today if unset)."""
    if not get_settings().demo_mode:
        return date.today()
    row = db.get(AppSetting, BUSINESS_DATE_KEY)
    return date.fromisoformat(row.value["date"]) if row else date.today()


def set_business_date(db: Session, value: date) -> None:
    db.merge(AppSetting(key=BUSINESS_DATE_KEY, value={"date": value.isoformat()}))


def get_rules(db: Session) -> RenewalRules:
    row = db.get(AppSetting, RENEWAL_RULES_KEY)
    return RenewalRules.from_dict(row.value if row else None)


def set_rules(db: Session, rules: RenewalRules) -> None:
    db.merge(AppSetting(key=RENEWAL_RULES_KEY, value=rules.to_dict()))
