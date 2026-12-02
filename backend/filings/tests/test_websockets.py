import pytest
from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator

from accounts.serializers import build_token_pair
from config.asgi import application
from filings.models import FilingCase

pytestmark = [pytest.mark.asyncio, pytest.mark.django_db(transaction=True)]


async def test_websocket_rejects_missing_or_invalid_jwt():
    communicator = WebsocketCommunicator(application, "/ws/sync/?token=invalid.jwt.token")
    connected, close_code = await communicator.connect()
    assert not connected


async def test_websocket_delivers_live_status_update_to_client_on_preparer_transition(
    api_client, preparer_a, client_a, case_a
):
    await sync_to_async(FilingCase.objects.filter(id=case_a.id).update)(status=FilingCase.Status.IN_REVIEW)

    client_tokens = await sync_to_async(build_token_pair)(client_a)
    communicator = WebsocketCommunicator(application, f"/ws/sync/?token={client_tokens['access']}")
    connected, _ = await communicator.connect()
    assert connected

    def transition_case():
        api_client.force_authenticate(user=preparer_a)
        return api_client.patch(
            f"/filings/{case_a.id}/status",
            {
                "status": FilingCase.Status.CHANGES_REQUESTED,
                "reviewer_notes": "Attach Form 1099 summary",
            },
            format="json",
        )

    resp = await sync_to_async(transition_case)()
    assert resp.status_code == 200

    event = await communicator.receive_json_from(timeout=5)
    assert event["type"] == "FILING_UPDATED"
    assert event["event"] == "STATUS_CHANGED"
    assert event["case_id"] == str(case_a.id)
    assert event["new_status"] == "CHANGES_REQUESTED"
    assert event["reviewer_notes"] == "Attach Form 1099 summary"

    await communicator.disconnect()


async def test_websocket_subscribe_case_rejects_unauthorized_user(client_b, case_a):
    tokens = await sync_to_async(build_token_pair)(client_b)
    communicator = WebsocketCommunicator(application, f"/ws/sync/?token={tokens['access']}")
    connected, _ = await communicator.connect()
    assert connected

    await communicator.send_json_to({"action": "subscribe_case", "case_id": str(case_a.id)})
    err = await communicator.receive_json_from(timeout=5)
    assert err["type"] == "ERROR"
    assert err["code"] == "UNAUTHORIZED_CASE_ACCESS"

    await communicator.disconnect()
