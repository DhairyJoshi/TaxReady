import logging
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Q, QuerySet

from common.exceptions import (
    CaseNotFoundError,
    DomainValidationError,
    InvalidStatusTransitionError,
    UnauthorizedCaseAccessError,
)
from filings.models import (
    AuditActivityLog,
    FilingCase,
    FilingComment,
    FilingDocument,
    FilingLineItem,
)
from filings.state_machine import (
    CLIENT_EDITABLE_STATUSES,
    recalculate_case_estimated_tax,
    validate_status_transition,
)

User = get_user_model()
logger = logging.getLogger(__name__)


def _parse_uuid(raw_id: str, label: str = "Filing case") -> uuid.UUID:
    try:
        return uuid.UUID(str(raw_id))
    except (ValueError, TypeError) as exc:
        raise CaseNotFoundError(f"{label} not found.") from exc


def _publish_commit_effects(
    *,
    case_id: uuid.UUID,
    preparer_id: uuid.UUID,
    client_id: uuid.UUID,
    title: str,
    event: str,
    previous_status: str,
    new_status: str,
    reviewer_notes: str,
    actor_id: uuid.UUID,
    actor_name: str,
) -> None:
    """Hook invoked strictly after DB commit to invalidate caches and broadcast WS events."""
    # Populated cleanly in Tasks 4 & 5 via helper imports without circular dependency
    try:
        from filings.cache import invalidate_user_metrics_by_ids

        invalidate_user_metrics_by_ids(preparer_id=str(preparer_id), client_id=str(client_id))
    except ImportError:
        pass

    try:
        from filings.realtime import broadcast_case_update

        broadcast_case_update(
            case_id=str(case_id),
            preparer_id=str(preparer_id),
            client_id=str(client_id),
            title=title,
            event=event,
            previous_status=previous_status,
            new_status=new_status,
            reviewer_notes=reviewer_notes,
            actor_id=str(actor_id),
            actor_name=actor_name,
        )
    except ImportError:
        pass


def _schedule_commit_effects(case: FilingCase, event: str, actor: Any, prev_status: str, new_status: str) -> None:
    payload = {
        "case_id": case.id,
        "preparer_id": case.preparer_id,
        "client_id": case.client_id,
        "title": case.title,
        "event": event,
        "previous_status": prev_status,
        "new_status": new_status,
        "reviewer_notes": case.reviewer_notes,
        "actor_id": actor.id,
        "actor_name": actor.name,
    }
    transaction.on_commit(lambda: _publish_commit_effects(**payload))


def get_scoped_filings_queryset(user: Any) -> QuerySet[FilingCase]:
    """Return strictly role-isolated FilingCase queryset with item annotations."""
    base = FilingCase.objects.select_related("client", "preparer").annotate(
        line_items_count=Count("line_items", distinct=True),
        verified_items_count=Count(
            "line_items",
            filter=Q(line_items__is_verified=True),
            distinct=True,
        ),
    )
    if user.role == User.Role.PREPARER:
        return base.filter(preparer=user).order_by("-updated_at", "-created_at")
    return base.filter(client=user).order_by("-updated_at", "-created_at")


def get_authorized_case(case_id: str, user: Any, *, for_update: bool = False) -> FilingCase:
    """Fetch FilingCase by ID (404 if missing/invalid) and enforce role ownership (403 on mismatch)."""
    parsed_id = _parse_uuid(case_id, "Filing case")
    qs = FilingCase.objects
    if for_update:
        qs = qs.select_for_update()
    else:
        qs = qs.select_related("client", "preparer").prefetch_related(
            "line_items",
            "audit_logs__actor",
            "documents__uploaded_by",
            "comments__author",
        )

    case = qs.filter(id=parsed_id).first()
    if case is None:
        raise CaseNotFoundError("Filing case not found.")

    if user.role == User.Role.PREPARER and case.preparer_id != user.id:
        raise UnauthorizedCaseAccessError("You are not assigned as preparer on this filing case.")
    if user.role == User.Role.CLIENT and case.client_id != user.id:
        raise UnauthorizedCaseAccessError("You do not have access to this filing case.")
    return case


def _assert_case_editable_for_items(case: FilingCase, user: Any) -> None:
    if case.status == FilingCase.Status.FILED:
        raise InvalidStatusTransitionError("Filed cases are locked and line items cannot be modified.")
    if user.role == User.Role.CLIENT and case.status not in CLIENT_EDITABLE_STATUSES:
        raise InvalidStatusTransitionError(
            "Clients may modify line items only in DRAFT or CHANGES_REQUESTED status."
        )


