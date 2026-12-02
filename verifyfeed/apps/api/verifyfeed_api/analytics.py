"""Platform analytics for administrators.

Everything is aggregated in the database and returned as counts; no endpoint
here returns personal data. Days are UTC calendar days. Definitions are
returned with every response (``DEFINITIONS``) so the UI can show exactly what
each number means. The TypeScript demo engine (packages/sdk/src/demo/analytics.ts)
implements the same definitions over a synthetic dataset.
"""

from __future__ import annotations

import datetime as dt
import os
import statistics
import time
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Date, and_, case, cast, distinct, exists, func, or_, select, text
from sqlalchemy.orm import Session

from . import billing
from .config import get_settings
from .models import (
    Assessment,
    AuditEvent,
    CaseStatus,
    Evidence,
    FactCheckCase,
    Role,
    Scan,
    ScanStatus,
    SourceType,
    Subscription,
    SubscriptionStatus,
    User,
    utcnow,
)
from .schemas import (
    ActivityItem,
    ActivityPage,
    ActivityPoint,
    AnalyticsAlert,
    AnalyticsFilters,
    AnalyticsKpis,
    AnalyticsOut,
    AnalyticsPeriod,
    AssessmentCount,
    CountKpi,
    DetectionCategory,
    DetectionStats,
    HealthComponent,
    JobOut,
    JobPage,
    JobStats,
    PendingReviewsKpi,
    PlanCount,
    RateKpi,
    ResolutionCount,
    ReviewQueueStats,
    StatusCount,
    SubscriptionStats,
    SystemHealthOut,
    TypeCount,
    UptimeOut,
    UserStats,
)

MAX_DAYS = 366
FLAG_THRESHOLD = 0.6  # same "flagged" threshold as the report (packages/ui insights.ts)

DETECTION_LABELS: dict[str, str] = {
    "ai_generation": "AI Generation",
    "manipulation": "Manipulation",
    "recycled_content": "Recycled Content",
    "claims_review": "Claims to Check",
    "inconclusive": "Inconclusive",
}

DEFINITIONS: dict[str, str] = {
    "total_scans": "Scans submitted in the period that match the filters.",
    "active_users": "Distinct accounts that submitted at least one scan in the period (matching the filters).",
    "pending_reviews": "Fact-check requests waiting for a reviewer right now. Overdue: waiting longer than the review threshold.",
    "failure_rate": "Failed ÷ finished (completed + failed) scans submitted in the period. Lower is better. Ignores the status filter.",
    "detection": (
        "Share of completed scans in the period with each indicator. One scan can have several, so shares can add up to more than 100%. "
        "AI generation and manipulation count only evaluated detector scores of at least 60% (or a declared AI provenance tag); "
        "recycled content and claims to check count scans where context such as dates, places or quotes needs a human check. "
        "These are detector signals, not verified findings."
    ),
    "review_queue": "Pending and In Review are current counts. Resolved counts cases resolved during the period.",
    "median_resolution": "Median time from fact-check request to resolution, for cases resolved in the period.",
    "segments": "Free: submitters without a paid plan. Paid: submitters with an active paid plan. Staff: reviewers and admins. Segments use each account's current plan.",
    "dates": "Days are UTC calendar days. The comparison period is the same number of days immediately before.",
}


@dataclass(frozen=True)
class AnalyticsQuery:
    start: dt.date
    end: dt.date
    compare: bool = True
    interval: str = "day"
    source_type: SourceType | None = None
    status: ScanStatus | None = None
    segment: str = "all"


# ── helpers ───────────────────────────────────────────────────────────────
def _days(start: dt.date, end: dt.date) -> list[dt.date]:
    return [start + dt.timedelta(days=i) for i in range((end - start).days + 1)]


def _bounds(start: dt.date, end: dt.date) -> tuple[dt.datetime, dt.datetime]:
    lo = dt.datetime.combine(start, dt.time.min, tzinfo=dt.UTC)
    return lo, dt.datetime.combine(end + dt.timedelta(days=1), dt.time.min, tzinfo=dt.UTC)


