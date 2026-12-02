from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.utils import timezone


def broadcast_case_update(
    *,
    case_id: str,
    preparer_id: str,
    client_id: str,
    title: str,
    event: str,
    previous_status: str,
    new_status: str,
    reviewer_notes: str,
    actor_id: str,
    actor_name: str,
) -> None:
    """Broadcast a structured FILING_UPDATED event to client, preparer, and case rooms."""
    channel_layer = get_channel_layer()
    if channel_layer is None:
        return

    payload = {
        "type": "FILING_UPDATED",
        "event": event,
        "case_id": case_id,
        "title": title,
        "previous_status": previous_status,
        "new_status": new_status,
        "reviewer_notes": reviewer_notes,
        "actor_id": actor_id,
        "actor_name": actor_name,
        "timestamp": timezone.now().isoformat(),
    }

    groups = {f"user_{client_id}", f"user_{preparer_id}", f"case_{case_id}"}
    send_group = async_to_sync(channel_layer.group_send)
    for group_name in groups:
        send_group(group_name, {"type": "filing.updated", "payload": payload})
