from decimal import Decimal

from rest_framework import serializers

from accounts.serializers import UserSummarySerializer
from filings.models import AuditActivityLog, FilingCase, FilingLineItem


class FilingLineItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = FilingLineItem
        fields = [
            "id",
            "filing_case_id",
            "category",
            "description",
            "amount",
            "is_verified",
            "created_at",
        ]
        read_only_fields = fields


class AuditActivityLogSerializer(serializers.ModelSerializer):
    actor = UserSummarySerializer(read_only=True)

    class Meta:
        model = AuditActivityLog
        fields = [
            "id",
            "filing_case_id",
            "actor",
            "action",
            "previous_status",
            "new_status",
            "created_at",
        ]
        read_only_fields = fields


class FilingCaseListSerializer(serializers.ModelSerializer):
    client = UserSummarySerializer(read_only=True)
    preparer = UserSummarySerializer(read_only=True)
    line_items_count = serializers.IntegerField(read_only=True, default=0)
    verified_items_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = FilingCase
        fields = [
            "id",
            "preparer",
            "client",
            "tax_year",
            "title",
            "status",
            "estimated_tax",
            "reviewer_notes",
            "line_items_count",
            "verified_items_count",
            "updated_at",
            "created_at",
        ]


class FilingCaseDetailSerializer(serializers.ModelSerializer):
    client = UserSummarySerializer(read_only=True)
    preparer = UserSummarySerializer(read_only=True)
    line_items = FilingLineItemSerializer(many=True, read_only=True)
    audit_logs = AuditActivityLogSerializer(many=True, read_only=True)

    class Meta:
        model = FilingCase
        fields = [
            "id",
            "preparer",
            "client",
            "tax_year",
            "title",
            "status",
            "estimated_tax",
            "reviewer_notes",
            "line_items",
            "audit_logs",
            "updated_at",
            "created_at",
        ]


class CreateFilingCaseSerializer(serializers.Serializer):
    client_id = serializers.UUIDField()
    tax_year = serializers.IntegerField(min_value=2000, max_value=2035)
    title = serializers.CharField(max_length=255, allow_blank=False)
    reviewer_notes = serializers.CharField(required=False, allow_blank=True, default="")


class UpdateFilingMetadataSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255, allow_blank=False, required=False)
    tax_year = serializers.IntegerField(min_value=2000, max_value=2035, required=False)
    reviewer_notes = serializers.CharField(allow_blank=True, required=False)


class LineItemCreateSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=FilingLineItem.Category.choices)
    description = serializers.CharField(max_length=255, allow_blank=False)
    amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
    )


class LineItemPatchSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=FilingLineItem.Category.choices, required=False)
    description = serializers.CharField(max_length=255, allow_blank=False, required=False)
    amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.01"),
        required=False,
    )
    is_verified = serializers.BooleanField(required=False)


class StatusTransitionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=FilingCase.Status.choices)
    reviewer_notes = serializers.CharField(required=False, allow_blank=True)