def _period(start: dt.date, end: dt.date) -> AnalyticsPeriod:
    return AnalyticsPeriod(start=start, end=end, days=(end - start).days + 1)


def previous_period(start: dt.date, end: dt.date) -> tuple[dt.date, dt.date]:
    n = (end - start).days + 1
    return start - dt.timedelta(days=n), start - dt.timedelta(days=1)


def _day(db: Session, col: Any) -> Any:
    if db.get_bind().dialect.name == "postgresql":
        return cast(func.timezone("UTC", col), Date)
    return func.date(col)


def _as_date(v: Any) -> dt.date:
    return v if isinstance(v, dt.date) and not isinstance(v, dt.datetime) else dt.date.fromisoformat(str(v)[:10])


def _pct_change(value: float, previous: float | None) -> float | None:
    if previous is None or previous == 0:
        return None
    return round((value - previous) / previous * 100, 1)


def _paid_exists(now: dt.datetime) -> Any:
    """Correlated: the account (User.id) currently has a paid plan in force."""
    return exists().where(
        Subscription.user_id == User.id,
        Subscription.plan_id != billing.default_plan()["id"],
        or_(
            Subscription.current_period_end > now,
            and_(Subscription.status == SubscriptionStatus.ACTIVE, Subscription.cancel_at_period_end.is_(False)),
        ),
    )


def _segment_users(segment: str, now: dt.datetime) -> Any:
    staff = User.role.in_([Role.REVIEWER, Role.ADMIN])
    if segment == "staff":
        cond = staff
    elif segment == "paid":
        cond = and_(User.role == Role.SUBMITTER, _paid_exists(now))
    else:
        cond = and_(User.role == Role.SUBMITTER, ~_paid_exists(now))
    return select(User.id).where(cond)


def _scan_conds(q: AnalyticsQuery, now: dt.datetime, *, status: bool = True) -> list[Any]:
    conds: list[Any] = []
    if q.source_type is not None:
        conds.append(Scan.source_type == q.source_type)
    if status and q.status is not None:
        conds.append(Scan.status == q.status)
    if q.segment != "all":
        conds.append(Scan.owner_id.in_(_segment_users(q.segment, now)))
    return conds


def _case_conds(q: AnalyticsQuery) -> list[Any]:
    if q.source_type is None:
        return []
    return [FactCheckCase.scan_id.in_(select(Scan.id).where(Scan.source_type == q.source_type))]


def _daily(db: Session, col: Any, conds: list[Any], start: dt.date, end: dt.date, agg: Any = None) -> list[int]:
    day = _day(db, col).label("d")
    lo, hi = _bounds(start, end)
    rows = db.execute(select(day, agg if agg is not None else func.count()).where(col >= lo, col < hi, *conds).group_by(day)).all()
    by_day = {_as_date(d): int(n or 0) for d, n in rows}
    return [by_day.get(d, 0) for d in _days(start, end)]


def _count(db: Session, model: Any, *conds: Any) -> int:
    return int(db.scalar(select(func.count()).select_from(model).where(*conds)) or 0)


def _bucket_start(d: dt.date, interval: str) -> dt.date:
    if interval == "week":
        return d - dt.timedelta(days=d.weekday())
    if interval == "month":
        return d.replace(day=1)
    return d


def bucket(days: list[dt.date], current: list[int], previous: list[int] | None, interval: str) -> list[ActivityPoint]:
    """Group daily values into day/week/month buckets keyed by the current period's
    dates. The previous period is aligned day-by-day, so bucket i compares like with like."""
    order: list[dt.date] = []
    cur: dict[dt.date, int] = {}
    prev: dict[dt.date, int] = {}
    for i, d in enumerate(days):
        key = _bucket_start(d, interval)
        if key not in cur:
            order.append(key)
            cur[key] = 0
            prev[key] = 0
        cur[key] += current[i]
        if previous is not None:
            prev[key] += previous[i]
    return [ActivityPoint(start=k, scans=cur[k], previous=prev[k] if previous is not None else None) for k in order]


