"""CSV import of existing trackers (REG-04)."""

API = "/api/v1"

HEADER = "contract_ref,title,erp_supplier_id,division,owner_email,start_date,end_date,notice_days,auto_renew,value"


def upload(client, headers, csv_text):
    return client.post(f"{API}/imports", files={"file": ("tracker.csv", csv_text.encode(), "text/csv")}, headers=headers)


def test_import_creates_valid_rows_and_flags_bad_ones(client, world, login):
    headers = login(world["proc"])
    csv_text = "\n".join(
        [
            HEADER,
            "NS-IT-1001,Endpoint Protection,SUP-10002,IT,ravi@northstar.example,2024-09-01,2026-08-31,30,yes,54000.00",
            "NS-IT-1002,Window Cleaning,SUP-10002,IT,,2025-01-01,2026-12-31,30,yes,9000.00",
            "NS-IT-1003,Testing,SUP-10002,IT,ravi@northstar.example,2025-02-01,31/01/2027,30,no,18000.00",
            "NS-IT-1004,Registrar,SUP-99999,IT,ravi@northstar.example,2025-03-01,2027-02-28,30,yes,1200.00",
        ]
    )
    res = upload(client, headers, csv_text)
    assert res.status_code == 201, res.text
    result = res.json()
    assert (result["rows"], result["created"], result["flagged"]) == (4, 1, 3)
    problems = {i["row_no"]: " ".join(i["problems"]) for i in result["issues"]}
    assert "owner_email" in problems[3]
    assert "end_date" in problems[4]
    assert "erp_supplier_id" in problems[5]

    listed = client.get(f"{API}/contracts", headers=headers).json()
    assert [i["contract_ref"] for i in listed["items"]] == ["NS-IT-1001"]

    batch = result["batch_id"]
    issue_id = result["issues"][0]["id"]
    assert client.delete(f"{API}/imports/{batch}/issues/{issue_id}", headers=headers).status_code == 204
    assert len(client.get(f"{API}/imports/{batch}/issues", headers=headers).json()) == 2
    actions = [a["action"] for a in client.get(f"{API}/audit", headers=headers).json()["items"]]
    assert "import_issue.dismissed" in actions and "import.completed" in actions


def test_import_rejects_missing_columns(client, world, login):
    res = upload(client, login(world["proc"]), "contract_ref,title\nNS-1,Thing\n")
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "import_invalid"
    assert "owner_email" in res.json()["error"]["fields"]["columns"]
