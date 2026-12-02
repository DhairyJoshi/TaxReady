import uuid

import pytest

from filings.models import FilingCase

pytestmark = pytest.mark.django_db


def test_cross_client_and_cross_preparer_access_denied(api_client, preparer_b, client_a, client_b, case_a):
    # Client B cannot access Client A's case
    api_client.force_authenticate(user=client_b)
    resp = api_client.get(f"/filings/{case_a.id}")
    assert resp.status_code == 403
    assert resp.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    # Preparer B cannot access Preparer A's case
    api_client.force_authenticate(user=preparer_b)
    resp_prep = api_client.get(f"/filings/{case_a.id}")
    assert resp_prep.status_code == 403
    assert resp_prep.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    # Client A CAN access their own case
    api_client.force_authenticate(user=client_a)
    resp_ok = api_client.get(f"/filings/{case_a.id}")
    assert resp_ok.status_code == 200
    assert resp_ok.json()["id"] == str(case_a.id)


def test_nonexistent_or_invalid_uuid_returns_case_not_found(api_client, client_a):
    api_client.force_authenticate(user=client_a)
    missing = api_client.get(f"/filings/{uuid.uuid4()}")
    assert missing.status_code == 404
    assert missing.json()["code"] == "CASE_NOT_FOUND"

    malformed = api_client.get("/filings/not-a-valid-uuid")
    assert malformed.status_code == 404
    assert malformed.json()["code"] == "CASE_NOT_FOUND"


def test_list_filings_scoping_and_filtering(api_client, preparer_a, preparer_b, client_a, client_b, case_a):
    FilingCase.objects.create(
        preparer=preparer_b,
        client=client_b,
        tax_year=2024,
        title="Beta 2024 Return",
        status=FilingCase.Status.SUBMITTED,
    )

    api_client.force_authenticate(user=client_a)
    res = api_client.get("/filings?search=Alpha&tax_year=2025")
    assert res.status_code == 200
    assert res.json()["count"] == 1
    assert res.json()["results"][0]["title"] == "Alpha 2025 Return"

    api_client.force_authenticate(user=client_b)
    res_b = api_client.get("/filings")
    assert res_b.status_code == 200
    titles = [row["title"] for row in res_b.json()["results"]]
    assert titles == ["Beta 2024 Return"]


def test_client_cannot_create_case_or_verify_line_item(api_client, client_a, case_a):
    api_client.force_authenticate(user=client_a)

    create_resp = api_client.post(
        "/filings",
        {"client_id": str(client_a.id), "tax_year": 2025, "title": "Unauthorized"},
        format="json",
    )
    assert create_resp.status_code == 403
    assert create_resp.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    item = case_a.line_items.first()
    verify_resp = api_client.patch(
        f"/filings/{case_a.id}/items/{item.id}",
        {"is_verified": True},
        format="json",
    )
    assert verify_resp.status_code == 403
    assert verify_resp.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    notes_forbidden = api_client.patch(
        f"/filings/{case_a.id}",
        {"reviewer_notes": "Trying to bypass preparer"},
        format="json",
    )
    assert notes_forbidden.status_code == 403
    assert notes_forbidden.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"


def test_preparer_can_update_reviewer_notes_and_log_audit_entry(api_client, preparer_a, case_a):
    api_client.force_authenticate(user=preparer_a)
    resp = api_client.patch(
        f"/filings/{case_a.id}",
        {"reviewer_notes": "Attach W-2 PDF copy before submitting."},
        format="json",
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["reviewer_notes"] == "Attach W-2 PDF copy before submitting."
    assert any(log["action"] == "CASE_UPDATED" for log in body["audit_logs"])
