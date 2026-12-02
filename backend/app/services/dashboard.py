"""Dashboard counts (DASH-02), computed in SQL over the contracts the user may see."""

from datetime import date, timedelta

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.domain.renewal_rules import RenewalStatus
from app.models import Contract, ContractStatus, User
from app.schemas.admin import DashboardSummary
from app.services import access, app_settings
from app.services.contracts import WINDOWS
from app.services.renewal_queries import decided_this_term, due_within, renewal_status


def summary(db: Session, user: User, today: date) -> DashboardSummary:
    rules = app_settings.get_rules(db)
    visible_active = and_(access.visibility_clause(user), Contract.status == ContractStatus.active)

    # Group in an outer query: PostgreSQL treats the same CASE with bound parameters in
    # SELECT and GROUP BY as two different expressions.
    statuses = select(renewal_status(today, rules).label("status")).where(visible_active).subquery()
    by_status = dict(db.execute(select(statuses.c.status, func.count()).group_by(statuses.c.status)).all())

    window_counts = db.execute(
        select(
            func.count().filter(
                and_(
                    Contract.notice_days > 0,
                    Contract.notice_deadline.between(today, today + timedelta(days=30)),
                    ~decided_this_term(),
                )
            ),
            *(func.count().filter(due_within(today, days)) for days in WINDOWS),
        ).where(visible_active)
    ).one()

    return DashboardSummary(
        business_date=today,
        notice_due_30=window_counts[0],
        due_in_days={str(days): count for days, count in zip(WINDOWS, window_counts[1:], strict=True)},
        **{s.value: by_status.get(s.value, 0) for s in RenewalStatus if s != RenewalStatus.closed},
    )
