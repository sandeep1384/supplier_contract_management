"""CSV import of existing trackers (REG-04). Valid rows become contracts; bad rows are flagged, never dropped."""

import csv
import io
import uuid
from datetime import date
from typing import Any

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import AppError, ImportInvalid, NotFound, format_validation_errors
from app.models import ImportIssue, User
from app.schemas.admin import ImportIssueOut, ImportResult
from app.schemas.contract import ContractCreate
from app.services import audit
from app.services.contracts import insert_contract
from app.services.notifications import Notifier

REQUIRED_COLUMNS = (
    "contract_ref", "title", "erp_supplier_id", "division", "owner_email",
    "start_date", "end_date", "notice_days", "auto_renew", "value",
)  # fmt: skip
OPTIONAL_COLUMNS = ("tier", "review_lead_days", "confidential")
MAX_ROWS = 5000


def import_csv(db: Session, content: bytes, actor_id: int, today: date, notifier: Notifier) -> ImportResult:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ImportInvalid("The file must be a UTF-8 CSV") from exc

    reader = csv.DictReader(io.StringIO(text))
    headers = {(h or "").strip().lower() for h in (reader.fieldnames or [])}
    missing = [c for c in REQUIRED_COLUMNS if c not in headers]
    if missing:
        raise ImportInvalid("The CSV is missing required columns", {"columns": ", ".join(missing)})

    batch_id = uuid.uuid4()
    owners: dict[str, User | None] = {}
    rows = created = 0
    issues: list[ImportIssue] = []

    for line_no, raw in enumerate(reader, start=2):  # line 1 is the header
        rows += 1
        if rows > MAX_ROWS:
            raise ImportInvalid(f"The CSV has more than {MAX_ROWS} rows; split it into smaller files")
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw.items() if k}
        problems = _import_row(db, row, owners, actor_id, today, notifier)
        if problems:
            issue = ImportIssue(batch_id=batch_id, row_no=line_no, raw_row=row, problems=problems)
            db.add(issue)
            issues.append(issue)
        else:
            created += 1

    audit.record(
        db,
        "import.completed",
        business_date=today,
        actor_id=actor_id,
        details={"batch_id": str(batch_id), "rows": rows, "created": created, "flagged": len(issues)},
    )
    db.commit()
    return ImportResult(
        batch_id=batch_id,
        rows=rows,
        created=created,
        flagged=len(issues),
        issues=[ImportIssueOut.model_validate(i) for i in issues],
    )


def _import_row(
    db: Session, row: dict[str, str], owners: dict[str, User | None], actor_id: int, today: date, notifier: Notifier
) -> list[str]:
    """Create one contract from a CSV row, or return the list of problems found."""
    problems: list[str] = []
    email = row.get("owner_email", "")
    if not email:
        problems.append("owner_email: Contract owner is missing")
    else:
        if email not in owners:
            owners[email] = db.scalar(select(User).where(User.email == email))
        if owners[email] is None:
            problems.append(f"owner_email: No user with email {email}")

    payload: dict[str, Any] = {
        k: v for k, v in row.items() if v != "" and k in REQUIRED_COLUMNS + OPTIONAL_COLUMNS and k != "owner_email"
    }
    payload["owner_id"] = owners[email].id if owners.get(email) else 0
    try:
        data = ContractCreate.model_validate(payload)
    except ValidationError as exc:
        fields = format_validation_errors(list(exc.errors()))
        return problems + [f"{field}: {message}" for field, message in fields.items()]
    if problems:
        return problems

    try:
        with db.begin_nested():  # savepoint: a failing row never affects the others
            insert_contract(db, data, actor_id, today, notifier)
    except AppError as exc:
        return [f"{field}: {message}" for field, message in exc.fields.items()] or [exc.message]
    return []


def list_issues(db: Session, batch_id: uuid.UUID) -> list[ImportIssueOut]:
    issues = db.scalars(select(ImportIssue).where(ImportIssue.batch_id == batch_id).order_by(ImportIssue.row_no))
    return [ImportIssueOut.model_validate(i) for i in issues]


def dismiss_issue(db: Session, batch_id: uuid.UUID, issue_id: int, actor_id: int, today: date) -> None:
    issue = db.get(ImportIssue, issue_id)
    if issue is None or issue.batch_id != batch_id:
        raise NotFound("Import issue not found")
    audit.record(
        db,
        "import_issue.dismissed",
        business_date=today,
        actor_id=actor_id,
        details={"batch_id": str(batch_id), "row_no": issue.row_no, "raw_row": issue.raw_row, "problems": issue.problems},
    )
    db.delete(issue)
    db.commit()
