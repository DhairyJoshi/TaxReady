from django.urls import re_path

from filings.consumers import LiveSyncConsumer

websocket_urlpatterns = [
    re_path(r"^ws/sync/?$", LiveSyncConsumer.as_asgi()),
]
