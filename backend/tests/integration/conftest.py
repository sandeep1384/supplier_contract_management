"""Integration fixtures: a migrated PostgreSQL test database, emptied before every test."""

from collections.abc import Callable, Iterator
from datetime import date
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db import Base, SessionLocal, engine
from app.main import app
from app.models import Role, Supplier, User
from app.services import app_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
START = date(2026, 5, 1)


@pytest.fixture(scope="session")
def migrated() -> None:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except OperationalError:
        pytest.skip("PostgreSQL test database is not reachable (start it with: docker compose up -d db)")
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    command.upgrade(Config(str(BACKEND_DIR / "alembic.ini")), "head")


@pytest.fixture(autouse=True)
def clean_db(migrated: None) -> None:
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture
def db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def world(db: Session) -> dict[str, User]:
    """Small synthetic org: Procurement, leadership, IT and HR managers/owners, one ERP supplier."""

    def user(key: str, role: Role, division: str | None, manager: User | None = None) -> User:
        u = User(name=key.title(), email=f"{key}@northstar.example", role=role, division=division,
                 manager_id=manager.id if manager else None)  # fmt: skip
        db.add(u)
        db.flush()
        return u

    people: dict[str, User] = {}
    people["proc"] = user("proc", Role.procurement, "Procurement")
    people["boss"] = user("boss", Role.leadership, None)
    people["it_mgr"] = user("it_mgr", Role.manager, "IT")
    people["hr_mgr"] = user("hr_mgr", Role.manager, "HR")
    people["ravi"] = user("ravi", Role.owner, "IT", people["it_mgr"])
    people["sara"] = user("sara", Role.owner, "IT", people["it_mgr"])
    people["owen"] = user("owen", Role.owner, "HR", people["hr_mgr"])
    people["ravi"].delegate_id = people["sara"].id
    db.add_all([Supplier(erp_supplier_id="SUP-10001", name="Corelink Support Services Ltd"),
                Supplier(erp_supplier_id="SUP-10002", name="Brightwave Networks")])  # fmt: skip
    app_settings.set_business_date(db, START)
    db.commit()
    return people


@pytest.fixture
def login(client: TestClient) -> Callable[[User], dict[str, str]]:
    def _login(user: User) -> dict[str, str]:
        res = client.post("/api/v1/auth/login", json={"email": user.email})
        assert res.status_code == 200, res.text
        return {"Authorization": f"Bearer {res.json()['access_token']}"}

    return _login


@pytest.fixture
def contract_payload(world: dict[str, User]) -> Callable[..., dict]:
    def _payload(**overrides) -> dict:
        body = {
            "contract_ref": "NS-IT-0001",
            "title": "IT Support Services",
            "erp_supplier_id": "SUP-10001",
            "division": "IT",
            "owner_id": world["ravi"].id,
            "start_date": "2023-11-01",
            "end_date": "2026-10-31",
            "notice_days": 60,
            "auto_renew": True,
            "value": "480000.00",
            "tier": "high",
            "review_lead_days": 150,
            "confidential": False,
        }
        body.update(overrides)
        return body

    return _payload