@transaction.atomic
def create_filing_case(
    *,
    preparer: Any,
    client_id: str,
    tax_year: int,
    title: str,
    reviewer_notes: str = "",
) -> FilingCase:
    if preparer.role != User.Role.PREPARER:
        raise UnauthorizedCaseAccessError("Only preparers can create new filing cases.")

    try:
        parsed_client_id = uuid.UUID(str(client_id))
    except (ValueError, TypeError) as exc:
        raise DomainValidationError("Invalid client_id.", details={"client_id": ["Must be a valid UUID."]}) from exc

    client = User.objects.filter(id=parsed_client_id, role=User.Role.CLIENT, is_active=True).first()
    if client is None:
        raise DomainValidationError(
            "Selected client was not found.",
            details={"client_id": ["Must refer to an active CLIENT account."]},
        )

    case = FilingCase.objects.create(
        preparer=preparer,
        client=client,
        tax_year=tax_year,
        title=title.strip(),
        status=FilingCase.Status.DRAFT,
        reviewer_notes=reviewer_notes.strip(),
    )
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=preparer,
        action="CASE_CREATED",
        previous_status="",
        new_status=case.status,
    )
    _schedule_commit_effects(case, "CASE_CREATED", preparer, "", case.status)
    return case


@transaction.atomic
def update_filing_metadata(
    *,
    case_id: str,
    user: Any,
    title: str | None = None,
    tax_year: int | None = None,
    reviewer_notes: str | None = None,
) -> FilingCase:
    case = get_authorized_case(case_id, user, for_update=True)
    if case.status == FilingCase.Status.FILED:
        raise InvalidStatusTransitionError("Filed cases cannot be modified.")

    if user.role == User.Role.CLIENT:
        if reviewer_notes is not None:
            raise UnauthorizedCaseAccessError("Only preparers can update reviewer notes.")
        if case.status not in CLIENT_EDITABLE_STATUSES:
            raise InvalidStatusTransitionError("Clients can only edit details in DRAFT or CHANGES_REQUESTED.")

    updated_fields: list[str] = ["updated_at"]
    if title is not None:
        case.title = title.strip()
        updated_fields.append("title")
    if tax_year is not None:
        case.tax_year = tax_year
        updated_fields.append("tax_year")
    if reviewer_notes is not None and user.role == User.Role.PREPARER:
        case.reviewer_notes = reviewer_notes.strip()
        updated_fields.append("reviewer_notes")

    case.save(update_fields=updated_fields)
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="CASE_UPDATED",
        previous_status=case.status,
        new_status=case.status,
    )
    _schedule_commit_effects(case, "CASE_UPDATED", user, case.status, case.status)
    return case


@transaction.atomic
def add_line_item(
    *,
    case_id: str,
    user: Any,
    category: str,
    description: str,
    amount: Decimal,
) -> tuple[FilingCase, FilingLineItem]:
    case = get_authorized_case(case_id, user, for_update=True)
    _assert_case_editable_for_items(case, user)

    item = FilingLineItem.objects.create(
        filing_case=case,
        category=category,
        description=description.strip(),
        amount=amount,
        is_verified=False,
    )
    recalculate_case_estimated_tax(case)
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="LINE_ITEM_ADDED",
        previous_status=case.status,
        new_status=case.status,
    )
    _schedule_commit_effects(case, "LINE_ITEM_UPDATED", user, case.status, case.status)
    return case, item


@transaction.atomic
def update_line_item(
    *,
    case_id: str,
    item_id: str,
    user: Any,
    data: dict[str, Any],
) -> tuple[FilingCase, FilingLineItem]:
    case = get_authorized_case(case_id, user, for_update=True)
    if "is_verified" in data and user.role != User.Role.PREPARER:
        raise UnauthorizedCaseAccessError("Only preparers can verify or unverify line items.")

    _assert_case_editable_for_items(case, user)
    parsed_item_id = _parse_uuid(item_id, "Line item")
    item = FilingLineItem.objects.filter(id=parsed_item_id, filing_case=case).first()
    if item is None:
        raise CaseNotFoundError("Line item not found.")

    verification_changed = "is_verified" in data and data["is_verified"] != item.is_verified
    for field in ("category", "description", "amount", "is_verified"):
        if field in data:
            val = data[field].strip() if field == "description" else data[field]
            setattr(item, field, val)
    item.save()

    recalculate_case_estimated_tax(case)
    action = "LINE_ITEM_VERIFIED" if verification_changed else "LINE_ITEM_UPDATED"
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action=action,
        previous_status=case.status,
        new_status=case.status,
    )
    event_name = "LINE_ITEM_VERIFIED" if verification_changed else "LINE_ITEM_UPDATED"
    _schedule_commit_effects(case, event_name, user, case.status, case.status)
    return case, item


