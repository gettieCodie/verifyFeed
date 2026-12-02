"""Public API schemas. These generate packages/contracts/openapi.json and the
TypeScript types consumed by the extension and dashboard."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from .models import AnalysisMode, Assessment, BillingInterval, CasePriority, CaseStatus, Resolution, Role, ScanStatus, SourceType


def _normalize_email(value: str) -> str:
    return value.strip().lower()


Email = Annotated[
    str,
    StringConstraints(max_length=254, pattern=r"^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$"),
    AfterValidator(_normalize_email),
]


class Model(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ── Auth ──────────────────────────────────────────────────────────────────
class UserRef(Model):
    id: uuid.UUID
    display_name: str


class UserOut(Model):
    id: uuid.UUID
    email: str
    display_name: str
    role: Role


class LoginRequest(BaseModel):
    email: Email
    password: str = Field(min_length=1, max_length=200)
    client: Literal["extension", "dashboard", "other"] = "other"


class RegisterRequest(BaseModel):
    email: Email
    password: str = Field(min_length=10, max_length=200)
    display_name: str = Field(min_length=1, max_length=120)
    client: Literal["extension", "dashboard", "other"] = "other"


class TokenResponse(BaseModel):
    token: str
    expires_at: dt.datetime
    user: UserOut


class QuotaOut(BaseModel):
    """Scan allowance for the current billing period (see /billing/subscription)."""

    enforced: bool
    limit: int
    used: int
    remaining: int
    plan_id: str
    period_end: dt.datetime


class MeOut(BaseModel):
    user: UserOut
    quota: QuotaOut


# ── Meta ──────────────────────────────────────────────────────────────────
class DetectorCapability(BaseModel):
    id: str
    name: str
    version: str
    simulated: bool
    supported: list[str]
    available: bool
    reason: str | None
    evaluated: bool


class Limits(BaseModel):
    max_upload_bytes: int
    max_text_chars: int
    accepted_mime_types: list[str]


class MetaOut(BaseModel):
    service: Literal["verifyfeed-api"] = "verifyfeed-api"
    version: str
    analysis_mode: AnalysisMode
    queue_backend: str
    storage_backend: str
    retention_days: int
    allow_registration: bool
    limits: Limits
    detectors: list[DetectorCapability]


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    database: bool
    analysis_mode: AnalysisMode


# ── Scans ─────────────────────────────────────────────────────────────────
class ScanCreate(BaseModel):
    source_type: SourceType
    source_url: str | None = Field(default=None, max_length=2048, description="Media URL to fetch (image/video/audio).")
    text: str | None = Field(default=None, max_length=20_000, description="Text or selected excerpt (text/page).")
    page_url: str | None = Field(default=None, max_length=2048)
    page_title: str | None = Field(default=None, max_length=500)
    client_ref: str | None = Field(default=None, max_length=64, description="Client idempotency key.")

    @model_validator(mode="after")
    def _requires(self) -> ScanCreate:
        if self.source_type in (SourceType.IMAGE, SourceType.VIDEO, SourceType.AUDIO) and not self.source_url:
            raise ValueError("source_url is required for media scans (or use the upload endpoint)")
        if self.source_type == SourceType.TEXT and not (self.text and self.text.strip()):
            raise ValueError("text is required for text scans")
        if self.source_type == SourceType.PAGE and not self.page_url:
            raise ValueError("page_url is required for page scans")
        return self


class ScanSummary(Model):
    id: uuid.UUID
    status: ScanStatus
    mode: AnalysisMode
    source_type: SourceType
    source_url: str | None
    page_url: str | None
    page_title: str | None
    text_excerpt: str | None
    original_filename: str | None
    assessment: Assessment | None
    score: float | None
    summary: str | None
    simulated: bool
    suggest_fact_check: bool
    error_code: str | None
    error_message: str | None
    case_id: uuid.UUID | None
    case_status: CaseStatus | None
    owner: UserRef
    created_at: dt.datetime
    updated_at: dt.datetime
    completed_at: dt.datetime | None
    thumbnail_url: str | None = Field(default=None, description="Signed preview URL for stored images.")


class EvidenceOut(Model):
    id: uuid.UUID
    detector_id: str
    kind: str
    label: str
    detail: str
    score: float | None
    simulated: bool
    contributes: bool
    data: dict[str, Any]
    artifact_url: str | None = None


class DetectorRunOut(Model):
    detector_id: str
    status: str
    name: str
    version: str
    model_id: str | None
    model_revision: str | None
    method: str
    limitations: str
    evaluation: dict[str, Any] | None
    message: str | None
    duration_ms: int
    simulated: bool


class CaseRef(Model):
    id: uuid.UUID
    status: CaseStatus
    priority: CasePriority
    resolution: Resolution | None
    resolution_note: str | None
    resolved_at: dt.datetime | None


class ScanDetail(ScanSummary):
    text: str | None
    uncertainty: str | None
    media_url: str | None
    media_mime: str | None
    media_sha256: str | None
    attempts: int
    expires_at: dt.datetime
    evidence: list[EvidenceOut]
    detectors: list[DetectorRunOut]
    case: CaseRef | None
    report_level: Literal["summary", "full"] = Field(
        default="full", description="'summary' when the viewer's plan does not include detailed reports; detector provenance is withheld."
    )


class ScanPage(BaseModel):
    items: list[ScanSummary]
    total: int
    limit: int
    offset: int


# ── Fact-check cases ──────────────────────────────────────────────────────
class CaseCreate(BaseModel):
    note: str | None = Field(default=None, max_length=2000)
    priority: CasePriority = CasePriority.NORMAL


class CaseAssign(BaseModel):
    assignee_id: uuid.UUID | None


class CaseResolve(BaseModel):
    resolution: Resolution
    note: str = Field(min_length=10, max_length=5000, description="Public rationale for the resolution.")


class CaseReopen(BaseModel):
    reason: str = Field(min_length=5, max_length=2000)


class CaseOut(Model):
    id: uuid.UUID
    scan_id: uuid.UUID
    status: CaseStatus
    priority: CasePriority
    requester: UserRef
    requester_note: str | None
    assignee: UserRef | None
    resolution: Resolution | None
    resolution_note: str | None
    resolved_by: UserRef | None
    created_at: dt.datetime
    updated_at: dt.datetime
    resolved_at: dt.datetime | None
    scan: ScanSummary


class CasePage(BaseModel):
    items: list[CaseOut]
    total: int
    counts: dict[str, int]


class AuditEventOut(Model):
    id: uuid.UUID
    actor: UserRef | None
    action: str
    entity_type: str
    entity_id: str
    data: dict[str, Any]
    created_at: dt.datetime


class CaseDetail(BaseModel):
    case: CaseOut
    scan: ScanDetail
    events: list[AuditEventOut]


class AuditPage(BaseModel):
    items: list[AuditEventOut]
    total: int


class PurgeResult(BaseModel):
    deleted_scans: int
    deleted_objects: int


# ── Billing (demonstration: no payment is collected) ──────────────────────
class PlanPrice(BaseModel):
    month: int | None
    year: int | None


class PlanEntitlements(BaseModel):
    scans_per_month: int
    history_days: int
    detailed_report: bool
    export: bool
    seats: int


class PlanOut(BaseModel):
    id: str
    name: str
    tagline: str
    price: PlanPrice
    contact_sales: bool
    highlight: bool
    features: list[str]
    entitlements: PlanEntitlements


class PlanCatalog(BaseModel):
    currency: str
    currency_symbol: str
    annual_discount_label: str
    default_plan: str
    plans: list[PlanOut]


class UsageOut(BaseModel):
    used: int
    limit: int
    remaining: int
    enforced: bool
    period_start: dt.datetime
    period_end: dt.datetime


class SubscriptionOut(BaseModel):
    plan: PlanOut
    status: Literal["free", "active", "canceling"]
    interval: BillingInterval | None
    current_period_start: dt.datetime
    current_period_end: dt.datetime
    cancel_at_period_end: bool
    usage: UsageOut
    billing_mode: Literal["demo"] = Field(default="demo", description="No payment is collected or processed.")


class CheckoutRequest(BaseModel):
    plan_id: str = Field(min_length=1, max_length=32)
    interval: BillingInterval = BillingInterval.MONTH


# ── Admin analytics ───────────────────────────────────────────────────────
# All figures are aggregates. Nothing here identifies an individual user.
AnalyticsInterval = Literal["day", "week", "month"]
AnalyticsSegment = Literal["all", "free", "paid", "staff"]
DetectionKey = Literal["ai_generation", "manipulation", "recycled_content", "claims_review", "inconclusive"]


class AnalyticsPeriod(BaseModel):
    start: dt.date
    end: dt.date = Field(description="Inclusive, UTC.")
    days: int


class AnalyticsFilters(BaseModel):
    source_type: SourceType | None = None
    status: ScanStatus | None = None
    segment: AnalyticsSegment = "all"


class CountKpi(BaseModel):
    value: int
    previous: int | None
    change_pct: float | None = Field(
        description="Relative change vs the comparison period, in percent. Null without a comparison or when the previous value is 0."
    )
    series: list[int] = Field(description="One value per day of the period.")


class PendingReviewsKpi(BaseModel):
    value: int = Field(description="Cases waiting for a reviewer now (status open). A snapshot, not limited to the period.")
    in_review: int
    overdue: int
    overdue_after_hours: int
    series: list[int] = Field(description="New fact-check requests per day of the period.")


class RateKpi(BaseModel):
    value: float | None = Field(description="0..1. Null when no scans finished in the period.")
    previous: float | None
    change_pp: float | None = Field(description="Change in percentage points vs the comparison period.")
    failed: int
    finished: int
    series: list[float | None]


class AnalyticsKpis(BaseModel):
    total_scans: CountKpi
    active_users: CountKpi
    pending_reviews: PendingReviewsKpi
    failure_rate: RateKpi


class ActivityPoint(BaseModel):
    start: dt.date
    scans: int
    previous: int | None


class TypeCount(BaseModel):
    source_type: SourceType
    count: int


class StatusCount(BaseModel):
    status: ScanStatus
    count: int


class AssessmentCount(BaseModel):
    assessment: Assessment
    count: int


class DetectionCategory(BaseModel):
    key: DetectionKey
    label: str
    count: int


class DetectionStats(BaseModel):
    completed: int = Field(description="Denominator: completed scans in the period. Categories overlap, so shares need not sum to 100%.")
    categories: list[DetectionCategory]


class ResolutionCount(BaseModel):
    resolution: Resolution
    count: int


class ReviewQueueStats(BaseModel):
    pending: int = Field(description="Open now (snapshot).")
    in_review: int = Field(description="In review now (snapshot).")
    resolved: int = Field(description="Resolved during the period.")
    requested: int = Field(description="Fact-checks requested during the period.")
    previous_resolved: int | None
    median_resolution_hours: float | None
    previous_median_resolution_hours: float | None
    resolutions: list[ResolutionCount]


class UserStats(BaseModel):
    total: int
    new: int
    previous_new: int | None
    active: int
    by_role: dict[str, int]
    by_segment: dict[str, int]
    new_series: list[int]


class PlanCount(BaseModel):
    plan_id: str
    name: str
    count: int


class SubscriptionStats(BaseModel):
    active_paid: int
    canceling: int
    by_plan: list[PlanCount]
    new: int
    previous_new: int | None
    canceled: int
    previous_canceled: int | None
    new_series: list[int]
    billing_mode: Literal["demo"] = "demo"


class AnalyticsAlert(BaseModel):
    key: Literal["overdue_reviews", "failed_jobs", "stale_jobs", "processing_backlog"]
    severity: Literal["critical", "warning", "info"]
    title: str
    detail: str
    count: int


class AnalyticsOut(BaseModel):
    data_source: Literal["live", "demo"] = Field(description="'demo' means a synthetic, clearly labelled dataset.")
    simulated_share: float = Field(description="Share of completed scans in the period produced by the simulated demo engine.")
    generated_at: dt.datetime
    period: AnalyticsPeriod
    comparison: AnalyticsPeriod | None
    interval: AnalyticsInterval
    filters: AnalyticsFilters
    definitions: dict[str, str]
    kpis: AnalyticsKpis
    activity: list[ActivityPoint]
    by_type: list[TypeCount]
    by_status: list[StatusCount]
    by_assessment: list[AssessmentCount]
    detection: DetectionStats
    review_queue: ReviewQueueStats
    users: UserStats
    subscriptions: SubscriptionStats
    alerts: list[AnalyticsAlert]


ActivityKind = Literal["scans", "reviews", "subscriptions", "accounts", "system"]


class ActivityItem(BaseModel):
    id: str
    kind: ActivityKind
    title: str
    context: str | None
    at: dt.datetime
    entity_type: Literal["scan", "case", "day"] | None = None
    entity_id: str | None = Field(default=None, description="Scan or case id, or an ISO date for daily roll-ups.")


class ActivityPage(BaseModel):
    items: list[ActivityItem]
    total: int


class HealthComponent(BaseModel):
    key: str
    name: str
    status: Literal["ok", "degraded", "down", "not_monitored"]
    detail: str
    latency_ms: float | None = None


class UptimeOut(BaseModel):
    percent: float | None
    window_days: int
    note: str


class JobStats(BaseModel):
    queued: int
    processing: int
    stale: int = Field(description="Processing jobs whose lease has expired.")
    failed_24h: int
    completed_24h: int
    oldest_queued_seconds: float | None
    avg_duration_ms_24h: float | None


class SystemHealthOut(BaseModel):
    data_source: Literal["live", "demo"]
    status: Literal["operational", "degraded", "down"]
    checked_at: dt.datetime
    components: list[HealthComponent]
    uptime: UptimeOut
    jobs: JobStats


class JobOut(BaseModel):
    id: uuid.UUID
    source_type: SourceType
    status: ScanStatus | Literal["stale"]
    attempts: int
    created_at: dt.datetime
    started_at: dt.datetime | None
    error_code: str | None
    age_seconds: float


class JobPage(BaseModel):
    items: list[JobOut]
    total: int