def _median_hours(rows: list[tuple[dt.datetime, dt.datetime]]) -> float | None:
    hours = [(r - c).total_seconds() / 3600 for c, r in rows if c and r]
    return round(statistics.median(hours), 1) if hours else None


# ── analytics ─────────────────────────────────────────────────────────────
def compute(db: Session, q: AnalyticsQuery, now: dt.datetime | None = None) -> AnalyticsOut:
    now = now or utcnow()
    settings = get_settings()
    days = _days(q.start, q.end)
    lo, hi = _bounds(q.start, q.end)
    prev = previous_period(q.start, q.end) if q.compare else None
    plo, phi = _bounds(*prev) if prev else (None, None)

    in_period = and_(Scan.created_at >= lo, Scan.created_at < hi)
    conds = _scan_conds(q, now)
    conds_no_status = _scan_conds(q, now, status=False)

    # Total scans + active users
    scans_series = _daily(db, Scan.created_at, conds, q.start, q.end)
    users_series = _daily(db, Scan.created_at, conds, q.start, q.end, func.count(distinct(Scan.owner_id)))
    total = sum(scans_series)
    active = int(db.scalar(select(func.count(distinct(Scan.owner_id))).where(in_period, *conds)) or 0)
    prev_scans_series: list[int] | None = None
    prev_total = prev_active = None
    if prev:
        prev_scans_series = _daily(db, Scan.created_at, conds, *prev)
        prev_total = sum(prev_scans_series)
        prev_active = int(
            db.scalar(select(func.count(distinct(Scan.owner_id))).where(Scan.created_at >= plo, Scan.created_at < phi, *conds)) or 0
        )

    # Failure rate (status filter does not apply)
    failed_series = _daily(db, Scan.created_at, [*conds_no_status, Scan.status == ScanStatus.FAILED], q.start, q.end)
    finished_series = _daily(
        db, Scan.created_at, [*conds_no_status, Scan.status.in_([ScanStatus.COMPLETED, ScanStatus.FAILED])], q.start, q.end
    )
    failed, finished = sum(failed_series), sum(finished_series)
    rate = failed / finished if finished else None
    prev_rate = None
    if prev:
        p_failed = _count(db, Scan, Scan.created_at >= plo, Scan.created_at < phi, Scan.status == ScanStatus.FAILED, *conds_no_status)
        p_finished = _count(
            db,
            Scan,
            Scan.created_at >= plo,
            Scan.created_at < phi,
            Scan.status.in_([ScanStatus.COMPLETED, ScanStatus.FAILED]),
            *conds_no_status,
        )
        prev_rate = p_failed / p_finished if p_finished else None

    # Review queue (snapshot + period)
    case_conds = _case_conds(q)
    overdue_cut = now - dt.timedelta(hours=settings.review_overdue_hours)
    pending = _count(db, FactCheckCase, FactCheckCase.status == CaseStatus.OPEN, *case_conds)
    in_review = _count(db, FactCheckCase, FactCheckCase.status == CaseStatus.IN_REVIEW, *case_conds)
    overdue = _count(db, FactCheckCase, FactCheckCase.status == CaseStatus.OPEN, FactCheckCase.created_at < overdue_cut, *case_conds)
    requested_series = _daily(db, FactCheckCase.created_at, case_conds, q.start, q.end)
    resolved_in = [
        FactCheckCase.resolved_at >= lo,
        FactCheckCase.resolved_at < hi,
        FactCheckCase.status == CaseStatus.RESOLVED,
        *case_conds,
    ]
    resolved = _count(db, FactCheckCase, *resolved_in)
    median = _median_hours(
        [tuple(r) for r in db.execute(select(FactCheckCase.created_at, FactCheckCase.resolved_at).where(*resolved_in)).all()]
    )
    prev_resolved = prev_median = None
    if prev:
        p_in = [FactCheckCase.resolved_at >= plo, FactCheckCase.resolved_at < phi, FactCheckCase.status == CaseStatus.RESOLVED, *case_conds]
        prev_resolved = _count(db, FactCheckCase, *p_in)
        prev_median = _median_hours(
            [tuple(r) for r in db.execute(select(FactCheckCase.created_at, FactCheckCase.resolved_at).where(*p_in)).all()]
        )
    resolutions = db.execute(
        select(FactCheckCase.resolution, func.count())
        .where(*resolved_in, FactCheckCase.resolution.is_not(None))
        .group_by(FactCheckCase.resolution)
    ).all()

    # Breakdowns
    by_type = dict(db.execute(select(Scan.source_type, func.count()).where(in_period, *conds).group_by(Scan.source_type)).all())
    by_status = dict(db.execute(select(Scan.status, func.count()).where(in_period, *conds_no_status).group_by(Scan.status)).all())
    completed_conds = [in_period, Scan.status == ScanStatus.COMPLETED, *conds_no_status]
    by_assessment = dict(
        db.execute(
            select(Scan.assessment, func.count()).where(*completed_conds, Scan.assessment.is_not(None)).group_by(Scan.assessment)
        ).all()
    )

    # Detection indicators over completed scans (overlapping)
    def ev(*c: Any) -> Any:
        return exists().where(Evidence.scan_id == Scan.id, *c)

    flags = {
        "ai_generation": or_(
            ev(Evidence.kind == "classifier", Evidence.contributes.is_(True), Evidence.score >= FLAG_THRESHOLD),
            ev(Evidence.kind == "provenance", Evidence.contributes.is_(True)),
        ),
        "manipulation": ev(
            Evidence.kind.in_(["artifact", "measurement"]), Evidence.contributes.is_(True), Evidence.score >= FLAG_THRESHOLD
        ),
        "recycled_content": and_(
            Scan.source_type.in_([SourceType.IMAGE, SourceType.VIDEO, SourceType.AUDIO]), ev(Evidence.kind == "context")
        ),
        "claims_review": and_(Scan.source_type.in_([SourceType.TEXT, SourceType.PAGE]), ev(Evidence.kind == "context")),
        "inconclusive": Scan.assessment == Assessment.INCONCLUSIVE,
    }
    cols = [func.count(), func.coalesce(func.sum(case((Scan.simulated.is_(True), 1), else_=0)), 0)]
    cols += [func.coalesce(func.sum(case((cond, 1), else_=0)), 0) for cond in flags.values()]
    row = db.execute(select(*cols).where(*completed_conds)).one()
    completed, simulated = int(row[0]), int(row[1])
    detection = DetectionStats(
        completed=completed,
        categories=[DetectionCategory(key=k, label=DETECTION_LABELS[k], count=int(v)) for k, v in zip(flags, row[2:], strict=True)],  # type: ignore[arg-type]
    )

    users = _user_stats(db, q, prev, now, active)
    subs = _subscription_stats(db, q, prev, now)
    jobs = job_stats(db, now)

    return AnalyticsOut(
        data_source="live",
        simulated_share=round(simulated / completed, 4) if completed else 0.0,
        generated_at=now,
        period=_period(q.start, q.end),
        comparison=_period(*prev) if prev else None,
        interval=q.interval,  # type: ignore[arg-type]
        filters=AnalyticsFilters(source_type=q.source_type, status=q.status, segment=q.segment),  # type: ignore[arg-type]
        definitions={**DEFINITIONS, "overdue_after_hours": str(settings.review_overdue_hours)},
        kpis=AnalyticsKpis(
            total_scans=CountKpi(value=total, previous=prev_total, change_pct=_pct_change(total, prev_total), series=scans_series),
            active_users=CountKpi(value=active, previous=prev_active, change_pct=_pct_change(active, prev_active), series=users_series),
            pending_reviews=PendingReviewsKpi(
                value=pending,
                in_review=in_review,
                overdue=overdue,
                overdue_after_hours=settings.review_overdue_hours,
                series=requested_series,
            ),
            failure_rate=RateKpi(
                value=round(rate, 4) if rate is not None else None,
                previous=round(prev_rate, 4) if prev_rate is not None else None,
                change_pp=round((rate - prev_rate) * 100, 2) if rate is not None and prev_rate is not None else None,
                failed=failed,
                finished=finished,
                series=[round(f / n, 4) if n else None for f, n in zip(failed_series, finished_series, strict=True)],
            ),
        ),
        activity=bucket(days, scans_series, prev_scans_series, q.interval),
        by_type=[TypeCount(source_type=t, count=int(by_type.get(t, 0))) for t in SourceType if t is not SourceType.PAGE or by_type.get(t)],
        by_status=[StatusCount(status=s, count=int(by_status.get(s, 0))) for s in ScanStatus],
        by_assessment=[AssessmentCount(assessment=a, count=int(by_assessment.get(a, 0))) for a in Assessment],
        detection=detection,
        review_queue=ReviewQueueStats(
            pending=pending,
            in_review=in_review,
            resolved=resolved,
            requested=sum(requested_series),
            previous_resolved=prev_resolved,
            median_resolution_hours=median,
            previous_median_resolution_hours=prev_median,
            resolutions=[ResolutionCount(resolution=r, count=int(n)) for r, n in resolutions],
        ),
        users=users,
        subscriptions=subs,
        alerts=alerts_for(overdue, settings.review_overdue_hours, jobs),
    )