@transaction.atomic
def delete_line_item(*, case_id: str, item_id: str, user: Any) -> FilingCase:
    case = get_authorized_case(case_id, user, for_update=True)
    _assert_case_editable_for_items(case, user)

    parsed_item_id = _parse_uuid(item_id, "Line item")
    item = FilingLineItem.objects.filter(id=parsed_item_id, filing_case=case).first()
    if item is None:
        raise CaseNotFoundError("Line item not found.")

    item.delete()
    recalculate_case_estimated_tax(case)
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="LINE_ITEM_DELETED",
        previous_status=case.status,
        new_status=case.status,
    )
    _schedule_commit_effects(case, "LINE_ITEM_UPDATED", user, case.status, case.status)
    return case


@transaction.atomic
def transition_filing_status(
    *,
    case_id: str,
    user: Any,
    target_status: str,
    reviewer_notes: str | None = None,
) -> FilingCase:
    case = get_authorized_case(case_id, user, for_update=True)
    previous_status = case.status
    validate_status_transition(user.role, previous_status, target_status)

    if reviewer_notes is not None and user.role != User.Role.PREPARER:
        raise UnauthorizedCaseAccessError("Only preparers can update reviewer notes.")

    case.status = target_status
    update_fields = ["status", "updated_at"]
    if reviewer_notes is not None and user.role == User.Role.PREPARER:
        case.reviewer_notes = reviewer_notes.strip()
        update_fields.append("reviewer_notes")
    case.save(update_fields=update_fields)

    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="STATUS_CHANGED",
        previous_status=previous_status,
        new_status=target_status,
    )
    _schedule_commit_effects(case, "STATUS_CHANGED", user, previous_status, target_status)
    return case


ALLOWED_DOCUMENT_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".csv"}


def _validate_and_classify_document(uploaded_file: Any) -> tuple[str, str, int]:
    """Validate uploaded filename extension, size limit, and magic-byte header using stdlib only."""
    raw_name = Path(getattr(uploaded_file, "name", "") or "").name.strip()
    ext = Path(raw_name).suffix.lower()
    if not raw_name or ext not in ALLOWED_DOCUMENT_EXTENSIONS:
        raise DomainValidationError(
            "Unsupported file type. Allowed formats: PDF, PNG, JPG, and CSV.",
            details={"file": ["Only PDF, PNG, JPG, JPEG, or CSV files are allowed."]},
        )

    max_bytes = getattr(settings, "MAX_DOCUMENT_UPLOAD_BYTES", 10 * 1024 * 1024)
    size = int(getattr(uploaded_file, "size", 0) or 0)
    if size <= 0:
        raise DomainValidationError(
            "Uploaded document is empty.",
            details={"file": ["File must not be empty."]},
        )
    if size > max_bytes:
        raise DomainValidationError(
            "Uploaded document exceeds the 10 MB size limit.",
            details={"file": ["Maximum allowed document size is 10 MB."]},
        )

    uploaded_file.seek(0)
    head = uploaded_file.read(4096)
    uploaded_file.seek(0)

    if ext == ".pdf":
        if not head.startswith(b"%PDF-"):
            raise DomainValidationError(
                "Invalid PDF document signature.",
                details={"file": ["File content does not match PDF signature."]},
            )
        content_type = "application/pdf"
    elif ext == ".png":
        if not head.startswith(b"\x89PNG\r\n\x1a\n"):
            raise DomainValidationError(
                "Invalid PNG image signature.",
                details={"file": ["File content does not match PNG signature."]},
            )
        content_type = "image/png"
    elif ext in {".jpg", ".jpeg"}:
        if not head.startswith(b"\xff\xd8\xff"):
            raise DomainValidationError(
                "Invalid JPEG image signature.",
                details={"file": ["File content does not match JPEG signature."]},
            )
        content_type = "image/jpeg"
    else:
        raw_csv = uploaded_file.read()
        uploaded_file.seek(0)
        lowered_start = raw_csv[:64].lstrip().lower()
        if (
            b"\x00" in raw_csv
            or lowered_start.startswith((b"<html", b"<!doctype", b"<script", b"mz", b"%pdf-", b"\x89png", b"\xff\xd8\xff"))
        ):
            raise DomainValidationError(
                "Invalid CSV file contents.",
                details={"file": ["CSV upload appears corrupt or binary."]},
            )
        try:
            raw_csv.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise DomainValidationError(
                "CSV files must be UTF-8 encoded.",
                details={"file": ["File is not valid UTF-8 text."]},
            ) from exc
        content_type = "text/csv"

    return raw_name[:255], content_type, size


def list_filing_documents(*, case_id: str, user: Any) -> list[FilingDocument]:
    case = get_authorized_case(case_id, user)
    return list(case.documents.all())


