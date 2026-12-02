from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from filings.models import AuditActivityLog, FilingCase, FilingLineItem

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def temp_media_root(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


def _sample_pdf(name: str = "w2_2025.pdf", payload: bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n") -> SimpleUploadedFile:
    return SimpleUploadedFile(name, payload, content_type="application/pdf")


def test_document_upload_rbac_isolation_and_lifecycle_locks(
    api_client, preparer_a, preparer_b, client_a, client_b, case_a
):
    # Cross-client and cross-preparer upload/list denied with 403 UNAUTHORIZED_CASE_ACCESS
    api_client.force_authenticate(user=client_b)
    resp_client_b = api_client.post(
        f"/filings/{case_a.id}/documents",
        {"file": _sample_pdf()},
        format="multipart",
    )
    assert resp_client_b.status_code == 403
    assert resp_client_b.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    api_client.force_authenticate(user=preparer_b)
    resp_prep_b = api_client.get(f"/filings/{case_a.id}/documents")
    assert resp_prep_b.status_code == 403
    assert resp_prep_b.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    # Client cannot upload while case is IN_REVIEW or FILED
    case_a.status = FilingCase.Status.IN_REVIEW
    case_a.save(update_fields=["status"])
    api_client.force_authenticate(user=client_a)
    locked_client = api_client.post(
        f"/filings/{case_a.id}/documents",
        {"file": _sample_pdf()},
        format="multipart",
    )
    assert locked_client.status_code == 400
    assert locked_client.json()["code"] == "INVALID_STATUS_TRANSITION"

    # Preparer CAN upload in IN_REVIEW
    api_client.force_authenticate(user=preparer_a)
    ok_prep = api_client.post(
        f"/filings/{case_a.id}/documents",
        {"file": _sample_pdf("preparer_workpaper.pdf")},
        format="multipart",
    )
    assert ok_prep.status_code == 201
    doc_id = ok_prep.json()["id"]

    # Unauthorized user cannot download or delete the uploaded document
    api_client.force_authenticate(user=client_b)
    dl_forbidden = api_client.get(f"/filings/{case_a.id}/documents/{doc_id}/download")
    assert dl_forbidden.status_code == 403
    del_forbidden = api_client.delete(f"/filings/{case_a.id}/documents/{doc_id}")
    assert del_forbidden.status_code == 403

    # Neither role can upload or delete when case is FILED
    case_a.status = FilingCase.Status.FILED
    case_a.save(update_fields=["status"])
    api_client.force_authenticate(user=preparer_a)
    filed_del = api_client.delete(f"/filings/{case_a.id}/documents/{doc_id}")
    assert filed_del.status_code == 400
    assert filed_del.json()["code"] == "INVALID_STATUS_TRANSITION"


def test_document_upload_rejects_disallowed_type_spoofed_magic_bytes_and_oversize(
    api_client, client_a, case_a
):
    api_client.force_authenticate(user=client_a)

    bad_ext = SimpleUploadedFile("payload.exe", b"MZ\x90\x00", content_type="application/octet-stream")
    r1 = api_client.post(f"/filings/{case_a.id}/documents", {"file": bad_ext}, format="multipart")
    assert r1.status_code == 400
    assert r1.json()["code"] == "VALIDATION_ERROR"

    spoofed_pdf = SimpleUploadedFile("fake.pdf", b"<html><script>alert(1)</script></html>", content_type="application/pdf")
    r2 = api_client.post(f"/filings/{case_a.id}/documents", {"file": spoofed_pdf}, format="multipart")
    assert r2.status_code == 400
    assert r2.json()["code"] == "VALIDATION_ERROR"

    oversized = SimpleUploadedFile("huge.pdf", b"%PDF-1.4\n" + (b"A" * (10 * 1024 * 1024 + 64)), content_type="application/pdf")
    r3 = api_client.post(f"/filings/{case_a.id}/documents", {"file": oversized}, format="multipart")
    assert r3.status_code == 400
    assert r3.json()["code"] == "VALIDATION_ERROR"


def test_document_upload_download_delete_and_line_item_set_null(
    api_client, preparer_a, client_a, case_a
):
    item = case_a.line_items.first()
    assert item is not None
    raw_bytes = b"%PDF-1.4\n%W2-TEST-DATA\n1 0 obj\n<<>>\nendobj\n"

    api_client.force_authenticate(user=client_a)
    up_resp = api_client.post(
        f"/filings/{case_a.id}/documents",
        {
            "file": _sample_pdf("w2_employer.pdf", raw_bytes),
            "line_item_id": str(item.id),
        },
        format="multipart",
    )
    assert up_resp.status_code == 201
    doc_data = up_resp.json()
    doc_id = doc_data["id"]
    assert doc_data["original_name"] == "w2_employer.pdf"
    assert doc_data["content_type"] == "application/pdf"
    assert doc_data["line_item_id"] == str(item.id)
    assert AuditActivityLog.objects.filter(filing_case=case_a, action="DOCUMENT_UPLOADED").exists()

    # Case detail includes optional documents list
    detail_resp = api_client.get(f"/filings/{case_a.id}")
    assert detail_resp.status_code == 200
    assert len(detail_resp.json()["documents"]) == 1

    # Assigned preparer can download exact bytes with nosniff header
    api_client.force_authenticate(user=preparer_a)
    dl_resp = api_client.get(f"/filings/{case_a.id}/documents/{doc_id}/download")
    assert dl_resp.status_code == 200
    assert dl_resp.headers.get("X-Content-Type-Options") == "nosniff"
    downloaded = b"".join(dl_resp.streaming_content)
    assert downloaded == raw_bytes

    # Deleting the linked line item keeps the uploaded document (SET_NULL)
    del_item_resp = api_client.delete(f"/filings/{case_a.id}/items/{item.id}")
    assert del_item_resp.status_code == 200
    assert not FilingLineItem.objects.filter(id=item.id).exists()

    list_after_item_del = api_client.get(f"/filings/{case_a.id}/documents")
    assert list_after_item_del.status_code == 200
    assert len(list_after_item_del.json()) == 1
    assert list_after_item_del.json()[0]["line_item_id"] is None

    # Deleting the document removes record & logs audit event
    del_doc = api_client.delete(f"/filings/{case_a.id}/documents/{doc_id}")
    assert del_doc.status_code == 200
    assert api_client.get(f"/filings/{case_a.id}/documents").json() == []
    assert AuditActivityLog.objects.filter(filing_case=case_a, action="DOCUMENT_DELETED").exists()


def test_case_comments_rbac_validation_and_filed_lock(
    api_client, preparer_a, preparer_b, client_a, client_b, case_a
):
    # Unassigned users receive 403 UNAUTHORIZED_CASE_ACCESS
    api_client.force_authenticate(user=client_b)
    assert api_client.get(f"/filings/{case_a.id}/comments").status_code == 403
    assert (
        api_client.post(f"/filings/{case_a.id}/comments", {"body": "Unauthorized note"}, format="json").status_code
        == 403
    )

    api_client.force_authenticate(user=preparer_b)
    assert api_client.get(f"/filings/{case_a.id}/comments").status_code == 403

    # Blank body returns 400 VALIDATION_ERROR
    api_client.force_authenticate(user=client_a)
    blank_resp = api_client.post(f"/filings/{case_a.id}/comments", {"body": "   "}, format="json")
    assert blank_resp.status_code == 400
    assert blank_resp.json()["code"] == "VALIDATION_ERROR"

    # Client and preparer can exchange persisted comments during active stages
    c1 = api_client.post(
        f"/filings/{case_a.id}/comments",
        {"body": "Uploaded W-2 and 1099 statements."},
        format="json",
    )
    assert c1.status_code == 201
    assert c1.json()["author"]["id"] == str(client_a.id)
    assert AuditActivityLog.objects.filter(filing_case=case_a, action="COMMENT_ADDED").exists()

    case_a.status = FilingCase.Status.IN_REVIEW
    case_a.save(update_fields=["status"])
    api_client.force_authenticate(user=preparer_a)
    c2 = api_client.post(
        f"/filings/{case_a.id}/comments",
        {"body": "Thanks, reviewing Form 1099 entries now."},
        format="json",
    )
    assert c2.status_code == 201

    listed = api_client.get(f"/filings/{case_a.id}/comments")
    assert listed.status_code == 200
    assert [row["body"] for row in listed.json()] == [
        "Uploaded W-2 and 1099 statements.",
        "Thanks, reviewing Form 1099 entries now.",
    ]

    # FILED cases lock new comments cleanly
    case_a.status = FilingCase.Status.FILED
    case_a.save(update_fields=["status"])
    locked = api_client.post(f"/filings/{case_a.id}/comments", {"body": "Post-filing edit"}, format="json")
    assert locked.status_code == 400
    assert locked.json()["code"] == "INVALID_STATUS_TRANSITION"


@pytest.mark.asyncio
@pytest.mark.django_db(transaction=True)
async def test_case_comment_broadcasts_filing_updated_comment_added_event(
    api_client, preparer_a, client_a, case_a
):
    from asgiref.sync import sync_to_async
    from channels.testing import WebsocketCommunicator

    from accounts.serializers import build_token_pair
    from config.asgi import application

    tokens = await sync_to_async(build_token_pair)(client_a)
    communicator = WebsocketCommunicator(application, f"/ws/sync/?token={tokens['access']}")
    connected, _ = await communicator.connect()
    assert connected

    try:
        def post_comment():
            api_client.force_authenticate(user=preparer_a)
            return api_client.post(
                f"/filings/{case_a.id}/comments",
                {"body": "Please double-check Schedule C supplies total."},
                format="json",
            )

        resp = await sync_to_async(post_comment)()
        assert resp.status_code == 201

        frame = await communicator.receive_json_from(timeout=5)
        assert frame["type"] == "FILING_UPDATED"
        assert frame["event"] == "COMMENT_ADDED"
        assert frame["case_id"] == str(case_a.id)
        assert frame["actor_id"] == str(preparer_a.id)
    finally:
        await communicator.disconnect()


@pytest.mark.django_db(transaction=True)
def test_bulk_verify_line_items_requires_preparer_and_respects_filed_lock(
    api_client, preparer_a, preparer_b, client_a, case_a
):
    api_client.force_authenticate(user=client_a)
    api_client.post(
        f"/filings/{case_a.id}/items",
        {"category": "DEDUCTION", "description": "HSA Contribution", "amount": "3500.00"},
        format="json",
    )

    # Client and unassigned preparer are rejected with 403
    assert api_client.patch(f"/filings/{case_a.id}/items/bulk-verify", {}, format="json").status_code == 403
    api_client.force_authenticate(user=preparer_b)
    assert api_client.patch(f"/filings/{case_a.id}/items/bulk-verify", {}, format="json").status_code == 403

    # Assigned preparer bulk-verifies all items cleanly and invalidates metrics cache
    api_client.force_authenticate(user=preparer_a)
    first_metrics = api_client.get("/dashboard/metrics").json()
    assert Decimal(first_metrics["total_verified_deductions"]) == Decimal("0.00")

    resp = api_client.patch(f"/filings/{case_a.id}/items/bulk-verify", {}, format="json")
    assert resp.status_code == 200
    body = resp.json()
    assert body["updated_count"] == 2
    assert all(row["is_verified"] is True for row in body["items"])
    assert AuditActivityLog.objects.filter(filing_case=case_a, action="LINE_ITEMS_BULK_VERIFIED").exists()

    updated_metrics = api_client.get("/dashboard/metrics").json()
    assert Decimal(updated_metrics["total_verified_deductions"]) == Decimal("3500.00")

    # Idempotent retry succeeds cleanly with 0 updates
    retry = api_client.patch(f"/filings/{case_a.id}/items/bulk-verify", {}, format="json")
    assert retry.status_code == 200
    assert retry.json()["updated_count"] == 0

    # FILED cases lock bulk verification
    case_a.status = FilingCase.Status.FILED
    case_a.save(update_fields=["status"])
    filed_resp = api_client.patch(f"/filings/{case_a.id}/items/bulk-verify", {}, format="json")
    assert filed_resp.status_code == 400
    assert filed_resp.json()["code"] == "INVALID_STATUS_TRANSITION"