def _user_stats(db: Session, q: AnalyticsQuery, prev: tuple[dt.date, dt.date] | None, now: dt.datetime, active: int) -> UserStats:
    lo, hi = _bounds(q.start, q.end)
    by_role = {r.value: 0 for r in Role} | {
        r.value: int(n) for r, n in db.execute(select(User.role, func.count()).where(User.is_active).group_by(User.role)).all()
    }
    paid = _count(db, User, User.is_active, User.role == Role.SUBMITTER, _paid_exists(now))
    previous_new = None
    if prev:
        plo, phi = _bounds(*prev)
        previous_new = _count(db, User, User.created_at >= plo, User.created_at < phi)
    new_series = _daily(db, User.created_at, [], q.start, q.end)
    return UserStats(
        total=sum(by_role.values()),
        new=_count(db, User, User.created_at >= lo, User.created_at < hi),
        previous_new=previous_new,
        active=active,
        by_role=by_role,
        by_segment={"free": by_role["submitter"] - paid, "paid": paid, "staff": by_role["reviewer"] + by_role["admin"]},
        new_series=new_series,
    )


def _subscription_stats(db: Session, q: AnalyticsQuery, prev: tuple[dt.date, dt.date] | None, now: dt.datetime) -> SubscriptionStats:
    lo, hi = _bounds(q.start, q.end)
    in_force = and_(
        Subscription.plan_id != billing.default_plan()["id"],
        or_(
            Subscription.current_period_end > now,
            and_(Subscription.status == SubscriptionStatus.ACTIVE, Subscription.cancel_at_period_end.is_(False)),
        ),
    )
    by_plan_rows = dict(db.execute(select(Subscription.plan_id, func.count()).where(in_force).group_by(Subscription.plan_id)).all())
    canceling = _count(
        db, Subscription, in_force, or_(Subscription.cancel_at_period_end.is_(True), Subscription.status == SubscriptionStatus.CANCELED)
    )
    paid_plans = [p for p in billing.catalog()["plans"] if p["id"] != billing.default_plan()["id"]]

    def events(action: str, a: dt.datetime, b: dt.datetime) -> int:
        return _count(db, AuditEvent, AuditEvent.action == action, AuditEvent.created_at >= a, AuditEvent.created_at < b)

    previous_new = previous_canceled = None
    if prev:
        plo, phi = _bounds(*prev)
        previous_new, previous_canceled = events("billing.subscribed", plo, phi), events("billing.canceled", plo, phi)
    return SubscriptionStats(
        active_paid=int(sum(by_plan_rows.values())),
        canceling=canceling,
        by_plan=[PlanCount(plan_id=p["id"], name=p["name"], count=int(by_plan_rows.get(p["id"], 0))) for p in paid_plans],
        new=events("billing.subscribed", lo, hi),
        previous_new=previous_new,
        canceled=events("billing.canceled", lo, hi),
        previous_canceled=previous_canceled,
        new_series=_daily(db, AuditEvent.created_at, [AuditEvent.action == "billing.subscribed"], q.start, q.end),
    )