def get_authorized_document(*, case_id: str, doc_id: str, user: Any) -> tuple[FilingCase, FilingDocument]:
    case = get_authorized_case(case_id, user)
    parsed_doc_id = _parse_uuid(doc_id, "Document")
    doc = (
        FilingDocument.objects.select_related("uploaded_by", "filing_case")
        .filter(id=parsed_doc_id, filing_case=case)
        .first()
    )
    if doc is None:
        raise CaseNotFoundError("Document not found.")
    return case, doc


@transaction.atomic
def upload_filing_document(
    *,
    case_id: str,
    user: Any,
    uploaded_file: Any,
    line_item_id: str | None = None,
) -> FilingDocument:
    case = get_authorized_case(case_id, user, for_update=True)
    _assert_case_editable_for_items(case, user)

    line_item: FilingLineItem | None = None
    if line_item_id:
        parsed_item_id = _parse_uuid(str(line_item_id), "Line item")
        line_item = FilingLineItem.objects.filter(id=parsed_item_id, filing_case=case).first()
        if line_item is None:
            raise DomainValidationError(
                "Selected line item does not belong to this filing case.",
                details={"line_item_id": ["Line item not found on this filing case."]},
            )

    original_name, content_type, file_size = _validate_and_classify_document(uploaded_file)

    doc = FilingDocument.objects.create(
        filing_case=case,
        line_item=line_item,
        uploaded_by=user,
        file=uploaded_file,
        original_name=original_name,
        content_type=content_type,
        file_size=file_size,
    )
    case.save(update_fields=["updated_at"])
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="DOCUMENT_UPLOADED",
        previous_status=case.status,
        new_status=case.status,
    )
    _schedule_commit_effects(case, "DOCUMENT_UPDATED", user, case.status, case.status)
    return FilingDocument.objects.select_related("uploaded_by").get(id=doc.id)


@transaction.atomic
def delete_filing_document(*, case_id: str, doc_id: str, user: Any) -> FilingCase:
    case = get_authorized_case(case_id, user, for_update=True)
    _assert_case_editable_for_items(case, user)

    parsed_doc_id = _parse_uuid(doc_id, "Document")
    doc = FilingDocument.objects.filter(id=parsed_doc_id, filing_case=case).first()
    if doc is None:
        raise CaseNotFoundError("Document not found.")

    storage = doc.file.storage
    file_name = doc.file.name
    doc.delete()
    case.save(update_fields=["updated_at"])
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="DOCUMENT_DELETED",
        previous_status=case.status,
        new_status=case.status,
    )
    _schedule_commit_effects(case, "DOCUMENT_UPDATED", user, case.status, case.status)
    if file_name:
        transaction.on_commit(lambda s=storage, fn=file_name: s.delete(fn))
    return case


def list_filing_comments(*, case_id: str, user: Any) -> list[FilingComment]:
    case = get_authorized_case(case_id, user)
    return list(case.comments.all())


@transaction.atomic
def add_filing_comment(*, case_id: str, user: Any, body: str) -> FilingComment:
    case = get_authorized_case(case_id, user, for_update=True)
    if case.status == FilingCase.Status.FILED:
        raise InvalidStatusTransitionError("Filed cases are locked and comments cannot be added.")

    cleaned_body = (body or "").strip()
    if not cleaned_body:
        raise DomainValidationError(
            "Comment message cannot be blank.",
            details={"body": ["Please enter a comment message."]},
        )

    comment = FilingComment.objects.create(
        filing_case=case,
        author=user,
        body=cleaned_body,
    )
    case.save(update_fields=["updated_at"])
    AuditActivityLog.objects.create(
        filing_case=case,
        actor=user,
        action="COMMENT_ADDED",
        previous_status=case.status,
        new_status=case.status,
    )
    _schedule_commit_effects(case, "COMMENT_ADDED", user, case.status, case.status)
    return FilingComment.objects.select_related("author").get(id=comment.id)


@transaction.atomic
def bulk_verify_line_items(*, case_id: str, user: Any) -> tuple[FilingCase, int, list[FilingLineItem]]:
    if user.role != User.Role.PREPARER:
        raise UnauthorizedCaseAccessError("Only preparers can bulk-verify line items.")

    case = get_authorized_case(case_id, user, for_update=True)
    _assert_case_editable_for_items(case, user)

    updated_count = case.line_items.filter(is_verified=False).update(is_verified=True)
    if updated_count > 0:
        case.save(update_fields=["updated_at"])
        AuditActivityLog.objects.create(
            filing_case=case,
            actor=user,
            action="LINE_ITEMS_BULK_VERIFIED",
            previous_status=case.status,
            new_status=case.status,
        )
        _schedule_commit_effects(case, "LINE_ITEM_VERIFIED", user, case.status, case.status)

    items = list(case.line_items.all().order_by("created_at"))
    return case, updated_count, items
