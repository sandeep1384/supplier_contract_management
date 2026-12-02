"""Register (REG-01, REG-02, REG-05), notice deadline (REN-01), errors and listing (REN-08)."""

API = "/api/v1"


def test_create_contract_calculates_notice_deadline(client, world, login, contract_payload):
    res = client.post(f"{API}/contracts", json=contract_payload(), headers=login(world["proc"]))
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["notice_deadline"] == "2026-09-01"
    assert body["value"] == "480000.00"
    assert body["owner"]["id"] == world["ravi"].id
    assert body["supplier"]["name"] == "Corelink Support Services Ltd"
    assert body["status"] == "active"
    assert body["renewal"]["status"] == "upcoming"
    assert body["renewal"]["escalation_date"] == "2026-08-18"
    assert body["renewal"]["decision"] is None
    assert body["permissions"] == {"can_edit": True, "can_decide": True}
    planned = [a["kind"] for a in body["alerts"] if a["status"] == "planned"]
    assert planned[0] == "EARLY_REVIEW" and "ESCALATION" in planned


def test_validation_errors_use_one_shape(client, world, login, contract_payload):
    payload = contract_payload(end_date="2023-01-01", notice_days=400)
    del payload["owner_id"]
    res = client.post(f"{API}/contracts", json=payload, headers=login(world["proc"]))
    assert res.status_code == 400
    error = res.json()["error"]
    assert error["code"] == "validation_failed"
    assert set(error["fields"]) == {"owner_id", "notice_days"}


def test_cross_field_rules(client, world, login, contract_payload):
    headers = login(world["proc"])
    res = client.post(f"{API}/contracts", json=contract_payload(end_date="2023-01-01"), headers=headers)
    assert res.json()["error"]["fields"] == {"end_date": "End date must be after the start date"}

    res = client.post(f"{API}/contracts", json=contract_payload(review_lead_days=None), headers=headers)
    assert "review_lead_days" in res.json()["error"]["fields"]

    res = client.post(f"{API}/contracts", json=contract_payload(erp_supplier_id="SUP-404"), headers=headers)
    assert "erp_supplier_id" in res.json()["error"]["fields"]


def test_duplicate_reference_conflicts(client, world, login, contract_payload):
    headers = login(world["proc"])
    assert client.post(f"{API}/contracts", json=contract_payload(), headers=headers).status_code == 201
    res = client.post(f"{API}/contracts", json=contract_payload(), headers=headers)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "conflict"


def test_only_procurement_registers_and_token_required(client, world, login, contract_payload):
    assert client.post(f"{API}/contracts", json=contract_payload()).status_code == 401
    res = client.post(f"{API}/contracts", json=contract_payload(), headers=login(world["ravi"]))
    assert res.status_code == 403


def test_update_logs_old_and_new_values(client, world, login, contract_payload):
    headers = login(world["proc"])
    cid = client.post(f"{API}/contracts", json=contract_payload(), headers=headers).json()["id"]

    res = client.put(f"{API}/contracts/{cid}", json={"value": "500000.00", "notice_days": 90}, headers=headers)
    assert res.status_code == 200, res.text
    assert res.json()["notice_deadline"] == "2026-08-02"

    audit = client.get(f"{API}/contracts/{cid}/audit", headers=headers).json()["items"]
    update = next(a for a in audit if a["action"] == "contract.updated")
    assert update["details"]["changes"] == {
        "value": {"old": "480000.00", "new": "500000.00"},
        "notice_days": {"old": 60, "new": 90},
    }
    assert update["actor_id"] == world["proc"].id


def test_update_rejects_empty_required_field(client, world, login, contract_payload):
    headers = login(world["proc"])
    cid = client.post(f"{API}/contracts", json=contract_payload(), headers=headers).json()["id"]
    res = client.put(f"{API}/contracts/{cid}", json={"title": None}, headers=headers)
    assert res.status_code == 400
    assert "title" in res.json()["error"]["fields"]


def test_list_filters_by_window_and_search(client, world, login, contract_payload):
    headers = login(world["proc"])
    client.post(f"{API}/contracts", json=contract_payload(), headers=headers)  # notice 2026-09-01
    client.post(
        f"{API}/contracts",
        json=contract_payload(contract_ref="NS-IT-0002", title="Network Service", erp_supplier_id="SUP-10002",
                              end_date="2026-06-15", notice_days=30, tier="standard", review_lead_days=None),
        headers=headers,
    )  # fmt: skip

    in_60 = client.get(f"{API}/contracts", params={"window": 60}, headers=headers).json()
    assert [i["contract_ref"] for i in in_60["items"]] == ["NS-IT-0002"]
    assert in_60["total"] == 1

    found = client.get(f"{API}/contracts", params={"q": "corelink"}, headers=headers).json()
    assert [i["contract_ref"] for i in found["items"]] == ["NS-IT-0001"]

    bad = client.get(f"{API}/contracts", params={"window": 45}, headers=headers)
    assert bad.status_code == 400