def alerts_for(overdue: int, overdue_hours: int, jobs: JobStats) -> list[AnalyticsAlert]:
    out: list[AnalyticsAlert] = []
    if overdue:
        out.append(
            AnalyticsAlert(
                key="overdue_reviews",
                severity="critical",
                title="Overdue reviews",
                detail=f"{overdue} case{'s' if overdue != 1 else ''} waiting longer than {overdue_hours} hours.",
                count=overdue,
            )
        )
    if jobs.failed_24h:
        out.append(
            AnalyticsAlert(
                key="failed_jobs",
                severity="warning",
                title="Failed processing jobs",
                detail=f"{jobs.failed_24h} scan-analysis job{'s' if jobs.failed_24h != 1 else ''} failed in the last 24 hours.",
                count=jobs.failed_24h,
            )
        )
    if jobs.stale:
        out.append(
            AnalyticsAlert(
                key="stale_jobs",
                severity="warning",
                title="Stalled jobs",
                detail=f"{jobs.stale} job{'s' if jobs.stale != 1 else ''} stopped reporting progress and will be retried.",
                count=jobs.stale,
            )
        )
    backlog = jobs.queued + jobs.processing
    if backlog:
        out.append(
            AnalyticsAlert(
                key="processing_backlog",
                severity="info",
                title="Processing backlog",
                detail=f"{backlog} job{'s' if backlog != 1 else ''} currently waiting or running.",
                count=backlog,
            )
        )
    return out


