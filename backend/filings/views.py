import re
from pathlib import Path

from celery.result import AsyncResult
from django.core.cache import cache
from django.db import connection
from django.db.models import Q
from django.http import FileResponse
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from common.exceptions import CaseNotFoundError, DomainValidationError, UnauthorizedCaseAccessError
from filings.cache import get_or_compute_dashboard_metrics
from filings.models import FilingCase
from filings.serializers import (
    CommentCreateSerializer,
    CreateFilingCaseSerializer,
    DocumentUploadSerializer,
    FilingCaseDetailSerializer,
    FilingCaseListSerializer,
    FilingCommentSerializer,
    FilingDocumentSerializer,
    FilingLineItemSerializer,
    LineItemCreateSerializer,
    LineItemPatchSerializer,
    StatusTransitionSerializer,
    UpdateFilingMetadataSerializer,
)
from filings.services import (
    add_filing_comment,
    add_line_item,
    bulk_verify_line_items,
    create_filing_case,
    delete_filing_document,
    delete_line_item,
    get_authorized_case,
    get_authorized_document,
    get_scoped_filings_queryset,
    list_filing_comments,
    list_filing_documents,
    transition_filing_status,
    update_filing_metadata,
    update_line_item,
    upload_filing_document,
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
        cache.set(
            f"reminder:task:{async_result.id}",
            {"preparer_id": str(request.user.id)},
            timeout=86400,
        )
        return Response(
            {
                "task_id": str(async_result.id),
                "queued_count": queued_count,
                "status": "QUEUED",
            },
            status=status.HTTP_202_ACCEPTED,
        )


class ReminderTaskStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, task_id: str) -> Response:
        if request.user.role != User.Role.PREPARER:
            raise UnauthorizedCaseAccessError("Only preparers can inspect reminder task status.")

        meta = cache.get(f"reminder:task:{task_id}")
        if meta is not None and meta.get("preparer_id") != str(request.user.id):
            raise UnauthorizedCaseAccessError("You do not have access to this reminder task.")

        async_result = AsyncResult(task_id)
        raw_result = async_result.result if async_result.ready() and not async_result.failed() else None
        if meta is None:
            owner_from_result = raw_result.get("preparer_id") if isinstance(raw_result, dict) else None
            if owner_from_result != str(request.user.id):
                raise UnauthorizedCaseAccessError("You do not have access to this reminder task.")

        safe_result = None
        if isinstance(raw_result, dict):
            safe_result = {"dispatched_count": int(raw_result.get("dispatched_count", 0))}

        return Response(
            {
                "task_id": str(task_id),
                "state": str(async_result.state),
                "result": safe_result,
            },
            status=status.HTTP_200_OK,
        )


class BulkVerifyLineItemsView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request: Request, case_id: str) -> Response:
        case, updated_count, items = bulk_verify_line_items(case_id=case_id, user=request.user)
        return Response(
            {
                "items": FilingLineItemSerializer(items, many=True).data,
                "updated_count": updated_count,
                "estimated_tax": str(case.estimated_tax),
            },
            status=status.HTTP_200_OK,
        )


class FilingDocumentListCreateView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def get(self, request: Request, case_id: str) -> Response:
        documents = list_filing_documents(case_id=case_id, user=request.user)
        return Response(FilingDocumentSerializer(documents, many=True).data, status=status.HTTP_200_OK)

    def post(self, request: Request, case_id: str) -> Response:
        serializer = DocumentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        doc = upload_filing_document(
            case_id=case_id,
            user=request.user,
            uploaded_file=serializer.validated_data["file"],
            line_item_id=serializer.validated_data.get("line_item_id"),
        )
        return Response(FilingDocumentSerializer(doc).data, status=status.HTTP_201_CREATED)


class FilingDocumentDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request: Request, case_id: str, doc_id: str) -> Response:
        delete_filing_document(case_id=case_id, doc_id=doc_id, user=request.user)
        return Response({"deleted_id": str(doc_id)}, status=status.HTTP_200_OK)


class FilingDocumentDownloadView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, case_id: str, doc_id: str) -> FileResponse:
        _, doc = get_authorized_document(case_id=case_id, doc_id=doc_id, user=request.user)
        if not doc.file or not doc.file.storage.exists(doc.file.name):
            raise CaseNotFoundError("Document file content is missing from storage.")

        safe_filename = re.sub(r'["\\\r\n;]', "_", Path(doc.original_name).name)[:180] or "document"
        response = FileResponse(doc.file.open("rb"), content_type=doc.content_type)
        response["Content-Disposition"] = f'attachment; filename="{safe_filename}"'
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "no-store"
        return response


class FilingCommentListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request: Request, case_id: str) -> Response:
        comments = list_filing_comments(case_id=case_id, user=request.user)
        return Response(FilingCommentSerializer(comments, many=True).data, status=status.HTTP_200_OK)

    def post(self, request: Request, case_id: str) -> Response:
        serializer = CommentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        comment = add_filing_comment(
            case_id=case_id,
            user=request.user,
            body=serializer.validated_data["body"],
        )
        return Response(FilingCommentSerializer(comment).data, status=status.HTTP_201_CREATED)


class HealthCheckView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request: Request) -> Response:
        db_ok = True
        cache_ok = True

        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            db_ok = False

        try:
            cache.set("healthcheck:ping", "ok", timeout=10)
            if cache.get("healthcheck:ping") != "ok":
                cache_ok = False
        except Exception:
            cache_ok = False

        healthy = db_ok and cache_ok
        return Response(
            {
                "status": "ok" if healthy else "degraded",
                "database": "ok" if db_ok else "error",
                "cache": "ok" if cache_ok else "error",
            },
            status=status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE,
        )
