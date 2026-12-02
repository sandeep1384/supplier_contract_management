"""Role-based visibility (ACC-01, ACC-02), dashboard (DASH-02), append-only audit (NFR-05)."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.db import engine

API = "/api/v1"


@pytest.fixture
def contracts(client, world, login, contract_payload):
    proc = login(world["proc"])
    it = client.post(f"{API}/contracts", json=contract_payload(), headers=proc).json()["id"]
    hr = client.post(
        f"{API}/contracts",
        json=contract_payload(contract_ref="NS-HR-0001", title="Employee Assistance Programme", division="HR",
                              owner_id=world["owen"].id, confidential=True, tier="standard", review_lead_days=None),
        headers=proc,
    ).json()["id"]  # fmt: skip
    return {"it": it, "hr": hr}


@pytest.mark.parametrize(
    ("who", "sees_it", "sees_hr"),
    [
        ("proc", True, True),  # Procurement sees everything, incl. confidential
        ("ravi", True, False),  # owner sees own contracts only
        ("sara", False, False),  # another owner in the same division
        ("it_mgr", True, False),  # manager: own division, non-confidential
        ("hr_mgr", False, True),  # manager of the confidential contract's owner
        ("owen", False, True),  # owner of the confidential contract
        ("boss", True, False),  # leadership: non-confidential only
    ],
)
def test_visibility(client, world, login, contracts, who, sees_it, sees_hr):
    headers = login(world[who])
    for key, expected in (("it", sees_it), ("hr", sees_hr)):
        status = client.get(f"{API}/contracts/{contracts[key]}", headers=headers).status_code
        assert status == (200 if expected else 404)
    listed = {i["id"] for i in client.get(f"{API}/contracts", headers=headers).json()["items"]}
    assert (contracts["it"] in listed) == sees_it
    assert (contracts["hr"] in listed) == sees_hr


def test_confidential_contract_returns_plain_not_found(client, world, login, contracts):
    res = client.get(f"{API}/contracts/{contracts['hr']}", headers=login(world["it_mgr"]))
    assert res.json() == {"error": {"code": "not_found", "message": "Contract not found"}}


def test_leadership_can_view_but_not_decide_or_edit(client, world, login, contracts):
    headers = login(world["boss"])
    detail = client.get(f"{API}/contracts/{contracts['it']}", headers=headers).json()
    assert detail["permissions"] == {"can_edit": False, "can_decide": False}
    res = client.post(f"{API}/contracts/{contracts['it']}/decision", json={"decision": "exit", "reason": "no"}, headers=headers)
    assert res.status_code == 403
    assert client.put(f"{API}/contracts/{contracts['it']}", json={"title": "x"}, headers=headers).status_code == 403


def test_procurement_only_endpoints(client, world, login):
    headers = login(world["ravi"])
    assert client.get(f"{API}/audit", headers=headers).status_code == 403
    assert client.post(f"{API}/admin/clock/advance", json={"days": 1}, headers=headers).status_code == 403


def test_dashboard_counts_respect_visibility(client, world, login, contracts):
    proc = client.get(f"{API}/dashboard/summary", headers=login(world["proc"])).json()
    assert proc["upcoming"] == 2
    assert proc["due_in_days"]["180"] == 2  # both end on 2026-10-31

    it_mgr = client.get(f"{API}/dashboard/summary", headers=login(world["it_mgr"])).json()
    assert it_mgr["upcoming"] == 1


def test_audit_log_is_append_only(client, world, login, contracts):
    for statement in ("UPDATE audit_log SET action = 'tampered'", "DELETE FROM audit_log"):
        with pytest.raises(DBAPIError, match="append-only"), engine.begin() as conn:
            conn.execute(text(statement))

    entries = client.get(f"{API}/audit", params={"action": "contract.created"}, headers=login(world["proc"])).json()
    assert entries["total"] == 2