# ── jobs and health ───────────────────────────────────────────────────────
def job_stats(db: Session, now: dt.datetime | None = None) -> JobStats:
    now = now or utcnow()
    day_ago = now - dt.timedelta(hours=24)
    live = or_(Scan.lease_until.is_(None), Scan.lease_until >= now)
    oldest = db.scalar(select(func.min(Scan.created_at)).where(Scan.status == ScanStatus.QUEUED))
    durations = db.execute(
        select(Scan.started_at, Scan.completed_at)
        .where(Scan.status == ScanStatus.COMPLETED, Scan.completed_at >= day_ago, Scan.started_at.is_not(None))
        .limit(5000)
    ).all()
    ms = [(c - s).total_seconds() * 1000 for s, c in durations if s and c]
    return JobStats(
        queued=_count(db, Scan, Scan.status == ScanStatus.QUEUED),
        processing=_count(db, Scan, Scan.status == ScanStatus.PROCESSING, live),
        stale=_count(db, Scan, Scan.status == ScanStatus.PROCESSING, Scan.lease_until < now),
        failed_24h=_count(db, Scan, Scan.status == ScanStatus.FAILED, Scan.updated_at >= day_ago),
        completed_24h=_count(db, Scan, Scan.status == ScanStatus.COMPLETED, Scan.completed_at >= day_ago),
        oldest_queued_seconds=round((now - oldest).total_seconds(), 1) if oldest else None,
        avg_duration_ms_24h=round(sum(ms) / len(ms), 1) if ms else None,
    )


def list_jobs(db: Session, status: str | None, limit: int, offset: int, now: dt.datetime | None = None) -> JobPage:
    now = now or utcnow()
    if status == "stale":
        cond: Any = and_(Scan.status == ScanStatus.PROCESSING, Scan.lease_until < now)
    elif status == "processing":
        cond = and_(Scan.status == ScanStatus.PROCESSING, or_(Scan.lease_until.is_(None), Scan.lease_until >= now))
    elif status in ("queued", "failed"):
        cond = Scan.status == ScanStatus(status)
    else:
        cond = Scan.status.in_([ScanStatus.QUEUED, ScanStatus.PROCESSING, ScanStatus.FAILED])
    total = _count(db, Scan, cond)
    rows = db.scalars(select(Scan).where(cond).order_by(Scan.created_at.desc()).limit(limit).offset(offset))
    items = []
    for s in rows:
        st: Any = "stale" if s.status is ScanStatus.PROCESSING and s.lease_until is not None and s.lease_until < now else s.status
        items.append(
            JobOut(
                id=s.id,
                source_type=s.source_type,
                status=st,
                attempts=s.attempts,
                created_at=s.created_at,
                started_at=s.started_at,
                error_code=s.error_code,
                age_seconds=round((now - s.created_at).total_seconds(), 1),
            )
        )
    return JobPage(items=items, total=total)


