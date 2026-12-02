from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import case as sql_case
from sqlalchemy import func, select

from .. import audit
from ..errors import ApiError
from ..models import CasePriority, CaseStatus, FactCheckCase, Role, User, utcnow
from ..schemas import CaseAssign, CaseDetail, CasePage, CaseReopen, CaseResolve
from ..security import DB, Reviewer
from ..serialize import case_detail, case_out

router = APIRouter(prefix="/cases", tags=["fact-check cases"])


def _get(db, case_id: uuid.UUID) -> FactCheckCase:
    case = db.get(FactCheckCase, case_id)
    if case is None:
        raise ApiError(404, "not_found", "Case not found.")
    return case


@router.get("", response_model=CasePage)
def list_cases(
    user: Reviewer,
    db: DB,
    status: CaseStatus | None = None,
    assigned_to_me: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> CasePage:
    query = select(FactCheckCase)
    if status:
        query = query.where(FactCheckCase.status == status)
    if assigned_to_me:
        query = query.where(FactCheckCase.assignee_id == user.id)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    # High priority first, then oldest first so nothing starves.
    rank = sql_case({CasePriority.HIGH.value: 0, CasePriority.NORMAL.value: 1}, value=FactCheckCase.priority, else_=2)
    rows = db.scalars(query.order_by(rank, FactCheckCase.created_at).limit(limit).offset(offset))
    counts = {s.value: 0 for s in CaseStatus}
    for st, n in db.execute(select(FactCheckCase.status, func.count()).group_by(FactCheckCase.status)):
        counts[st.value] = n
    return CasePage(items=[case_out(c) for c in rows], total=total, counts=counts)


@router.get("/{case_id}", response_model=CaseDetail)
def get_case(case_id: uuid.UUID, user: Reviewer, db: DB) -> CaseDetail:
    return case_detail(db, _get(db, case_id))


@router.post("/{case_id}/assign", response_model=CaseDetail)
def assign_case(case_id: uuid.UUID, body: CaseAssign, user: Reviewer, db: DB) -> CaseDetail:
    case = _get(db, case_id)
    if case.status is CaseStatus.RESOLVED:
        raise ApiError(409, "case_resolved", "Reopen the case before reassigning it.")
    if body.assignee_id is not None:
        assignee = db.get(User, body.assignee_id)
        if assignee is None or assignee.role not in (Role.REVIEWER, Role.ADMIN):
            raise ApiError(422, "invalid_assignee", "Cases can only be assigned to reviewers.")
        if assignee.id != user.id and user.role is not Role.ADMIN:
            raise ApiError(403, "forbidden", "Reviewers can only assign cases to themselves.")
    previous = case.assignee_id
    case.assignee_id = body.assignee_id
    case.status = CaseStatus.IN_REVIEW if body.assignee_id else CaseStatus.OPEN
    audit.record(db, user, "case.assigned", "case", case.id, previous_assignee=previous, assignee=body.assignee_id)
    db.commit()
    db.refresh(case)
    return case_detail(db, case)


@router.post("/{case_id}/resolve", response_model=CaseDetail)
def resolve_case(case_id: uuid.UUID, body: CaseResolve, user: Reviewer, db: DB) -> CaseDetail:
    case = _get(db, case_id)
    if case.status is CaseStatus.RESOLVED:
        raise ApiError(409, "case_resolved", "This case is already resolved. Reopen it to change the resolution.")
    before = {"status": case.status.value, "resolution": case.resolution.value if case.resolution else None}
    case.status = CaseStatus.RESOLVED
    case.resolution = body.resolution
    case.resolution_note = body.note.strip()
    case.resolved_by_id = user.id
    case.resolved_at = utcnow()
    if case.assignee_id is None:
        case.assignee_id = user.id
    audit.record(db, user, "case.resolved", "case", case.id, before=before, resolution=body.resolution.value, note=case.resolution_note)
    db.commit()
    db.refresh(case)
    return case_detail(db, case)


@router.post("/{case_id}/reopen", response_model=CaseDetail)
def reopen_case(case_id: uuid.UUID, body: CaseReopen, user: Reviewer, db: DB) -> CaseDetail:
    case = _get(db, case_id)
    if case.status is not CaseStatus.RESOLVED:
        raise ApiError(409, "case_not_resolved", "Only resolved cases can be reopened.")
    before = {"resolution": case.resolution.value if case.resolution else None, "note": case.resolution_note}
    case.status = CaseStatus.IN_REVIEW if case.assignee_id else CaseStatus.OPEN
    case.resolution = None
    case.resolution_note = None
    case.resolved_by_id = None
    case.resolved_at = None
    audit.record(db, user, "case.reopened", "case", case.id, before=before, reason=body.reason)
    db.commit()
    db.refresh(case)
    return case_detail(db, case)
