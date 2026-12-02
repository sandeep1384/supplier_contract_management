"""Procurement-only endpoints: CSV import, full audit log, demo clock and on-demand renewal runs."""

import uuid
from datetime import date

from fastapi import APIRouter, File, Query, Response, UploadFile

from app.api.deps import DB, CurrentUser, NotifierDep, ProcurementUser, Today
from app.config import get_settings
from app.errors import ImportInvalid
from app.schemas.admin import AdvanceIn, AdvanceOut, AuditOut, ClockOut, ImportIssueOut, ImportResult, RunOut
from app.schemas.common import Page
from app.services import clock
from app.services import imports as import_service
from app.services.audit import audit_query
from app.services.pagination import paginate_audit

router = APIRouter()

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@router.post("/imports", response_model=ImportResult, status_code=201, tags=["imports"])
def import_tracker(
    db: DB, user: ProcurementUser, today: Today, notifier: NotifierDep, file: UploadFile = File(...)
) -> ImportResult:
    content = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise ImportInvalid("The file is larger than 5 MB")
    return import_service.import_csv(db, content, user.id, today, notifier)


@router.get("/imports/{batch_id}/issues", response_model=list[ImportIssueOut], tags=["imports"])
def import_issues(batch_id: uuid.UUID, db: DB, _: ProcurementUser) -> list[ImportIssueOut]:
    return import_service.list_issues(db, batch_id)


@router.delete("/imports/{batch_id}/issues/{issue_id}", status_code=204, tags=["imports"])
def dismiss_import_issue(batch_id: uuid.UUID, issue_id: int, db: DB, user: ProcurementUser, today: Today) -> Response:
    import_service.dismiss_issue(db, batch_id, issue_id, user.id, today)
    return Response(status_code=204)


@router.get("/audit", response_model=Page[AuditOut], tags=["audit"])
def audit_log(
    db: DB,
    _: ProcurementUser,
    action: str | None = None,
    date_from: date | None = Query(None, alias="from"),
    date_to: date | None = Query(None, alias="to"),
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=200),
) -> Page[AuditOut]:
    return paginate_audit(db, audit_query(action=action, date_from=date_from, date_to=date_to), page, size)


@router.get("/admin/clock", response_model=ClockOut, tags=["admin"])
def get_clock(_: CurrentUser, today: Today) -> ClockOut:
    return ClockOut(business_date=today, demo_mode=get_settings().demo_mode)


@router.post("/admin/clock/advance", response_model=AdvanceOut, tags=["admin"])
def advance_clock(body: AdvanceIn, db: DB, user: ProcurementUser) -> AdvanceOut:
    return clock.advance(db, body.days, user.id)


@router.post("/admin/renewals/run", response_model=RunOut, tags=["admin"])
def run_renewals(db: DB, user: ProcurementUser) -> RunOut:
    return clock.run_now(db, user.id)
