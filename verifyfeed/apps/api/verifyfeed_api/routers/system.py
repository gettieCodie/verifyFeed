from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import Response
from sqlalchemy import func, select, text
from verifyfeed_analysis import runner

from .. import __version__, audit
from ..config import get_settings
from ..errors import ApiError
from ..media_types import ACCEPTED
from ..models import AnalysisMode, AuditEvent, User
from ..retention import purge_expired_scans
from ..schemas import AuditEventOut, AuditPage, DetectorCapability, HealthOut, Limits, MetaOut, PurgeResult, UserOut
from ..security import DB, Admin, Reviewer
from ..storage import LocalStorage, get_storage, verify_signature

router = APIRouter(tags=["system"])


@router.get("/health", response_model=HealthOut)
def health(db: DB) -> HealthOut:
    ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        ok = False
    return HealthOut(status="ok" if ok else "degraded", database=ok, analysis_mode=AnalysisMode(get_settings().analysis_mode))


@router.get("/meta", response_model=MetaOut)
def meta() -> MetaOut:
    s = get_settings()
    return MetaOut(
        version=__version__,
        analysis_mode=AnalysisMode(s.analysis_mode),
        queue_backend=s.queue_backend,
        storage_backend=s.storage_backend,
        retention_days=s.retention_days,
        allow_registration=s.allow_registration,
        limits=Limits(max_upload_bytes=s.max_upload_bytes, max_text_chars=s.max_text_chars, accepted_mime_types=sorted(ACCEPTED)),
        detectors=[DetectorCapability(**c) for c in runner.capabilities(runner.AnalysisMode(s.analysis_mode))],
    )


@router.get("/media/{key:path}", include_in_schema=False)
def media(key: str, exp: int, sig: str) -> Response:
    storage = get_storage()
    if not isinstance(storage, LocalStorage) or not verify_signature(key, exp, sig):
        raise ApiError(403, "invalid_signature", "This media link is invalid or has expired.")
    try:
        data = storage.get(key)
    except (FileNotFoundError, ValueError) as exc:
        raise ApiError(404, "not_found", "Media not found.") from exc
    return Response(
        data,
        media_type=storage.content_type(key),
        headers={
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


@router.get("/reviewers", response_model=list[UserOut], tags=["fact-check cases"])
def reviewers(user: Reviewer, db: DB) -> list[UserOut]:
    from ..models import Role

    rows = db.scalars(select(User).where(User.role.in_([Role.REVIEWER, Role.ADMIN]), User.is_active).order_by(User.display_name))
    return [UserOut.model_validate(u) for u in rows]


@router.get("/audit", response_model=AuditPage, tags=["admin"])
def audit_log(
    user: Admin,
    db: DB,
    entity_type: str | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AuditPage:
    query = select(AuditEvent)
    if entity_type:
        query = query.where(AuditEvent.entity_type == entity_type)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(AuditEvent.created_at.desc()).limit(limit).offset(offset))
    return AuditPage(items=[AuditEventOut.model_validate(e) for e in rows], total=total)


@router.post("/admin/retention/purge", response_model=PurgeResult, tags=["admin"])
def purge(user: Admin, db: DB) -> PurgeResult:
    result = purge_expired_scans(db)
    audit.record(db, user, "retention.purged", "system", "retention", deleted_scans=result.deleted_scans)
    db.commit()
    return result
