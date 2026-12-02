import pytest

pytestmark = pytest.mark.django_db


def test_reminder_task_status_is_preparer_isolated_and_returns_result(
    api_client, preparer_a, preparer_b, client_a, case_a, settings
):
    settings.CELERY_TASK_ALWAYS_EAGER = True

    api_client.force_authenticate(user=preparer_a)
    enqueued = api_client.post("/filings/send-reminders")
    assert enqueued.status_code == 202
    task_id = enqueued.json()["task_id"]

    # Client and other preparer cannot inspect preparer_a's batch task
    api_client.force_authenticate(user=client_a)
    assert api_client.get(f"/filings/reminders/{task_id}").status_code == 403

    api_client.force_authenticate(user=preparer_b)
    assert api_client.get(f"/filings/reminders/{task_id}").status_code == 403

    # Owner preparer reads completion status and dispatched_count
    api_client.force_authenticate(user=preparer_a)
    status_resp = api_client.get(f"/filings/reminders/{task_id}")
    assert status_resp.status_code == 200
    payload = status_resp.json()
    assert payload["task_id"] == task_id
    assert payload["state"] == "SUCCESS"
    assert payload["result"]["dispatched_count"] == 1


def test_health_endpoint_checks_database_and_cache_even_with_stale_auth(api_client, monkeypatch):
    # Should work without authentication and ignore stale Bearer tokens
    api_client.credentials(HTTP_AUTHORIZATION="Bearer expired.or.invalid.token")
    ok_resp = api_client.get("/health")
    assert ok_resp.status_code == 200
    assert ok_resp.json() == {"status": "ok", "database": "ok", "cache": "ok"}

    # Degraded cache returns 503 cleanly
    from django.core.cache import cache

    def broken_cache_set(*args, **kwargs):
        raise RuntimeError("Redis unavailable")

    monkeypatch.setattr(cache, "set", broken_cache_set)
    degraded = api_client.get("/health")
    assert degraded.status_code == 503
    assert degraded.json()["status"] == "degraded"
    assert degraded.json()["database"] == "ok"
    assert degraded.json()["cache"] == "error"
