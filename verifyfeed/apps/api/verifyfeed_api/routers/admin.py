"""Administrator analytics. Every route requires the admin role, checked here on
the server; hiding navigation in the UI is not the security boundary."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from .. import analytics
from ..errors import ApiError
from ..models import ScanStatus, SourceType, utcnow
from ..schemas import ActivityKind, ActivityPage, AnalyticsInterval, AnalyticsOut, AnalyticsSegment, JobPage, SystemHealthOut
from ..security import DB, Admin

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/analytics", response_model=AnalyticsOut)
def get_analytics(
    user: Admin,
    db: DB,
    start: dt.date | None = None,
    end: dt.date | None = None,
    compare: Literal["previous", "none"] = "previous",
    interval: AnalyticsInterval = "day",
    source_type: SourceType | None = None,
    status: ScanStatus | None = None,
    segment: AnalyticsSegment = "all",
) -> AnalyticsOut:
    today = utcnow().date()
    end = end or today
    start = start or end - dt.timedelta(days=29)
    if start > end:
        raise ApiError(422, "invalid_range", "The start date must be on or before the end date.")
    if end > today:
        raise ApiError(422, "invalid_range", "The end date cannot be in the future.")
    if (end - start).days + 1 > analytics.MAX_DAYS:
        raise ApiError(422, "invalid_range", f"Choose a range of at most {analytics.MAX_DAYS} days.")
    query = analytics.AnalyticsQuery(
        start=start, end=end, compare=compare == "previous", interval=interval, source_type=source_type, status=status, segment=segment
    )
    return analytics.compute(db, query)


@router.get("/activity", response_model=ActivityPage)
def get_activity(
    user: Admin,
    db: DB,
    kind: ActivityKind | None = None,
    order: Literal["desc", "asc"] = "desc",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=5000)] = 0,
) -> ActivityPage:
    return analytics.activity(db, kind, order, limit, offset)


@router.get("/system-health", response_model=SystemHealthOut)
def get_system_health(user: Admin, db: DB) -> SystemHealthOut:
    return analytics.system_health(db)


@router.get("/jobs", response_model=JobPage)
def get_jobs(
    user: Admin,
    db: DB,
    status: Literal["queued", "processing", "stale", "failed"] | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> JobPage:
    return analytics.list_jobs(db, status, limit, offset)
