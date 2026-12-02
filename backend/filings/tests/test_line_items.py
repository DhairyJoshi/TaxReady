from decimal import Decimal

import pytest

from filings.models import AuditActivityLog, FilingCase

pytestmark = pytest.mark.django_db


def test_line_item_crud_and_verification_recalculates_estimated_tax(api_client, preparer_a, client_a, case_a):
    # Existing item in case_a is 100,000 INCOME. Add 20,000 DEDUCTION and 10,000 EXPENSE and 1,500 CREDIT.
    api_client.force_authenticate(user=client_a)
    add_deduction = api_client.post(
        f"/filings/{case_a.id}/items",
        {"category": "DEDUCTION", "description": "401k", "amount": "20000.00"},
        format="json",
    )
    assert add_deduction.status_code == 201
    deduction_id = add_deduction.json()["item"]["id"]

    add_expense = api_client.post(
        f"/filings/{case_a.id}/items",
        {"category": "EXPENSE", "description": "Equipment", "amount": "10000.00"},
        format="json",
    )
    assert add_expense.status_code == 201

    add_credit = api_client.post(
        f"/filings/{case_a.id}/items",
        {"category": "CREDIT", "description": "EV Credit", "amount": "1500.00"},
        format="json",
    )
    assert add_credit.status_code == 201
    # Net taxable = 100,000 - 20,000 - 10,000 = 70,000 -> 70,000 * 0.22 - 1,500 = 13,900.00
    assert Decimal(add_credit.json()["estimated_tax"]) == Decimal("13900.00")

    # Preparer verifies the deduction line item
    api_client.force_authenticate(user=preparer_a)
    verify_resp = api_client.patch(
        f"/filings/{case_a.id}/items/{deduction_id}",
        {"is_verified": True},
        format="json",
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["item"]["is_verified"] is True

    assert AuditActivityLog.objects.filter(
        filing_case=case_a,
        action="LINE_ITEM_VERIFIED",
    ).exists()


def test_filed_case_rejects_line_item_mutations(api_client, preparer_a, case_a):
    case_a.status = FilingCase.Status.FILED
    case_a.save(update_fields=["status"])

    api_client.force_authenticate(user=preparer_a)
    resp = api_client.post(
        f"/filings/{case_a.id}/items",
        {"category": "INCOME", "description": "Late 1099", "amount": "500.00"},
        format="json",
    )
    assert resp.status_code == 400
    assert resp.json()["code"] == "INVALID_STATUS_TRANSITION"
