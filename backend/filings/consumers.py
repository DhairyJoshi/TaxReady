from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from common.exceptions import ApiDomainError
from filings.services import get_authorized_case


class LiveSyncConsumer(AsyncJsonWebsocketConsumer):
    """Persistent user-scoped WebSocket supporting authorized case room subscriptions."""

    async def connect(self) -> None:
        user = self.scope.get("user")
        if not user or not user.is_authenticated:
            await self.close(code=4001)
            return

        self.user = user
        self.user_group = f"user_{user.id}"
        self.case_groups: set[str] = set()

        await self.channel_layer.group_add(self.user_group, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code: int) -> None:
        user_group = getattr(self, "user_group", None)
        if user_group:
            await self.channel_layer.group_discard(user_group, self.channel_name)
        for group_name in getattr(self, "case_groups", set()):
            await self.channel_layer.group_discard(group_name, self.channel_name)

    async def receive_json(self, content: dict, **kwargs) -> None:
        action = content.get("action")
        case_id = content.get("case_id")
        if not case_id:
            return

        group_name = f"case_{case_id}"
        if action == "subscribe_case":
            try:
                await database_sync_to_async(get_authorized_case)(str(case_id), self.user)
            except ApiDomainError as exc:
                await self.send_json(
                    {
                        "type": "ERROR",
                        "code": exc.code,
                        "message": exc.message,
                        "case_id": str(case_id),
                    }
                )
                return

            if group_name not in self.case_groups:
                await self.channel_layer.group_add(group_name, self.channel_name)
                self.case_groups.add(group_name)
        elif action == "unsubscribe_case" and group_name in self.case_groups:
            await self.channel_layer.group_discard(group_name, self.channel_name)
            self.case_groups.discard(group_name)

    async def filing_updated(self, event: dict) -> None:
        await self.send_json(event["payload"])
