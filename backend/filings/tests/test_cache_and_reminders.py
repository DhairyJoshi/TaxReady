from decimal import Decimal

import pytest

from filings.models import AuditActivityLog, FilingCase, FilingLineItem

pytestmark = pytest.mark.django_db(transaction=True)


def test_dashboard_metrics_cached_and_invalidated_on_mutations(api_client, preparer_a, client_a, case_a):
    # Create a verified deduction on case_a first via API, then fetch metrics
    api_client.force_authenticate(user=client_a)
    add_item = api_client.post(
        f"/filings/{case_a.id}/items",
        {"category": "DEDUCTION", "description": "IRA", "amount": "5000.00"},
        format="json",
    )
    assert add_item.status_code == 201
    item_id = add_item.json()["item"]["id"]

    api_client.force_authenticate(user=preparer_a)
    first_metrics = api_client.get("/dashboard/metrics")
    assert first_metrics.status_code == 200
    body_1 = first_metrics.json()
    assert body_1["total_cases"] == 1
    assert Decimal(body_1["total_verified_deductions"]) == Decimal("0.00")

    # Second call hits cache -> identical cached_at
    second_metrics = api_client.get("/dashboard/metrics")
    assert second_metrics.status_code == 200
    assert second_metrics.json()["cached_at"] == body_1["cached_at"]

    # Verifying the deduction item invalidates cache -> updated total_verified_deductions
    verify_resp = api_client.patch(
        f"/filings/{case_a.id}/items/{item_id}",
        {"is_verified": True},
        format="json",
    )
    assert verify_resp.status_code == 200

    third_metrics = api_client.get("/dashboard/metrics")
    assert third_metrics.status_code == 200
    body_3 = third_metrics.json()
    assert body_3["cached_at"] != body_1["cached_at"]
    assert Decimal(body_3["total_verified_deductions"]) == Decimal("5000.00")

    # Status change also invalidates both preparer & client caches
    api_client.force_authenticate(user=client_a)
    client_metrics_before = api_client.get("/dashboard/metrics").json()
    assert client_metrics_before["pending_review_count"] == 0

    submit_resp = api_client.patch(
        f"/filings/{case_a.id}/status",
        {"status": FilingCase.Status.SUBMITTED},
        format="json",
    )
    assert submit_resp.status_code == 200

    client_metrics_after = api_client.get("/dashboard/metrics").json()
    assert client_metrics_after["pending_review_count"] == 1
    assert client_metrics_after["cached_at"] != client_metrics_before["cached_at"]


def test_send_batch_reminders_queues_and_logs_only_pending_client_action_cases(
    api_client, preparer_a, preparer_b, client_a, client_b, case_a, caplog, settings
):
    settings.CELERY_TASK_ALWAYS_EAGER = True
    # Create an IN_REVIEW case (should NOT be reminded) and another CHANGES_REQUESTED case (SHOULD be reminded)
    changes_case = FilingCase.objects.create(
        preparer=preparer_a,
        client=client_a,
        tax_year=2024,
        title="2024 Amended Return",
        status=FilingCase.Status.CHANGES_REQUESTED,
    )
    FilingCase.objects.create(
        preparer=preparer_a,
        client=client_a,
        tax_year=2025,
        title="Under Review Return",
        status=FilingCase.Status.IN_REVIEW,
    )
    # Case belonging to preparer_b (should NOT be reminded)
    other_case = FilingCase.objects.create(
        preparer=preparer_b,
        client=client_b,
        tax_year=2025,
        title="Other Preparer Draft",
        status=FilingCase.Status.DRAFT,
    )

    api_client.force_authenticate(user=client_a)
    forbidden = api_client.post("/filings/send-reminders")
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    api_client.force_authenticate(user=preparer_a)
    with caplog.at_level("INFO"):
        resp = api_client.post("/filings/send-reminders")

    assert resp.status_code == 202
    data = resp.json()
    assert data["status"] == "QUEUED"
    assert data["queued_count"] == 2
    assert data["task_id"]

    assert AuditActivityLog.objects.filter(filing_case=case_a, action="REMINDER_SENT").exists()
    assert AuditActivityLog.objects.filter(filing_case=changes_case, action="REMINDER_SENT").exists()
    assert not AuditActivityLog.objects.filter(filing_case=other_case, action="REMINDER_SENT").exists()
    assert "MOCK_REMINDER_DISPATCHED" in caplog.text
