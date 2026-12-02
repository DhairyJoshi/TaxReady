import re
import uuid
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class FilingCase(models.Model):
    """Client tax filing case managed by an assigned preparer."""

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        SUBMITTED = "SUBMITTED", "Submitted"
        IN_REVIEW = "IN_REVIEW", "In Review"
        CHANGES_REQUESTED = "CHANGES_REQUESTED", "Changes Requested"
        FILED = "FILED", "Filed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    preparer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="prepared_cases",
    )
    client = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="client_cases",
    )
    tax_year = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(2000), MaxValueValidator(2035)],
        db_index=True,
    )
    title = models.CharField(max_length=255)
    status = models.CharField(
        max_length=30,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )
    estimated_tax = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    reviewer_notes = models.TextField(blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "filing_cases"
        ordering = ["-updated_at", "-created_at"]

    def __str__(self) -> str:
        return f"{self.title} ({self.tax_year}) [{self.status}]"


class FilingLineItem(models.Model):
    """Individual income, deduction, expense, or credit figure on a filing case."""

    class Category(models.TextChoices):
        INCOME = "INCOME", "Income"
        DEDUCTION = "DEDUCTION", "Deduction"
        EXPENSE = "EXPENSE", "Expense"
        CREDIT = "CREDIT", "Credit"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    filing_case = models.ForeignKey(
        FilingCase,
        on_delete=models.CASCADE,
        related_name="line_items",
    )
    category = models.CharField(max_length=20, choices=Category.choices)
    description = models.CharField(max_length=255)
    amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    is_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "filing_line_items"
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"{self.category}: {self.description} (${self.amount})"


class AuditActivityLog(models.Model):
    """Immutable audit timeline record for filing actions and status changes."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    filing_case = models.ForeignKey(
        FilingCase,
        on_delete=models.CASCADE,
        related_name="audit_logs",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="audit_actions",
    )
    action = models.CharField(max_length=64)
    previous_status = models.CharField(max_length=30, blank=True, default="")
    new_status = models.CharField(max_length=30)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "audit_activity_logs"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.action} ({self.previous_status} -> {self.new_status})"


def filing_document_upload_path(instance: "FilingDocument", filename: str) -> str:
    """Build a collision-free, sanitized storage path scoped by filing case UUID."""
    safe_base = Path(filename).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", safe_base)[:120] or "document"
    return f"filings/{instance.filing_case_id}/{uuid.uuid4()}_{cleaned}"


class FilingDocument(models.Model):
    """Supporting tax evidence file (PDF, image, or CSV) attached to a filing case."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    filing_case = models.ForeignKey(
        FilingCase,
        on_delete=models.CASCADE,
        related_name="documents",
    )
    line_item = models.ForeignKey(
        FilingLineItem,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="documents",
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="uploaded_documents",
    )
    file = models.FileField(upload_to=filing_document_upload_path)
    original_name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=120)
    file_size = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "filing_documents"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.original_name} ({self.file_size} bytes)"


class FilingComment(models.Model):
    """Two-way case discussion message between assigned client and preparer."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    filing_case = models.ForeignKey(
        FilingCase,
        on_delete=models.CASCADE,
        related_name="comments",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="filing_comments",
    )
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "filing_comments"
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"Comment by {self.author_id} on {self.filing_case_id}"
