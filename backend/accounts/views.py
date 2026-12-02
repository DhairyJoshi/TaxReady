from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.models import User
from accounts.serializers import (
    LoginSerializer,
    RegisterSerializer,
    UserSummarySerializer,
    build_token_pair,
)
from common.exceptions import UnauthorizedCaseAccessError


class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        tokens = build_token_pair(user)
        return Response(
            {"user": UserSummarySerializer(user).data, **tokens},
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        tokens = build_token_pair(user)
        return Response(
            {"user": UserSummarySerializer(user).data, **tokens},
            status=status.HTTP_200_OK,
        )


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]


class ClientListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        if request.user.role != User.Role.PREPARER:
            raise UnauthorizedCaseAccessError("Only preparers can list client accounts.")
        clients = User.objects.filter(role=User.Role.CLIENT, is_active=True).order_by("name")
        return Response(UserSummarySerializer(clients, many=True).data, status=status.HTTP_200_OK)