def system_health(db: Session) -> SystemHealthOut:
    settings = get_settings()
    now = utcnow()
    components: list[HealthComponent] = []

    t0 = time.perf_counter()
    try:
        db.execute(text("SELECT 1"))
        components.append(
            HealthComponent(
                key="database",
                name="Database",
                status="ok",
                detail="Responding to queries.",
                latency_ms=round((time.perf_counter() - t0) * 1000, 1),
            )
        )
        db_ok = True
    except Exception:  # noqa: BLE001
        components.append(HealthComponent(key="database", name="Database", status="down", detail="Not responding."))
        db_ok = False

    if settings.queue_backend == "celery":
        t0 = time.perf_counter()
        try:
            import redis

            redis.Redis.from_url(settings.celery_broker_url, socket_timeout=0.5, socket_connect_timeout=0.5).ping()
            components.append(
                HealthComponent(
                    key="queue",
                    name="Job queue (Redis)",
                    status="ok",
                    detail="Broker reachable.",
                    latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                )
            )
        except Exception:  # noqa: BLE001
            components.append(
                HealthComponent(key="queue", name="Job queue (Redis)", status="down", detail="Broker unreachable; new scans will wait.")
            )
    else:
        components.append(
            HealthComponent(key="queue", name="Job queue", status="ok", detail="In-process worker pool (development setting).")
        )

    if settings.storage_backend == "local":
        writable = os.path.isdir(settings.local_storage_dir) and os.access(settings.local_storage_dir, os.W_OK)
        components.append(
            HealthComponent(
                key="storage",
                name="Media storage",
                status="ok" if writable else "degraded",
                detail="Local directory writable." if writable else "Local storage directory is missing or read-only.",
            )
        )
    else:
        components.append(
            HealthComponent(key="storage", name="Media storage (S3)", status="not_monitored", detail="Not checked from the API.")
        )

    components.append(
        HealthComponent(
            key="analysis",
            name="Analysis engine",
            status="ok",
            detail="Demo engine: results are simulated." if settings.analysis_mode == "demo" else "Real detectors.",
        )
    )

    jobs = (
        job_stats(db, now)
        if db_ok
        else JobStats(queued=0, processing=0, stale=0, failed_24h=0, completed_24h=0, oldest_queued_seconds=None, avg_duration_ms_24h=None)
    )
    if not db_ok:
        overall = "down"
    elif any(c.status in ("down", "degraded") for c in components) or jobs.stale:
        overall = "degraded"
    else:
        overall = "operational"
    return SystemHealthOut(
        data_source="live",
        status=overall,  # type: ignore[arg-type]
        checked_at=now,
        components=components,
        uptime=UptimeOut(
            percent=None, window_days=30, note="Uptime is not tracked by this deployment. Connect an external monitor to report it."
        ),
        jobs=jobs,
    )


# ── activity feed ─────────────────────────────────────────────────────────
_FEED_ACTIONS: dict[str, str] = {
    "case.opened": "reviews",
    "case.assigned": "reviews",
    "case.resolved": "reviews",
    "case.reopened": "reviews",
    "billing.subscribed": "subscriptions",
    "billing.canceled": "subscriptions",
    "billing.resumed": "subscriptions",
    "auth.register": "accounts",
    "scan.deleted": "scans",
    "scan.exported": "scans",
    "scan.retried": "scans",
    "retention.purged": "system",
}
_RESOLUTION_LABELS = {
    "accurate": "Accurate",
    "missing_context": "Missing context",
    "misleading": "Misleading",
    "false": "False",
    "manipulated_media": "Manipulated media",
    "unverifiable": "Unverifiable",
}


def _plan_name(plan_id: Any) -> str:
    plan = billing.plan_by_id(str(plan_id)) if plan_id else None
    return plan["name"] if plan else "Paid"


