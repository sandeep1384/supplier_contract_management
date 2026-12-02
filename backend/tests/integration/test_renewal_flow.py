"""Renewal engine and decisions: replay of the October IT support renewal (REN-02 to REN-07)."""

from sqlalchemy import func, select

from app.models import RenewalAlert

API = "/api/v1"


def advance(client, headers, days):
    res = client.post(f"{API}/admin/clock/advance", json={"days": days}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def sent_kinds(client, headers, cid):
    alerts = client.get(f"{API}/contracts/{cid}/alerts", headers=headers).json()
    return [a["kind"] for a in alerts if a["status"] == "sent"]


def outbox_subjects(client, headers):
    return [m["subject"] for m in client.get(f"{API}/outbox", headers=headers).json()["items"]]


def test_october_replay_alert_escalate_decide(client, world, login, contract_payload):
    proc, ravi, mgr = login(world["proc"]), login(world["ravi"]), login(world["it_mgr"])
    cid = client.post(f"{API}/contracts", json=contract_payload(), headers=proc).json()["id"]

    # 1. Early review fires 150 days before expiry (2026-06-03) to the owner and Procurement (REN-04, REN-02).
    advance(client, proc, 33)
    assert sent_kinds(client, proc, cid) == ["EARLY_REVIEW"]
    detail = client.get(f"{API}/contracts/{cid}", headers=proc).json()
    assert detail["renewal"]["status"] == "decision_due"
    assert detail["alerts"][0]["recipients"] == ["ravi@northstar.example", "procurement@northstar.example"]
    assert any("Early review" in s for s in outbox_subjects(client, ravi))
    tasks = client.get(f"{API}/tasks", headers=ravi).json()
    assert len(tasks) == 1 and tasks[0]["due_date"] == "2026-09-01" and not tasks[0]["overdue"]

    # 2. Owner does not respond: notice reminders, then escalation to the manager on 2026-08-18 (REN-03, REN-05).
    advance(client, proc, 76)
    assert sent_kinds(client, proc, cid) == ["EARLY_REVIEW", "EXPIRY_90", "NOTICE_30", "ESCALATION", "NOTICE_14"]
    detail = client.get(f"{API}/contracts/{cid}", headers=proc).json()
    assert detail["renewal"]["status"] == "escalated"
    assert detail["status"] == "active"  # never renewed automatically (REN-06)
    assert any("ESCALATION" in s for s in outbox_subjects(client, mgr))
    manager_tasks = client.get(f"{API}/tasks", headers=mgr).json()
    assert manager_tasks[0]["relation"] == "escalation" and manager_tasks[0]["overdue"]

    # 3. The owner records the decision; reminders stop (Flow 2).
    res = client.post(
        f"{API}/contracts/{cid}/decision",
        json={"decision": "renegotiate", "reason": "Pricing is 12% above market; re-tender support scope."},
        headers=ravi,
    )
    assert res.status_code == 201, res.text
    decision = res.json()
    assert decision["term_end_date"] == "2026-10-31"
    assert decision["decided_by"]["on_behalf_of"] is None
    assert decision["next_step"].startswith("Procurement opens the renewal request")
    assert client.get(f"{API}/tasks", headers=ravi).json() == []

    again = client.post(f"{API}/contracts/{cid}/decision", json={"decision": "exit", "reason": "x"}, headers=ravi)
    assert again.status_code == 409

    before = len(sent_kinds(client, proc, cid))
    advance(client, proc, 90)  # past notice and expiry
    assert len(sent_kinds(client, proc, cid)) == before
    detail = client.get(f"{API}/contracts/{cid}", headers=proc).json()
    assert detail["renewal"]["status"] == "decided"
    assert detail["renewal"]["decision"]["decision"] == "renegotiate"
    assert detail["permissions"]["can_decide"] is False

    actions = {a["action"] for a in client.get(f"{API}/contracts/{cid}/audit", headers=proc, params={"size": 200}).json()["items"]}
    assert {"contract.created", "alert.sent", "task.created", "task.escalated", "decision.recorded", "task.closed"} <= actions


def test_missed_notice_is_flagged_never_auto_handled(client, world, login, contract_payload):
    proc = login(world["proc"])
    cid = client.post(f"{API}/contracts", json=contract_payload(), headers=proc).json()["id"]
    advance(client, proc, 124)  # 2026-09-02, the day after the notice deadline
    detail = client.get(f"{API}/contracts/{cid}", headers=proc).json()
    assert detail["renewal"]["status"] == "notice_missed"
    assert detail["renewal"]["severity"] == "critical"
    assert detail["status"] == "active"
    assert "NOTICE_MISSED" in sent_kinds(client, proc, cid)


def test_late_registration_sends_only_latest_reminder(client, world, login, contract_payload):
    proc = login(world["proc"])
    # Business date 2026-05-01; expiry in 20 days, no notice period, standard tier.
    payload = contract_payload(end_date="2026-05-21", notice_days=0, tier="standard", review_lead_days=None)
    cid = client.post(f"{API}/contracts", json=payload, headers=proc).json()["id"]
    alerts = client.get(f"{API}/contracts/{cid}/alerts", headers=proc).json()
    # One "30 days" reminder, not three stale ones. The escalation date (expiry - 23 days)
    # has already passed, so the manager is escalated straight away.
    assert [(a["kind"], a["status"]) for a in alerts if a["status"] != "planned"] == [
        ("EXPIRY_90", "skipped"),
        ("EXPIRY_60", "skipped"),
        ("EXPIRY_30", "sent"),
        ("ESCALATION", "sent"),
    ]


def test_daily_job_is_safe_to_rerun(client, world, login, contract_payload, db):
    proc = login(world["proc"])
    client.post(f"{API}/contracts", json=contract_payload(), headers=proc)
    advance(client, proc, 40)
    count = db.scalar(select(func.count(RenewalAlert.id)))
    for _ in range(3):
        assert client.post(f"{API}/admin/renewals/run", headers=proc).json()["alerts_sent"] == 0
    assert db.scalar(select(func.count(RenewalAlert.id))) == count


def test_delegate_receives_alerts_and_decides_on_behalf(client, world, login, contract_payload):
    proc, ravi, sara = login(world["proc"]), login(world["ravi"]), login(world["sara"])
    cid = client.post(f"{API}/contracts", json=contract_payload(), headers=proc).json()["id"]

    # Sara cannot see Ravi's contract until he is out of office and names her (REN-09).
    assert client.get(f"{API}/contracts/{cid}", headers=sara).status_code == 404
    res = client.put(f"{API}/users/me/delegation", json={"out_of_office": True, "delegate_id": world["sara"].id}, headers=ravi)
    assert res.status_code == 200 and res.json()["out_of_office"] is True

    advance(client, proc, 33)
    alert = client.get(f"{API}/contracts/{cid}/alerts", headers=sara).json()[0]
    assert "sara@northstar.example" in alert["recipients"]
    assert client.get(f"{API}/tasks", headers=sara).json()[0]["relation"] == "delegate"

    res = client.post(f"{API}/contracts/{cid}/decision", json={"decision": "renew", "reason": "Service is good"}, headers=sara)
    assert res.status_code == 201
    assert res.json()["decided_by"]["on_behalf_of"]["id"] == world["ravi"].id


def test_end_date_change_starts_a_new_term(client, world, login, contract_payload):
    proc, ravi = login(world["proc"]), login(world["ravi"])
    cid = client.post(f"{API}/contracts", json=contract_payload(), headers=proc).json()["id"]
    advance(client, proc, 33)
    client.post(f"{API}/contracts/{cid}/decision", json={"decision": "renew", "reason": "Renewed for 2 years"}, headers=ravi)

    res = client.put(f"{API}/contracts/{cid}", json={"end_date": "2028-10-31"}, headers=proc)
    assert res.status_code == 200
    renewal = res.json()["renewal"]
    assert renewal["status"] == "upcoming" and renewal["decision"] is None
    assert client.get(f"{API}/contracts/{cid}/decision", headers=proc).status_code == 404
