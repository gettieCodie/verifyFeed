"""Job dispatch. Scans are persisted and committed BEFORE dispatch is called.

* celery: Redis-backed Celery workers (production / docker compose).
* inline: a small in-process thread pool for local development without Redis.
  Same worker code, same claim/lease semantics.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from .config import get_settings

log = logging.getLogger("verifyfeed.queue")
_pool: ThreadPoolExecutor | None = None
_lock = threading.Lock()


def _inline_pool() -> ThreadPoolExecutor:
    global _pool
    with _lock:
        if _pool is None:
            _pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="vf-inline")
        return _pool


def _run_inline(scan_id: str) -> None:
    from .worker import process_scan

    for _ in range(get_settings().max_attempts):
        outcome = process_scan(scan_id)
        if outcome.status != "retry":
            return
        time.sleep(min(outcome.retry_in, 5))


def dispatch(scan_id: uuid.UUID) -> None:
    settings = get_settings()
    if settings.queue_backend == "celery":
        from .celery_app import process_scan_task

        process_scan_task.delay(str(scan_id))
    else:
        _inline_pool().submit(_run_inline, str(scan_id))


def run_inline_now(scan_id: uuid.UUID) -> None:
    """Synchronous execution, used by tests."""
    _run_inline(str(scan_id))


def shutdown() -> None:
    global _pool
    with _lock:
        if _pool is not None:
            _pool.shutdown(wait=True)
            _pool = None
