from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from filings.models import AuditActivityLog, FilingCase, FilingLineItem
from filings.state_machine import compute_estimated_tax_from_items

User = get_user_model()


def _compute_estimated_tax(items: list[tuple[str, str, Decimal, bool]]) -> Decimal:
    return compute_estimated_tax_from_items((cat, amt) for cat, _, amt, _ in items)


class Command(BaseCommand):
    help = "Idempotently seed sample PREPARER/CLIENT accounts, filings, line items, and audit history."

    @transaction.atomic
    def handle(self, *args, **options) -> None:
        users_spec = [
            ("preparer@taxready.demo", "Elena Vance, CPA", "PREPARER"),
            ("marcus.prep@taxready.demo", "Marcus Sterling, EA", "PREPARER"),
            ("client@taxready.demo", "Jordan Rivera", "CLIENT"),
            ("maya.client@taxready.demo", "Maya Lin", "CLIENT"),
            ("devon.client@taxready.demo", "Devon Brooks", "CLIENT"),
        ]
        users: dict[str, User] = {}
        for email, name, role in users_spec:
            user, created = User.objects.get_or_create(
                email=email,
                defaults={"name": name, "role": role},
            )
            if created:
                user.set_password("TaxReady123!")
                user.save(update_fields=["password"])
            users[email] = user

        cases_spec = [
            {
                "preparer": users["preparer@taxready.demo"],
                "client": users["client@taxready.demo"],
                "tax_year": 2025,
                "title": "2025 Individual Form 1040 & Schedule C",
                "status": FilingCase.Status.CHANGES_REQUESTED,
                "reviewer_notes": "Please break out home office utilities separately from general software expenses.",
                "items": [
                    (FilingLineItem.Category.INCOME, "W-2 Primary Employment", Decimal("112000.00"), True),
                    (FilingLineItem.Category.INCOME, "1099-NEC Consulting Retainer", Decimal("24500.00"), True),
                    (FilingLineItem.Category.DEDUCTION, "Traditional IRA Contribution", Decimal("7000.00"), True),
                    (FilingLineItem.Category.EXPENSE, "Home Office & Workstation Supplies", Decimal("3800.00"), False),
                    (FilingLineItem.Category.CREDIT, "Clean Energy Home Credit", Decimal("1200.00"), True),
                ],
                "logs": [
                    ("CASE_CREATED", "", FilingCase.Status.DRAFT, "preparer@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.DRAFT, FilingCase.Status.SUBMITTED, "client@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.SUBMITTED, FilingCase.Status.IN_REVIEW, "preparer@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.IN_REVIEW, FilingCase.Status.CHANGES_REQUESTED, "preparer@taxready.demo"),
                ],
            },
            {
                "preparer": users["preparer@taxready.demo"],
                "client": users["client@taxready.demo"],
                "tax_year": 2025,
                "title": "2025 Quarterly Estimated Tax Amendment",
                "status": FilingCase.Status.DRAFT,
                "reviewer_notes": "",
                "items": [
                    (FilingLineItem.Category.INCOME, "1099-DIV Investment Dividends", Decimal("18500.00"), False),
                    (FilingLineItem.Category.DEDUCTION, "HSA Contribution", Decimal("4150.00"), False),
                ],
                "logs": [
                    ("CASE_CREATED", "", FilingCase.Status.DRAFT, "preparer@taxready.demo"),
                ],
            },
            {
                "preparer": users["preparer@taxready.demo"],
                "client": users["maya.client@taxready.demo"],
                "tax_year": 2025,
                "title": "2025 Freelance Design Practice Return",
                "status": FilingCase.Status.SUBMITTED,
                "reviewer_notes": "",
                "items": [
                    (FilingLineItem.Category.INCOME, "Client Design Contracts", Decimal("96000.00"), False),
                    (FilingLineItem.Category.EXPENSE, "Adobe & Cloud Infrastructure", Decimal("2400.00"), False),
                    (FilingLineItem.Category.DEDUCTION, "SEP-IRA Retirement Plan", Decimal("14000.00"), False),
                ],
                "logs": [
                    ("CASE_CREATED", "", FilingCase.Status.DRAFT, "preparer@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.DRAFT, FilingCase.Status.SUBMITTED, "maya.client@taxready.demo"),
                ],
            },
            {
                "preparer": users["preparer@taxready.demo"],
                "client": users["devon.client@taxready.demo"],
                "tax_year": 2025,
                "title": "2025 S-Corp K-1 & Personal Return",
                "status": FilingCase.Status.IN_REVIEW,
                "reviewer_notes": "Verifying K-1 pass-through schedule against state apportionment.",
                "items": [
                    (FilingLineItem.Category.INCOME, "Schedule K-1 Ordinary Income", Decimal("148000.00"), True),
                    (FilingLineItem.Category.DEDUCTION, "QBI Section 199A Deduction", Decimal("29600.00"), True),
                    (FilingLineItem.Category.EXPENSE, "Accounting & Legal Advisory", Decimal("4500.00"), False),
                ],
                "logs": [
                    ("CASE_CREATED", "", FilingCase.Status.DRAFT, "preparer@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.DRAFT, FilingCase.Status.SUBMITTED, "devon.client@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.SUBMITTED, FilingCase.Status.IN_REVIEW, "preparer@taxready.demo"),
                ],
            },
            {
                "preparer": users["preparer@taxready.demo"],
                "client": users["maya.client@taxready.demo"],
                "tax_year": 2024,
                "title": "2024 Federal & State Compliance Filing",
                "status": FilingCase.Status.FILED,
                "reviewer_notes": "E-filed and accepted by IRS.",
                "items": [
                    (FilingLineItem.Category.INCOME, "Annual Studio Revenue", Decimal("89000.00"), True),
                    (FilingLineItem.Category.DEDUCTION, "Standard Deduction", Decimal("14600.00"), True),
                    (FilingLineItem.Category.CREDIT, "Child & Dependent Care Credit", Decimal("600.00"), True),
                ],
                "logs": [
                    ("CASE_CREATED", "", FilingCase.Status.DRAFT, "preparer@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.DRAFT, FilingCase.Status.SUBMITTED, "maya.client@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.SUBMITTED, FilingCase.Status.IN_REVIEW, "preparer@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.IN_REVIEW, FilingCase.Status.FILED, "preparer@taxready.demo"),
                ],
            },
            {
                "preparer": users["marcus.prep@taxready.demo"],
                "client": users["devon.client@taxready.demo"],
                "tax_year": 2024,
                "title": "2024 Prior Year Carryforward Review",
                "status": FilingCase.Status.FILED,
                "reviewer_notes": "Completed.",
                "items": [
                    (FilingLineItem.Category.INCOME, "W-2 Executive Compensation", Decimal("135000.00"), True),
                    (FilingLineItem.Category.DEDUCTION, "Charitable Contributions", Decimal("8000.00"), True),
                ],
                "logs": [
                    ("CASE_CREATED", "", FilingCase.Status.DRAFT, "marcus.prep@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.DRAFT, FilingCase.Status.IN_REVIEW, "marcus.prep@taxready.demo"),
                    ("STATUS_CHANGED", FilingCase.Status.IN_REVIEW, FilingCase.Status.FILED, "marcus.prep@taxready.demo"),
                ],
            },
        ]

        for spec in cases_spec:
            estimated_tax = _compute_estimated_tax(spec["items"])
            case, created = FilingCase.objects.get_or_create(
                preparer=spec["preparer"],
                client=spec["client"],
                tax_year=spec["tax_year"],
                title=spec["title"],
                defaults={
                    "status": spec["status"],
                    "reviewer_notes": spec["reviewer_notes"],
                    "estimated_tax": estimated_tax,
                },
            )
            if created:
                for category, description, amount, is_verified in spec["items"]:
                    FilingLineItem.objects.create(
                        filing_case=case,
                        category=category,
                        description=description,
                        amount=amount,
                        is_verified=is_verified,
                    )
                for action, prev_s, new_s, actor_email in spec["logs"]:
                    AuditActivityLog.objects.create(
                        filing_case=case,
                        actor=users[actor_email],
                        action=action,
                        previous_status=prev_s,
                        new_status=new_s,
                    )

        self.stdout.write(self.style.SUCCESS("Seeded TaxReady sample accounts, cases, line items, and audit logs."))
