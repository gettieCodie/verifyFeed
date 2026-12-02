from __future__ import annotations

import datetime as dt
import hashlib
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, Query, Response, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import audit, billing, queue
from ..config import get_settings
from ..errors import ApiError, ErrorResponse
from ..media_types import ACCEPTED, EXTENSIONS, sniff
from ..models import AnalysisMode, CasePriority, CaseStatus, FactCheckCase, Role, Scan, ScanStatus, SourceType, User, utcnow
from ..retention import delete_scan_objects
from ..schemas import CaseCreate, CaseOut, ScanCreate, ScanDetail, ScanPage
from ..security import DB, CurrentUser, can_view_scan
from ..serialize import case_out, scan_detail, scan_summary
from ..storage import get_storage
from ..urlsafety import validate_public_url
from .auth import quota_for

router = APIRouter(prefix="/scans", tags=["scans"])


def _enforce_quota(db: Session, user: User) -> None:
    quota = quota_for(db, user)
    if quota.enforced and quota.used >= quota.limit:
        retry = max(60, int((quota.period_end - utcnow()).total_seconds()))
        raise ApiError(
            429,
            "quota_exceeded",
            f"You have used all {quota.limit} scans in your plan for this period. Upgrade your plan or wait until it renews.",
            {"Retry-After": str(retry)},
        )


def _new_scan(db: Session, user: User, source_type: SourceType, **fields: object) -> Scan:
    settings = get_settings()
    return Scan(
        owner_id=user.id,
        owner=user,
        mode=AnalysisMode(settings.analysis_mode),
        source_type=source_type,
        status=ScanStatus.QUEUED,
        # Retention follows the submitter's plan history window.
        expires_at=utcnow() + dt.timedelta(days=billing.retention_days_for(db, user, settings.retention_days)),
        **fields,
    )


def _detail(db: Session, user: User, scan: Scan) -> ScanDetail:
    return scan_detail(scan, full=billing.detailed_reports(db, user))


def _get_scan(db: Session, user: User, scan_id: uuid.UUID) -> Scan:
    scan = db.get(Scan, scan_id)
    # 404 (not 403) so scan ids cannot be probed.
    if scan is None or not can_view_scan(user, scan.owner_id):
        raise ApiError(404, "not_found", "Scan not found.")
    return scan


def _optional_url(value: str | None) -> str | None:
    if not value:
        return None
    if not value.startswith(("http://", "https://")):
        raise ApiError(422, "invalid_url", "page_url must be an http(s) URL.")
    return value


@router.post("", response_model=ScanDetail, status_code=status.HTTP_202_ACCEPTED)
def create_scan(body: ScanCreate, user: CurrentUser, db: DB) -> ScanDetail:
    settings = get_settings()
    if body.client_ref:
        existing = db.scalar(select(Scan).where(Scan.owner_id == user.id, Scan.client_ref == body.client_ref))
        if existing:
            return _detail(db, user, existing)
    _enforce_quota(db, user)
    source_url = body.source_url
    if source_url and body.source_type in (SourceType.IMAGE, SourceType.VIDEO, SourceType.AUDIO):
        # Validate now for a fast, clear error; the worker re-validates at fetch time.
        if settings.analysis_mode == "real":
            source_url = validate_public_url(source_url).url
        elif not source_url.startswith(("http://", "https://")):
            raise ApiError(422, "invalid_url", "Only http and https URLs can be scanned.")
    text = (body.text or "").strip()[: settings.max_text_chars] or None
    scan = _new_scan(
        db,
        user,
        body.source_type,
        source_url=source_url,
        text=text,
        page_url=_optional_url(body.page_url),
        page_title=body.page_title,
        client_ref=body.client_ref,
    )
    db.add(scan)
    db.flush()
    audit.record(db, user, "scan.created", "scan", scan.id, source_type=scan.source_type.value, mode=scan.mode.value)
    db.commit()  # persist before dispatch
    queue.dispatch(scan.id)
    return _detail(db, user, scan)


@router.post("/upload", response_model=ScanDetail, status_code=status.HTTP_202_ACCEPTED)
def upload_scan(
    user: CurrentUser,
    db: DB,
    file: Annotated[UploadFile, File(description="Image, video or audio file")],
    page_url: Annotated[str | None, Form()] = None,
    page_title: Annotated[str | None, Form()] = None,
    client_ref: Annotated[str | None, Form(max_length=64)] = None,
) -> ScanDetail:
    settings = get_settings()
    if client_ref:
        existing = db.scalar(select(Scan).where(Scan.owner_id == user.id, Scan.client_ref == client_ref))
        if existing:
            return _detail(db, user, existing)
    _enforce_quota(db, user)
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise ApiError(413, "too_large", f"Files must be under {settings.max_upload_bytes // (1024 * 1024)} MB.")
    if not data:
        raise ApiError(422, "empty_file", "The uploaded file is empty.")
    mime = sniff(data)
    if mime is None or mime not in ACCEPTED:
        raise ApiError(
            415, "unsupported_media", "Unsupported file type. Upload JPEG, PNG, WebP, GIF, MP4, MOV, WebM, WAV, MP3, OGG, FLAC or M4A."
        )
    filename = (file.filename or f"upload.{EXTENSIONS[mime]}").replace("\\", "/").split("/")[-1][:255]
    scan = _new_scan(
        db,
        user,
        ACCEPTED[mime],
        original_filename=filename,
        media_mime=mime,
        media_size=len(data),
        media_sha256=hashlib.sha256(data).hexdigest(),
        page_url=_optional_url(page_url),
        page_title=page_title[:500] if page_title else None,
        client_ref=client_ref,
    )
    db.add(scan)
    db.flush()
    scan.media_key = f"scans/{scan.id}/source.{EXTENSIONS[mime]}"
    get_storage().put(scan.media_key, data, mime)
    audit.record(db, user, "scan.created", "scan", scan.id, source_type=scan.source_type.value, mode=scan.mode.value, upload=True)
    db.commit()
    queue.dispatch(scan.id)
    return _detail(db, user, scan)


