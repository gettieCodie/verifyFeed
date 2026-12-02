"""Celery application. Run with:

celery -A verifyfeed_api.celery_app worker --loglevel=info
celery -A verifyfeed_api.celery_app beat --loglevel=info   # retention + recovery
"""

from __future__ import annotations

from celery import Celery

from .config import get_settings

_settings = get_settings()

celery = Celery("verifyfeed", broker=_settings.celery_broker_url, backend=_settings.celery_result_backend)
celery.conf.update(
    task_acks_late=True,  # redeliver if a worker dies mid-task; claim() makes that safe
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_serializer="json",
    accept_content=["json"],
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "recover-stalled-scans": {"task": "verifyfeed.recover_stalled", "schedule": 120.0},
        "purge-expired-scans": {"task": "verifyfeed.purge_expired", "schedule": 3600.0},
    },
)


@celery.task(name="verifyfeed.process_scan", bind=True, max_retries=None)
def process_scan_task(self, scan_id: str) -> str:
    from .worker import process_scan

    outcome = process_scan(scan_id)
    if outcome.status == "retry":
        raise self.retry(countdown=outcome.retry_in)
    return outcome.status


@celery.task(name="verifyfeed.recover_stalled")
def recover_stalled() -> int:
    from .db import session_factory
    from .worker import recoverable_scan_ids

    with session_factory()() as db:
        ids = recoverable_scan_ids(db)
    for scan_id in ids:
        process_scan_task.delay(str(scan_id))
    return len(ids)


@celery.task(name="verifyfeed.purge_expired")
def purge_expired() -> int:
    from .db import session_factory
    from .retention import purge_expired_scans

    with session_factory()() as db:
        return purge_expired_scans(db).deleted_scans


app = celery