def _describe(e: AuditEvent) -> tuple[str, str | None]:
    d = e.data or {}
    staff = e.actor is not None and e.actor.role in (Role.REVIEWER, Role.ADMIN)
    by = f"by {e.actor.display_name}" if staff and e.actor else None
    match e.action:
        case "case.opened":
            return "Fact-check requested", f"Priority {d.get('priority', 'normal')}"
        case "case.assigned":
            return "Case assigned to a reviewer", by
        case "case.resolved":
            label = _RESOLUTION_LABELS.get(str(d.get("resolution")), "Resolved")
            return "Case moved to Resolved", f"{label}" + (f" · {by}" if by else "")
        case "case.reopened":
            return "Case reopened", by
        case "billing.subscribed":
            return (
                f"New {_plan_name(d.get('plan'))} subscription activated",
                f"Billed {'yearly' if d.get('interval') == 'year' else 'monthly'} · demo billing",
            )
        case "billing.canceled":
            return f"{_plan_name(d.get('plan'))} subscription set to cancel", "Ends at the period end"
        case "billing.resumed":
            return f"{_plan_name(d.get('plan'))} subscription resumed", None
        case "auth.register":
            return "New account registered", None
        case "scan.deleted":
            return "Scan deleted by its owner", None
        case "scan.exported":
            return "Report exported", None
        case "scan.retried":
            return "Scan retried", None
        case "retention.purged":
            return "Retention purge ran", f"{d.get('deleted_scans', 0)} expired scans deleted"
    return e.action, None


def activity(db: Session, kind: str | None, order: str, limit: int, offset: int, days: int = 90) -> ActivityPage:
    """Audit events (individual) merged with daily scan roll-ups ('N scans completed')."""
    now = utcnow()
    actions = [a for a, k in _FEED_ACTIONS.items() if kind in (None, k)]
    since = now - dt.timedelta(days=days)
    desc = order != "asc"
    want = offset + limit

    items: list[ActivityItem] = []
    total = 0
    if actions:
        cond = and_(AuditEvent.action.in_(actions), AuditEvent.created_at >= since)
        total += _count(db, AuditEvent, cond)
        order_by = AuditEvent.created_at.desc() if desc else AuditEvent.created_at.asc()
        for e in db.scalars(select(AuditEvent).where(cond).order_by(order_by).limit(want)):
            title, ctx = _describe(e)
            entity_type: Any = e.entity_type if e.entity_type in ("scan", "case") else None
            items.append(
                ActivityItem(
                    id=str(e.id),
                    kind=_FEED_ACTIONS[e.action],
                    title=title,
                    context=ctx,
                    at=e.created_at,
                    entity_type=entity_type,
                    entity_id=e.entity_id if entity_type else None,
                )
            )  # type: ignore[arg-type]

    if kind in (None, "scans"):
        day = _day(db, Scan.completed_at).label("d")
        rows = db.execute(
            select(
                day,
                func.count(),
                func.coalesce(func.sum(case((Scan.status == ScanStatus.FAILED, 1), else_=0)), 0),
                func.max(Scan.completed_at),
            )
            .where(Scan.completed_at >= since, Scan.status.in_([ScanStatus.COMPLETED, ScanStatus.FAILED]))
            .group_by(day)
        ).all()
        total += len(rows)
        for d, n, n_failed, last in rows:
            done = int(n) - int(n_failed)
            iso = _as_date(d).isoformat()
            ctx = f"{int(n_failed)} failed" if n_failed else "No failures"
            items.append(
                ActivityItem(
                    id=f"rollup-{iso}",
                    kind="scans",
                    title=f"{done:,} scan{'s' if done != 1 else ''} completed",
                    context=ctx,
                    at=last,
                    entity_type="day",
                    entity_id=iso,
                )
            )

    items.sort(key=lambda i: i.at, reverse=desc)
    return ActivityPage(items=items[offset : offset + limit], total=total)


__all__ = ["MAX_DAYS", "AnalyticsQuery", "activity", "compute", "job_stats", "list_jobs", "previous_period", "system_health"]
