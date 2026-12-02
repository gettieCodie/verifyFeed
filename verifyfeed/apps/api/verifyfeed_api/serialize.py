"""ORM → API schema conversion (adds signed URLs and derived fields)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AuditEvent, FactCheckCase, Scan
from .schemas import (
    AuditEventOut,
    CaseDetail,
    CaseOut,
    CaseRef,
    DetectorRunOut,
    EvidenceOut,
    ScanDetail,
    ScanSummary,
    UserRef,
)
from .storage import get_storage


def _excerpt(text: str | None, n: int = 280) -> str | None:
    if not text:
        return None
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1] + "…"


def scan_summary(scan: Scan) -> ScanSummary:
    return ScanSummary(
        id=scan.id,
        status=scan.status,
        mode=scan.mode,
        source_type=scan.source_type,
        source_url=scan.source_url,
        page_url=scan.page_url,
        page_title=scan.page_title,
        text_excerpt=_excerpt(scan.text),
        original_filename=scan.original_filename,
        assessment=scan.assessment,
        score=scan.score,
        summary=scan.summary,
        simulated=scan.simulated,
        suggest_fact_check=scan.suggest_fact_check,
        error_code=scan.error_code,
        error_message=scan.error_message,
        case_id=scan.case.id if scan.case else None,
        case_status=scan.case.status if scan.case else None,
        owner=UserRef.model_validate(scan.owner),
        created_at=scan.created_at,
        updated_at=scan.updated_at,
        completed_at=scan.completed_at,
        thumbnail_url=get_storage().signed_url(scan.media_key)
        if scan.media_key and scan.media_mime and scan.media_mime.startswith("image/")
        else None,
    )


def scan_detail(scan: Scan, *, full: bool = True) -> ScanDetail:
    """``full=False`` (viewer's plan has no detailed reports) withholds detector
    provenance; the summary, evidence and fact-check status stay visible."""
    storage = get_storage()
    evidence = []
    for ev in scan.evidence:
        out = EvidenceOut.model_validate(ev)
        if ev.artifact_key:
            out.artifact_url = storage.signed_url(ev.artifact_key)
        evidence.append(out)
    return ScanDetail(
        **scan_summary(scan).model_dump(),
        text=scan.text,
        uncertainty=scan.uncertainty,
        media_url=storage.signed_url(scan.media_key) if scan.media_key else None,
        media_mime=scan.media_mime,
        media_sha256=scan.media_sha256,
        attempts=scan.attempts,
        expires_at=scan.expires_at,
        evidence=evidence,
        detectors=[DetectorRunOut.model_validate(r) for r in scan.runs] if full else [],
        case=CaseRef.model_validate(scan.case) if scan.case else None,
        report_level="full" if full else "summary",
    )


def case_out(case: FactCheckCase) -> CaseOut:
    return CaseOut(
        id=case.id,
        scan_id=case.scan_id,
        status=case.status,
        priority=case.priority,
        requester=UserRef.model_validate(case.requester),
        requester_note=case.requester_note,
        assignee=UserRef.model_validate(case.assignee) if case.assignee else None,
        resolution=case.resolution,
        resolution_note=case.resolution_note,
        resolved_by=UserRef.model_validate(case.resolved_by) if case.resolved_by else None,
        created_at=case.created_at,
        updated_at=case.updated_at,
        resolved_at=case.resolved_at,
        scan=scan_summary(case.scan),
    )


def case_detail(db: Session, case: FactCheckCase) -> CaseDetail:
    events = db.scalars(
        select(AuditEvent)
        .where(
            ((AuditEvent.entity_type == "case") & (AuditEvent.entity_id == str(case.id)))
            | ((AuditEvent.entity_type == "scan") & (AuditEvent.entity_id == str(case.scan_id)))
        )
        .order_by(AuditEvent.created_at)
    )
    return CaseDetail(case=case_out(case), scan=scan_detail(case.scan), events=[AuditEventOut.model_validate(e) for e in events])
