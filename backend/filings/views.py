from django.db.models import Q
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from common.exceptions import DomainValidationError, UnauthorizedCaseAccessError
from filings.cache import get_or_compute_dashboard_metrics
from filings.models import FilingCase
from filings.serializers import (
    CreateFilingCaseSerializer,
    FilingCaseDetailSerializer,
    FilingCaseListSerializer,
    FilingLineItemSerializer,
    LineItemCreateSerializer,
    LineItemPatchSerializer,
    StatusTransitionSerializer,
    UpdateFilingMetadataSerializer,
)
from filings.services import (
    add_line_item,
    create_filing_case,
    delete_line_item,
    get_authorized_case,
    get_scoped_filings_queryset,
    transition_filing_status,
    update_filing_metadata,
    update_line_item,
)
from filings.tasks import REMINDABLE_STATUSES, send_batch_reminders_task


class FilingsPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class FilingListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        queryset = get_scoped_filings_queryset(request.user)

        status_filter = request.query_params.get("status", "").strip()
        if status_filter:
            queryset = queryset.filter(status=status_filter)

        tax_year = request.query_params.get("tax_year", "").strip()
        if tax_year:
            try:
                queryset = queryset.filter(tax_year=int(tax_year))
            except ValueError as exc:
                raise DomainValidationError(
                    "Invalid tax_year filter.",
                    details={"tax_year": ["Must be an integer year."]},
                ) from exc

        search = request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(Q(title__icontains=search) | Q(client__name__icontains=search))

        paginator = FilingsPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = FilingCaseListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request: Request) -> Response:
        serializer = CreateFilingCaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        case = create_filing_case(
            preparer=request.user,
            client_id=str(serializer.validated_data["client_id"]),
            tax_year=serializer.validated_data["tax_year"],
            title=serializer.validated_data["title"],
            reviewer_notes=serializer.validated_data.get("reviewer_notes", ""),
        )
        refetched = get_authorized_case(str(case.id), request.user)
        return Response(FilingCaseDetailSerializer(refetched).data, status=status.HTTP_201_CREATED)


class FilingDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, case_id: str) -> Response:
        case = get_authorized_case(case_id, request.user)
        return Response(FilingCaseDetailSerializer(case).data, status=status.HTTP_200_OK)

    def patch(self, request: Request, case_id: str) -> Response:
        serializer = UpdateFilingMetadataSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        case = update_filing_metadata(
            case_id=case_id,
            user=request.user,
            **serializer.validated_data,
        )
        refetched = get_authorized_case(str(case.id), request.user)
        return Response(FilingCaseDetailSerializer(refetched).data, status=status.HTTP_200_OK)


class FilingLineItemCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request: Request, case_id: str) -> Response:
        serializer = LineItemCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        case, item = add_line_item(
            case_id=case_id,
            user=request.user,
            **serializer.validated_data,
        )
        return Response(
            {
                "item": FilingLineItemSerializer(item).data,
                "estimated_tax": str(case.estimated_tax),
            },
            status=status.HTTP_201_CREATED,
        )


class FilingLineItemDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request: Request, case_id: str, item_id: str) -> Response:
        serializer = LineItemPatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        case, item = update_line_item(
            case_id=case_id,
            item_id=item_id,
            user=request.user,
            data=serializer.validated_data,
        )
        return Response(
            {
                "item": FilingLineItemSerializer(item).data,
                "estimated_tax": str(case.estimated_tax),
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request: Request, case_id: str, item_id: str) -> Response:
        case = delete_line_item(case_id=case_id, item_id=item_id, user=request.user)
        return Response(
            {"estimated_tax": str(case.estimated_tax)},
            status=status.HTTP_200_OK,
        )


class FilingStatusTransitionView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request: Request, case_id: str) -> Response:
        serializer = StatusTransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        case = transition_filing_status(
            case_id=case_id,
            user=request.user,
            target_status=serializer.validated_data["status"],
            reviewer_notes=serializer.validated_data.get("reviewer_notes"),
        )
        refetched = get_authorized_case(str(case.id), request.user)
        return Response(FilingCaseDetailSerializer(refetched).data, status=status.HTTP_200_OK)


class DashboardMetricsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request) -> Response:
        metrics = get_or_compute_dashboard_metrics(request.user)
        return Response(metrics, status=status.HTTP_200_OK)


class SendRemindersView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request: Request) -> Response:
        if request.user.role != User.Role.PREPARER:
            raise UnauthorizedCaseAccessError("Only preparers can dispatch batch filing reminders.")

        queued_count = FilingCase.objects.filter(
            preparer=request.user,
            status__in=REMINDABLE_STATUSES,
        ).count()
        async_result = send_batch_reminders_task.delay(str(request.user.id))
        return Response(
            {
                "task_id": str(async_result.id),
                "queued_count": queued_count,
                "status": "QUEUED",
            },
            status=status.HTTP_202_ACCEPTED,
        )
