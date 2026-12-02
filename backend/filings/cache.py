from decimal import Decimal
from typing import Any

from django.core.cache import cache
from django.db.models import Count, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from filings.models import FilingCase, FilingLineItem

METRICS_CACHE_TTL_SECONDS = 300


def get_metrics_cache_key(role: str, user_id: str) -> str:
    return f"dashboard:metrics:{role}:{user_id}"


def invalidate_user_metrics_by_ids(*, preparer_id: str, client_id: str) -> None:
    """Clear both preparer and client dashboard metrics caches."""
    cache.delete_many(
        [
            get_metrics_cache_key("PREPARER", str(preparer_id)),
            get_metrics_cache_key("CLIENT", str(client_id)),
        ]
    )


def get_or_compute_dashboard_metrics(user: Any) -> dict[str, Any]:
    """Return Redis-cached dashboard metrics or recompute from PostgreSQL."""
    key = get_metrics_cache_key(user.role, str(user.id))
    cached = cache.get(key)
    if cached is not None:
        return cached

    if user.role == "PREPARER":
        cases_qs = FilingCase.objects.filter(preparer=user)
        items_qs = FilingLineItem.objects.filter(filing_case__preparer=user)
    else:
        cases_qs = FilingCase.objects.filter(client=user)
        items_qs = FilingLineItem.objects.filter(filing_case__client=user)

    counts_by_status = {status_val: 0 for status_val, _ in FilingCase.Status.choices}
    for row in cases_qs.values("status").annotate(total=Count("id")):
        counts_by_status[row["status"]] = row["total"]

    verified_deductions = items_qs.filter(
        category=FilingLineItem.Category.DEDUCTION,
        is_verified=True,
    ).aggregate(total=Coalesce(Sum("amount"), Decimal("0.00")))["total"]

    total_cases = sum(counts_by_status.values())
    pending_review_count = (
        counts_by_status[FilingCase.Status.SUBMITTED]
        + counts_by_status[FilingCase.Status.IN_REVIEW]
    )

    payload: dict[str, Any] = {
        "total_cases": total_cases,
        "counts_by_status": counts_by_status,
        "pending_review_count": pending_review_count,
        "changes_requested_count": counts_by_status[FilingCase.Status.CHANGES_REQUESTED],
        "filed_count": counts_by_status[FilingCase.Status.FILED],
        "total_verified_deductions": str(Decimal(verified_deductions).quantize(Decimal("0.01"))),
        "cached_at": timezone.now().isoformat(),
    }
    cache.set(key, payload, timeout=METRICS_CACHE_TTL_SECONDS)
    return payload
