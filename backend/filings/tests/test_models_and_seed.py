from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command

pytestmark = pytest.mark.django_db


def test_line_item_rejects_non_positive_amount():
    from filings.models import FilingCase, FilingLineItem

    User = get_user_model()
    preparer = User.objects.create_user(email="p@example.com", password="Password123!", name="Prep", role="PREPARER")
    client = User.objects.create_user(email="c@example.com", password="Password123!", name="Client", role="CLIENT")
    case = FilingCase.objects.create(preparer=preparer, client=client, tax_year=2025, title="Test Return")

    item = FilingLineItem(
        filing_case=case,
        category=FilingLineItem.Category.INCOME,
        description="Invalid zero amount",
        amount=Decimal("0.00"),
    )
    with pytest.raises(ValidationError):
        item.full_clean()


def test_filing_case_rejects_out_of_range_tax_year():
    from filings.models import FilingCase

    User = get_user_model()
    preparer = User.objects.create_user(email="p2@example.com", password="Password123!", name="Prep2", role="PREPARER")
    client = User.objects.create_user(email="c2@example.com", password="Password123!", name="Client2", role="CLIENT")
    case = FilingCase(preparer=preparer, client=client, tax_year=1990, title="Old Return")

    with pytest.raises(ValidationError):
        case.full_clean()


def test_seed_data_command_is_idempotent_and_populates_all_statuses():
    from filings.models import AuditActivityLog, FilingCase

    User = get_user_model()
    call_command("seed_data")
    first_users = User.objects.count()
    first_cases = FilingCase.objects.count()
    first_logs = AuditActivityLog.objects.count()

    call_command("seed_data")
    assert User.objects.count() == first_users
    assert FilingCase.objects.count() == first_cases
    assert AuditActivityLog.objects.count() == first_logs

    assert User.objects.filter(role="PREPARER").count() >= 1
    assert User.objects.filter(role="CLIENT").count() >= 2
    statuses = set(FilingCase.objects.values_list("status", flat=True))
    assert {"DRAFT", "SUBMITTED", "IN_REVIEW", "CHANGES_REQUESTED", "FILED"}.issubset(statuses)
