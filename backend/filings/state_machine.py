from decimal import Decimal
from typing import Iterable

from common.exceptions import InvalidStatusTransitionError
from filings.models import FilingCase, FilingLineItem

TAX_RATE = Decimal("0.22")

CLIENT_EDITABLE_STATUSES = {
    FilingCase.Status.DRAFT,
    FilingCase.Status.CHANGES_REQUESTED,
}

ALLOWED_TRANSITIONS: dict[tuple[str, str], set[str]] = {
    ("CLIENT", FilingCase.Status.DRAFT): {FilingCase.Status.SUBMITTED},
    ("CLIENT", FilingCase.Status.CHANGES_REQUESTED): {FilingCase.Status.SUBMITTED},
    ("PREPARER", FilingCase.Status.DRAFT): {FilingCase.Status.IN_REVIEW},
    ("PREPARER", FilingCase.Status.SUBMITTED): {FilingCase.Status.IN_REVIEW},
    ("PREPARER", FilingCase.Status.IN_REVIEW): {
        FilingCase.Status.CHANGES_REQUESTED,
        FilingCase.Status.FILED,
    },
    ("PREPARER", FilingCase.Status.CHANGES_REQUESTED): {FilingCase.Status.IN_REVIEW},
}


def validate_status_transition(role: str, current_status: str, target_status: str) -> None:
    """Ensure (role, current_status -> target_status) is permitted by the workflow."""
    allowed = ALLOWED_TRANSITIONS.get((role, current_status), set())
    if target_status not in allowed:
        raise InvalidStatusTransitionError(
            f"Role '{role}' cannot transition case from '{current_status}' to '{target_status}'.",
            details={
                "role": role,
                "previous_status": current_status,
                "target_status": target_status,
                "allowed_statuses": sorted(allowed),
            },
        )


def compute_estimated_tax_from_items(items: Iterable[tuple[str, Decimal]]) -> Decimal:
    """Compute estimated tax from (category, amount) pairs using 22% effective bracket."""
    income = Decimal("0.00")
    deduction = Decimal("0.00")
    expense = Decimal("0.00")
    credit = Decimal("0.00")
    for category, amount in items:
        if category == FilingLineItem.Category.INCOME:
            income += amount
        elif category == FilingLineItem.Category.DEDUCTION:
            deduction += amount
        elif category == FilingLineItem.Category.EXPENSE:
            expense += amount
        elif category == FilingLineItem.Category.CREDIT:
            credit += amount

    net_taxable = max(Decimal("0.00"), income - deduction - expense)
    return max(Decimal("0.00"), (net_taxable * TAX_RATE - credit).quantize(Decimal("0.01")))


def recalculate_case_estimated_tax(case: FilingCase) -> Decimal:
    """Recompute and persist estimated_tax on FilingCase from current line items."""
    rows = case.line_items.values_list("category", "amount")
    estimated = compute_estimated_tax_from_items(rows)
    case.estimated_tax = estimated
    case.save(update_fields=["estimated_tax", "updated_at"])
    return estimated
