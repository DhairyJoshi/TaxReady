import json
import logging

from celery import shared_task
from django.utils import timezone

from filings.models import AuditActivityLog, FilingCase
from filings.realtime import broadcast_case_update

logger = logging.getLogger(__name__)

REMINDABLE_STATUSES = [
    FilingCase.Status.DRAFT,
    FilingCase.Status.CHANGES_REQUESTED,
]


@shared_task(name="filings.send_batch_reminders")
def send_batch_reminders_task(preparer_id: str) -> dict[str, int]:
    """Dispatch mock reminder notifications for a preparer's DRAFT/CHANGES_REQUESTED cases."""
    cases = list(
        FilingCase.objects.filter(
            preparer_id=preparer_id,
            status__in=REMINDABLE_STATUSES,
        ).select_related("client", "preparer")
    )

    audit_entries: list[AuditActivityLog] = []
    for case in cases:
        logger.info(
            json.dumps(
                {
                    "event": "MOCK_REMINDER_DISPATCHED",
                    "case_id": str(case.id),
                    "title": case.title,
                    "tax_year": case.tax_year,
                    "status": case.status,
                    "client_email": case.client.email,
                    "client_name": case.client.name,
                    "preparer_email": case.preparer.email,
                    "dispatched_at": timezone.now().isoformat(),
                }
            )
        )
        audit_entries.append(
            AuditActivityLog(
                filing_case=case,
                actor_id=preparer_id,
                action="REMINDER_SENT",
                previous_status=case.status,
                new_status=case.status,
            )
        )

    if audit_entries:
        AuditActivityLog.objects.bulk_create(audit_entries)

    for case in cases:
        try:
            broadcast_case_update(
                case_id=str(case.id),
                preparer_id=str(case.preparer_id),
                client_id=str(case.client_id),
                title=case.title,
                event="REMINDER_SENT",
                previous_status=case.status,
                new_status=case.status,
                reviewer_notes=case.reviewer_notes,
                actor_id=str(case.preparer_id),
                actor_name=case.preparer.name,
            )
        except Exception:
            logger.exception("Failed to broadcast REMINDER_SENT for case %s", case.id)

    logger.info(
        json.dumps(
            {
                "event": "BATCH_REMINDER_COMPLETED",
                "preparer_id": str(preparer_id),
                "dispatched_count": len(cases),
            }
        )
    )
    return {"dispatched_count": len(cases), "preparer_id": str(preparer_id)}
