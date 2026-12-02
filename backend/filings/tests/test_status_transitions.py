import pytest

from filings.models import AuditActivityLog, FilingCase

pytestmark = pytest.mark.django_db


def test_invalid_status_transitions_rejected_with_structured_error(api_client, preparer_a, client_a, case_a):
    # Preparer cannot jump DRAFT -> FILED directly
    api_client.force_authenticate(user=preparer_a)
    resp = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.FILED},
        format="json",
    )
    assert resp.status_code == 400
    assert resp.json()["code"] == "INVALID_STATUS_TRANSITION"

    # Client cannot move case directly to IN_REVIEW or FILED
    api_client.force_authenticate(user=client_a)
    resp_client = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.IN_REVIEW},
        format="json",
    )
    assert resp_client.status_code == 400
    assert resp_client.json()["code"] == "INVALID_STATUS_TRANSITION"


def test_full_role_gated_lifecycle_records_audit_logs(api_client, preparer_a, client_a, case_a):
    # 1. Client submits DRAFT -> SUBMITTED
    api_client.force_authenticate(user=client_a)
    r1 = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.SUBMITTED},
        format="json",
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "SUBMITTED"

    # 2. Preparer moves SUBMITTED -> IN_REVIEW
    api_client.force_authenticate(user=preparer_a)
    r2 = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.IN_REVIEW},
        format="json",
    )
    assert r2.status_code == 200

    # 3. Preparer moves IN_REVIEW -> CHANGES_REQUESTED with reviewer_notes
    r3 = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.CHANGES_REQUESTED, "reviewer_notes": "Upload 1099 breakdown"},
        format="json",
    )
    assert r3.status_code == 200
    assert r3.json()["reviewer_notes"] == "Upload 1099 breakdown"

    # 4. Client resubmits CHANGES_REQUESTED -> SUBMITTED
    api_client.force_authenticate(user=client_a)
    r4 = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.SUBMITTED},
        format="json",
    )
    assert r4.status_code == 200

    # 5. Preparer finishes IN_REVIEW -> FILED
    api_client.force_authenticate(user=preparer_a)
    assert api_client.patch(f"/filings/{case_a.id}/status", {"status": "IN_REVIEW"}, format="json").status_code == 200
    r5 = api_client.patch(f"/filings/{case_a.id}/status", {"status": "FILED"}, format="json")
    assert r5.status_code == 200

    # Terminal FILED cannot transition back
    r6 = api_client.patch(f"/filings/{case_a.id}/status", {"status": "IN_REVIEW"}, format="json")
    assert r6.status_code == 400
    assert r6.json()["code"] == "INVALID_STATUS_TRANSITION"

    logs = AuditActivityLog.objects.filter(filing_case=case_a, action="STATUS_CHANGED")
    assert logs.count() == 6
