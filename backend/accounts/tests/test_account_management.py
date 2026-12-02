import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db

User = get_user_model()


def test_patch_me_updates_name_only_and_keeps_role_immutable():
    client = APIClient()
    user = User.objects.create_user(
        email="client.me@example.com",
        password="Password123!",
        name="Jordan Rivera",
        role="CLIENT",
    )

    client.force_authenticate(user=user)
    blank = client.patch("/auth/me", {"name": "   "}, format="json")
    assert blank.status_code == 400
    assert blank.json()["code"] == "VALIDATION_ERROR"

    resp = client.patch(
        "/auth/me",
        {
            "name": "Jordan M. Rivera",
            "role": "PREPARER",
            "email": "attacker@example.com",
        },
        format="json",
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Jordan M. Rivera"
    assert data["role"] == "CLIENT"
    assert data["email"] == "client.me@example.com"

    user.refresh_from_db()
    assert user.name == "Jordan M. Rivera"
    assert user.role == "CLIENT"
    assert user.email == "client.me@example.com"


def test_change_password_validates_current_and_minimum_length():
    client = APIClient()
    user = User.objects.create_user(
        email="pw@example.com",
        password="OldPassword123!",
        name="Pat User",
        role="PREPARER",
    )
    client.force_authenticate(user=user)

    wrong_old = client.post(
        "/auth/change-password",
        {"current_password": "WrongPassword!", "new_password": "NewPassword456!"},
        format="json",
    )
    assert wrong_old.status_code == 400
    assert wrong_old.json()["code"] == "VALIDATION_ERROR"

    short_new = client.post(
        "/auth/change-password",
        {"current_password": "OldPassword123!", "new_password": "short"},
        format="json",
    )
    assert short_new.status_code == 400
    assert short_new.json()["code"] == "VALIDATION_ERROR"

    ok = client.post(
        "/auth/change-password",
        {"current_password": "OldPassword123!", "new_password": "NewPassword456!"},
        format="json",
    )
    assert ok.status_code == 200

    client.force_authenticate(user=None)
    assert (
        client.post(
            "/auth/login",
            {"email": "pw@example.com", "password": "OldPassword123!"},
            format="json",
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/auth/login",
            {"email": "pw@example.com", "password": "NewPassword456!"},
            format="json",
        ).status_code
        == 200
    )


def test_logout_blacklists_refresh_token_idempotently():
    client = APIClient()
    User.objects.create_user(
        email="logout@example.com",
        password="Password123!",
        name="Logout User",
        role="CLIENT",
    )

    login = client.post(
        "/auth/login",
        {"email": "logout@example.com", "password": "Password123!"},
        format="json",
    )
    assert login.status_code == 200
    tokens = login.json()

    # Authenticated logout blacklists refresh token
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    first_logout = client.post("/auth/logout", {"refresh": tokens["refresh"]}, format="json")
    assert first_logout.status_code == 200

    # Idempotent retry succeeds gracefully
    retry_logout = client.post("/auth/logout", {"refresh": tokens["refresh"]}, format="json")
    assert retry_logout.status_code == 200

    # Refresh endpoint now rejects the revoked refresh token
    client.credentials()
    refresh_after = client.post("/auth/refresh", {"refresh": tokens["refresh"]}, format="json")
    assert refresh_after.status_code == 401
