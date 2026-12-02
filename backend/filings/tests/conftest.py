from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient

from filings.models import FilingCase, FilingLineItem

User = get_user_model()


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def preparer_a(db):
    return User.objects.create_user(
        email="preparer.a@example.com",
        password="Password123!",
        name="Preparer Alpha",
        role="PREPARER",
    )


@pytest.fixture
def preparer_b(db):
    return User.objects.create_user(
        email="preparer.b@example.com",
        password="Password123!",
        name="Preparer Beta",
        role="PREPARER",
    )


@pytest.fixture
def client_a(db):
    return User.objects.create_user(
        email="client.a@example.com",
        password="Password123!",
        name="Client Alpha",
        role="CLIENT",
    )


@pytest.fixture
def client_b(db):
    return User.objects.create_user(
        email="client.b@example.com",
        password="Password123!",
        name="Client Beta",
        role="CLIENT",
    )


@pytest.fixture
def case_a(db, preparer_a, client_a):
    case = FilingCase.objects.create(
        preparer=preparer_a,
        client=client_a,
        tax_year=2025,
        title="Alpha 2025 Return",
        status=FilingCase.Status.DRAFT,
    )
    FilingLineItem.objects.create(
        filing_case=case,
        category=FilingLineItem.Category.INCOME,
        description="W-2 Salary",
        amount=Decimal("100000.00"),
        is_verified=False,
    )
    return case
