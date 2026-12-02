"""Scan processing. Shared by the inline executor and the Celery task.

Retry safety:
* A job is claimed with a conditional UPDATE (queued, or processing with an
  expired lease). Concurrent or duplicate deliveries do nothing.
* Results replace any partial results from earlier attempts in one transaction.
* Transient failures re-queue the scan up to MAX_ATTEMPTS; permanent failures
  mark it failed with an explicit error code. Nothing falls back to simulation.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import logging
import tempfile
import uuid
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session
from verifyfeed_analysis import runner
from verifyfeed_analysis.base import AnalysisInput
from verifyfeed_analysis.base import SourceType as AnalysisSourceType

from .config import get_settings
from .db import session_factory
from .media_types import ACCEPTED, EXTENSIONS, sniff
from .models import AnalysisMode, Assessment, DetectorRun, Evidence, Scan, ScanStatus, SourceType, utcnow
from .storage import get_storage
from .urlsafety import FetchError, safe_fetch

log = logging.getLogger("verifyfeed.worker")


@dataclass(slots=True)
class ProcessOutcome:
    status: str  # "completed" | "failed" | "retry" | "skipped"
    retry_in: int = 0


class PermanentError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def claim(db: Session, scan_id: uuid.UUID) -> bool:
    now = utcnow()
    lease = now + dt.timedelta(seconds=get_settings().lease_seconds)
    result = db.execute(
        update(Scan)
        .where(
            Scan.id == scan_id,
            or_(
                Scan.status == ScanStatus.QUEUED,
                (Scan.status == ScanStatus.PROCESSING) & (Scan.lease_until < now),
            ),
        )
        .values(status=ScanStatus.PROCESSING, attempts=Scan.attempts + 1, lease_until=lease, started_at=now, updated_at=now)
        .execution_options(synchronize_session=False)
    )
    db.commit()
    return result.rowcount == 1


def _acquire_media(db: Session, scan: Scan, workdir: Path) -> Path | None:
    """Return a local path to the media, fetching remote URLs safely."""
    settings = get_settings()
    storage = get_storage()
    if scan.source_type not in (SourceType.IMAGE, SourceType.VIDEO, SourceType.AUDIO):
        return None
    if scan.media_key is None:
        if not scan.source_url:
            raise PermanentError("missing_media", "The scan has no media to analyse.")
        try:
            fetched = safe_fetch(scan.source_url, settings.max_upload_bytes, settings.fetch_timeout_seconds)
        except FetchError as exc:
            if exc.transient:
                raise
            raise PermanentError(exc.code, exc.message) from exc
        mime = sniff(fetched.data)
        if mime is None or mime not in ACCEPTED:
            raise PermanentError(
                "unsupported_media", f"The URL did not return a supported media file (server said {fetched.content_type})."
            )
        if ACCEPTED[mime] != scan.source_type:
            raise PermanentError("media_type_mismatch", f"Expected {scan.source_type.value} but the URL returned {mime}.")
        key = f"scans/{scan.id}/source.{EXTENSIONS[mime]}"
        storage.put(key, fetched.data, mime)
        scan.media_key, scan.media_mime = key, mime
        scan.media_size = len(fetched.data)
        scan.media_sha256 = hashlib.sha256(fetched.data).hexdigest()
        db.commit()
        data = fetched.data
    else:
        data = storage.get(scan.media_key)
    path = workdir / f"media.{EXTENSIONS.get(scan.media_mime or '', 'bin')}"
    path.write_bytes(data)
    return path


def process_scan(scan_id: uuid.UUID | str) -> ProcessOutcome:
    scan_id = uuid.UUID(str(scan_id))
    settings = get_settings()
    db = session_factory()()
    try:
        if not claim(db, scan_id):
            return ProcessOutcome("skipped")
        scan = db.get(Scan, scan_id)
        assert scan is not None
        mode = runner.AnalysisMode(scan.mode.value)
        try:
            with tempfile.TemporaryDirectory(prefix="vf-") as tmp:
                media_path = None if mode is runner.AnalysisMode.DEMO else _acquire_media(db, scan, Path(tmp))
                item = AnalysisInput(
                    source_type=AnalysisSourceType(scan.source_type.value),
                    media_path=media_path,
                    media_mime=scan.media_mime,
                    text=scan.text,
                    source_url=scan.source_url or scan.original_filename,
                    page_url=scan.page_url,
                    page_title=scan.page_title,
                )
                result = runner.analyze(item, mode)
                _store_result(db, scan, result)
            return ProcessOutcome("completed")
        except FetchError as exc:
            db.rollback()
            return _retry_or_fail(db, scan_id, exc.code, exc.message, settings.max_attempts)
        except PermanentError as exc:
            db.rollback()
            _fail(db, scan_id, exc.code, exc.message)
            return ProcessOutcome("failed")
        except Exception as exc:
            log.exception("scan %s crashed", scan_id)
            db.rollback()
            return _retry_or_fail(db, scan_id, "analysis_error", f"Analysis crashed: {type(exc).__name__}.", settings.max_attempts)
    finally:
        db.close()


def _store_result(db: Session, scan: Scan, result: runner.AnalysisResult) -> None:
    storage = get_storage()
    db.execute(delete(Evidence).where(Evidence.scan_id == scan.id))
    db.execute(delete(DetectorRun).where(DetectorRun.scan_id == scan.id))
    position = 0
    for outcome in result.outcomes:
        db.add(
            DetectorRun(
                scan_id=scan.id,
                detector_id=outcome.detector_id,
                status=outcome.status.value,
                name=outcome.model.name,
                version=outcome.model.version,
                model_id=outcome.model.model_id,
                model_revision=outcome.model.model_revision,
                method=outcome.model.method,
                limitations=outcome.model.limitations,
                evaluation=outcome.model.evaluation,
                message=outcome.message,
                duration_ms=outcome.duration_ms,
                simulated=result.simulated,
            )
        )
        for ev in outcome.evidence:
            artifact_key = None
            if ev.artifact_bytes:
                artifact_key = f"scans/{scan.id}/artifacts/{outcome.detector_id}-{position}.png"
                storage.put(artifact_key, ev.artifact_bytes, ev.artifact_mime or "application/octet-stream")
            db.add(
                Evidence(
                    scan_id=scan.id,
                    position=position,
                    detector_id=outcome.detector_id,
                    kind=ev.kind.value,
                    label=ev.label,
                    detail=ev.detail,
                    score=ev.score,
                    simulated=ev.simulated,
                    contributes=ev.contributes,
                    data=_jsonable(ev.data),
                    artifact_key=artifact_key,
                    artifact_mime=ev.artifact_mime if artifact_key else None,
                )
            )
            position += 1
    scan.assessment = Assessment(result.assessment.value)
    scan.score = result.score
    scan.summary = result.summary
    scan.uncertainty = result.uncertainty
    scan.simulated = result.simulated
    scan.suggest_fact_check = result.suggest_fact_check
    scan.status = ScanStatus.COMPLETED
    scan.error_code = scan.error_message = None
    scan.lease_until = None
    scan.completed_at = utcnow()
    db.commit()


def _jsonable(value: object) -> object:
    if isinstance(value, dict):
        return {str(k): _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def _fail(db: Session, scan_id: uuid.UUID, code: str, message: str) -> None:
    db.execute(
        update(Scan)
        .where(Scan.id == scan_id)
        .values(status=ScanStatus.FAILED, error_code=code, error_message=message, lease_until=None, updated_at=utcnow())
    )
    db.commit()


def _retry_or_fail(db: Session, scan_id: uuid.UUID, code: str, message: str, max_attempts: int) -> ProcessOutcome:
    scan = db.get(Scan, scan_id)
    if scan is None:
        return ProcessOutcome("skipped")
    if scan.attempts >= max_attempts:
        _fail(db, scan_id, code, f"{message} (gave up after {scan.attempts} attempts)")
        return ProcessOutcome("failed")
    scan.status = ScanStatus.QUEUED
    scan.error_code, scan.error_message = code, message
    scan.lease_until = None
    db.commit()
    return ProcessOutcome("retry", retry_in=min(60, 5 * 2 ** (scan.attempts - 1)))


def recoverable_scan_ids(db: Session) -> list[uuid.UUID]:
    """Queued scans and processing scans whose lease expired (worker died)."""
    now = utcnow()
    return list(
        db.scalars(
            select(Scan.id).where(or_(Scan.status == ScanStatus.QUEUED, (Scan.status == ScanStatus.PROCESSING) & (Scan.lease_until < now)))
        )
    )


__all__ = ["AnalysisMode", "ProcessOutcome", "claim", "process_scan", "recoverable_scan_ids"]