@router.get("", response_model=ScanPage)
def list_scans(
    user: CurrentUser,
    db: DB,
    scope: Literal["mine", "all"] = "mine",
    status_filter: Annotated[ScanStatus | None, Query(alias="status")] = None,
    source_type: SourceType | None = None,
    q: Annotated[str | None, Query(max_length=200, description="Search title, text, URL or file name.")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ScanPage:
    if scope == "all" and user.role not in (Role.REVIEWER, Role.ADMIN):
        raise ApiError(403, "forbidden", "Only reviewers can list all scans.")
    query = select(Scan)
    if scope == "mine":
        query = query.where(Scan.owner_id == user.id)
    if status_filter:
        query = query.where(Scan.status == status_filter)
    if source_type:
        query = query.where(Scan.source_type == source_type)
    if q and q.strip():
        needle = f"%{q.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(func.coalesce(Scan.text, "")).like(needle),
                func.lower(func.coalesce(Scan.page_title, "")).like(needle),
                func.lower(func.coalesce(Scan.page_url, "")).like(needle),
                func.lower(func.coalesce(Scan.source_url, "")).like(needle),
                func.lower(func.coalesce(Scan.original_filename, "")).like(needle),
            )
        )
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(Scan.created_at.desc(), Scan.id).limit(limit).offset(offset))
    return ScanPage(items=[scan_summary(s) for s in rows], total=total, limit=limit, offset=offset)


@router.get("/{scan_id}", response_model=ScanDetail)
def get_scan(scan_id: uuid.UUID, user: CurrentUser, db: DB) -> ScanDetail:
    return _detail(db, user, _get_scan(db, user, scan_id))


@router.get("/{scan_id}/export", response_model=ScanDetail, responses={402: {"model": ErrorResponse}})
def export_scan(scan_id: uuid.UUID, user: CurrentUser, db: DB, response: Response) -> ScanDetail:
    """Full report as a JSON download. Requires a plan with exports."""
    scan = _get_scan(db, user, scan_id)
    if not billing.can_export(db, user):
        raise ApiError(402, "plan_required", "Exporting reports is part of the Pro plan.")
    audit.record(db, user, "scan.exported", "scan", scan.id)
    db.commit()
    response.headers["Content-Disposition"] = f'attachment; filename="verifyfeed-scan-{scan.id}.json"'
    return scan_detail(scan, full=True)


@router.delete("/{scan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scan(scan_id: uuid.UUID, user: CurrentUser, db: DB) -> Response:
    scan = _get_scan(db, user, scan_id)
    if scan.owner_id != user.id and user.role is not Role.ADMIN:
        raise ApiError(403, "forbidden", "Only the submitter or an admin can delete a scan.")
    delete_scan_objects(db, scan)
    audit.record(db, user, "scan.deleted", "scan", scan.id, owner_id=scan.owner_id)
    db.delete(scan)
    db.commit()
    return Response(status_code=204)


@router.post("/{scan_id}/retry", response_model=ScanDetail, status_code=status.HTTP_202_ACCEPTED)
def retry_scan(scan_id: uuid.UUID, user: CurrentUser, db: DB) -> ScanDetail:
    scan = _get_scan(db, user, scan_id)
    if scan.status is not ScanStatus.FAILED:
        raise ApiError(409, "not_failed", "Only failed scans can be retried.")
    scan.status = ScanStatus.QUEUED
    scan.attempts = 0
    scan.error_code = scan.error_message = None
    audit.record(db, user, "scan.retried", "scan", scan.id)
    db.commit()
    queue.dispatch(scan.id)
    return _detail(db, user, scan)


@router.post("/{scan_id}/fact-check", response_model=CaseOut, status_code=status.HTTP_201_CREATED)
def request_fact_check(scan_id: uuid.UUID, body: CaseCreate, user: CurrentUser, db: DB, response: Response) -> CaseOut:
    scan = _get_scan(db, user, scan_id)
    if scan.status is not ScanStatus.COMPLETED:
        raise ApiError(409, "scan_not_completed", "Fact-checks can be requested once the scan has completed.")
    if scan.case is not None:
        response.status_code = status.HTTP_200_OK
        return case_out(scan.case)
    priority = body.priority if user.role in (Role.REVIEWER, Role.ADMIN) else CasePriority.NORMAL
    case = FactCheckCase(
        scan_id=scan.id,
        scan=scan,
        status=CaseStatus.OPEN,
        priority=priority,
        requester_id=user.id,
        requester=user,
        requester_note=body.note,
    )
    db.add(case)
    db.flush()
    audit.record(db, user, "case.opened", "case", case.id, scan_id=scan.id, note=body.note, priority=priority.value)
    db.commit()
    return case_out(case)
