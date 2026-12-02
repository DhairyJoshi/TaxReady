import jwt
import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def test_register_creates_user_and_returns_jwt_without_password_leak():
    client = APIClient()
    response = client.post(
        "/auth/register",
        {
            "name": "Alice Client",
            "email": "alice@example.com",
            "password": "StrongPassword123!",
            "role": "CLIENT",
        },
        format="json",
    )

    assert response.status_code == 201
    data = response.json()
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["role"] == "CLIENT"
    assert "password" not in data["user"]
    assert "password_hash" not in data["user"]
    assert "access" in data and "refresh" in data

    user_model = get_user_model()
    user = user_model.objects.get(email="alice@example.com")
    assert user.check_password("StrongPassword123!")


def test_register_duplicate_email_returns_structured_validation_error():
    client = APIClient()
    payload = {
        "name": "Bob Preparer",
        "email": "bob@example.com",
        "password": "StrongPassword123!",
        "role": "PREPARER",
    }
    first = client.post("/auth/register", payload, format="json")
    assert first.status_code == 201

    second = client.post("/auth/register", payload, format="json")
    assert second.status_code == 400
    body = second.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert "email" in body["details"]


def test_login_embeds_role_and_email_claims_in_jwt():
    client = APIClient()
    user_model = get_user_model()
    user_model.objects.create_user(
        email="prep@example.com",
        password="StrongPassword123!",
        name="Pat Preparer",
        role="PREPARER",
    )

    response = client.post(
        "/auth/login",
        {"email": "prep@example.com", "password": "StrongPassword123!"},
        format="json",
    )

    assert response.status_code == 200
    data = response.json()
    assert data["user"]["role"] == "PREPARER"
    decoded = jwt.decode(data["access"], settings.SECRET_KEY, algorithms=["HS256"])
    assert decoded["role"] == "PREPARER"
    assert decoded["email"] == "prep@example.com"


def test_clients_endpoint_restricted_to_preparers():
    client = APIClient()
    user_model = get_user_model()
    preparer = user_model.objects.create_user(
        email="prep2@example.com",
        password="StrongPassword123!",
        name="Pat Preparer",
        role="PREPARER",
    )
    client_user = user_model.objects.create_user(
        email="client2@example.com",
        password="StrongPassword123!",
        name="Carl Client",
        role="CLIENT",
    )

    client.force_authenticate(user=client_user)
    forbidden = client.get("/auth/clients")
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "UNAUTHORIZED_CASE_ACCESS"

    client.force_authenticate(user=preparer)
    allowed = client.get("/auth/clients")
    assert allowed.status_code == 200
    emails = [row["email"] for row in allowed.json()]
    assert "client2@example.com" in emails
    assert "prep2@example.com" not in emails
