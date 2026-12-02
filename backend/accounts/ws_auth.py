from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError


@database_sync_to_async
def _resolve_user_from_token(raw_token: str):
    jwt_auth = JWTAuthentication()
    try:
        validated = jwt_auth.get_validated_token(raw_token)
        user = jwt_auth.get_user(validated)
        return user if user.is_active else AnonymousUser()
    except (InvalidToken, TokenError, Exception):
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    """Authenticate WebSocket connections using `?token=<access_jwt>`."""

    async def __call__(self, scope, receive, send):
        query_bytes = scope.get("query_string", b"")
        params = parse_qs(query_bytes.decode("utf-8"))
        raw_token = (params.get("token") or [None])[0]
        if raw_token:
            scope["user"] = await _resolve_user_from_token(raw_token)
        else:
            scope["user"] = AnonymousUser()
        return await super().__call__(scope, receive, send)
