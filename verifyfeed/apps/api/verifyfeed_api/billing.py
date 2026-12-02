"""Subscription plans, entitlements and usage.

Plans come from packages/contracts/plans.json, the same file the UIs and the
demo engine read. Billing is a DEMONSTRATION: checkout records a subscription
without collecting or processing any payment.

Entitlements are enforced here, on the server:
  * monthly scan allowance (submitters; staff are exempt),
  * retention of new scans (= the plan's history window),
  * report level (summary vs. full detector provenance),
  * report export.
"""

from __future__ import annotations

import calendar
import datetime as dt
import json
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import BillingInterval, Role, Scan, Subscription, SubscriptionStatus, User, utcnow

_DEFAULT_PATH = Path(__file__).resolve().parents[3] / "packages" / "contracts" / "plans.json"


def plans_path() -> Path:
    return Path(os.environ.get("PLANS_PATH") or _DEFAULT_PATH)


@lru_cache(maxsize=4)
def load_catalog(path: str | None = None) -> dict[str, Any]:
    with open(path or plans_path(), encoding="utf-8") as fh:
        return json.load(fh)


def catalog() -> dict[str, Any]:
    return load_catalog(str(plans_path()))


def plan_by_id(plan_id: str) -> dict[str, Any] | None:
    return next((p for p in catalog()["plans"] if p["id"] == plan_id), None)


def default_plan() -> dict[str, Any]:
    plan = plan_by_id(catalog()["defaultPlan"])
    assert plan is not None, "plans.json defaultPlan must exist"
    return plan


def is_staff(user: User) -> bool:
    return user.role in (Role.REVIEWER, Role.ADMIN)


def month_start(t: dt.datetime) -> dt.datetime:
    return t.astimezone(dt.UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def add_months(t: dt.datetime, months: int) -> dt.datetime:
    total = t.month - 1 + months
    year, month = t.year + total // 12, total % 12 + 1
    day = min(t.day, calendar.monthrange(year, month)[1])
    return t.replace(year=year, month=month, day=day)


def period_length(interval: BillingInterval) -> int:
    return 12 if interval is BillingInterval.YEAR else 1


@dataclass
class Effective:
    plan: dict[str, Any]
    subscription: Subscription | None
    period_start: dt.datetime
    period_end: dt.datetime

    @property
    def entitlements(self) -> dict[str, Any]:
        return self.plan["entitlements"]


def effective(db: Session, user: User, now: dt.datetime | None = None) -> Effective:
    """The plan in force for ``user`` now. Rolls billing periods forward lazily
    and ends canceled subscriptions at their period end."""
    now = now or utcnow()
    sub = db.scalar(select(Subscription).where(Subscription.user_id == user.id))
    if sub is not None and now >= sub.current_period_end:
        if sub.cancel_at_period_end or sub.status is SubscriptionStatus.CANCELED or plan_by_id(sub.plan_id) is None:
            db.delete(sub)
            db.flush()
            sub = None
        else:
            months = period_length(sub.interval)
            while sub.current_period_end <= now:
                sub.current_period_start = sub.current_period_end
                sub.current_period_end = add_months(sub.current_period_start, months)
            db.flush()
    if sub is not None:
        plan = plan_by_id(sub.plan_id) or default_plan()
        return Effective(plan, sub, sub.current_period_start, sub.current_period_end)
    start = month_start(now)
    return Effective(default_plan(), None, start, add_months(start, 1))


def scans_used(db: Session, user: User, since: dt.datetime) -> int:
    return db.scalar(select(func.count()).select_from(Scan).where(Scan.owner_id == user.id, Scan.created_at >= since)) or 0


def quota_enforced(user: User) -> bool:
    # Reviewers and admins work the queue; allowances apply to submitters.
    return not is_staff(user)


def detailed_reports(db: Session, user: User) -> bool:
    return is_staff(user) or bool(effective(db, user).entitlements["detailedReport"])


def can_export(db: Session, user: User) -> bool:
    return is_staff(user) or bool(effective(db, user).entitlements["export"])


def retention_days_for(db: Session, user: User, default_days: int) -> int:
    if is_staff(user):
        return default_days
    return int(effective(db, user).entitlements["historyDays"])
