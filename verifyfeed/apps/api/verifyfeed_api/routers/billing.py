"""Plans and subscriptions. DEMONSTRATION BILLING: checkout records the chosen
plan immediately; no payment details are requested, collected or processed."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from .. import audit, billing
from ..errors import ApiError
from ..models import Subscription, SubscriptionStatus, User, utcnow
from ..schemas import CheckoutRequest, PlanCatalog, PlanEntitlements, PlanOut, PlanPrice, SubscriptionOut, UsageOut
from ..security import DB, CurrentUser

router = APIRouter(prefix="/billing", tags=["billing"])


def plan_out(plan: dict[str, Any]) -> PlanOut:
    e = plan["entitlements"]
    return PlanOut(
        id=plan["id"],
        name=plan["name"],
        tagline=plan["tagline"],
        price=PlanPrice(month=plan["price"]["month"], year=plan["price"]["year"]),
        contact_sales=plan["contactSales"],
        highlight=plan["highlight"],
        features=list(plan["features"]),
        entitlements=PlanEntitlements(
            scans_per_month=e["scansPerMonth"],
            history_days=e["historyDays"],
            detailed_report=e["detailedReport"],
            export=e["export"],
            seats=e["seats"],
        ),
    )


def subscription_out(db, user: User) -> SubscriptionOut:
    eff = billing.effective(db, user)
    limit = int(eff.entitlements["scansPerMonth"])
    used = billing.scans_used(db, user, eff.period_start)
    sub = eff.subscription
    status = "free" if sub is None else ("canceling" if sub.cancel_at_period_end else "active")
    return SubscriptionOut(
        plan=plan_out(eff.plan),
        status=status,
        interval=sub.interval if sub else None,
        current_period_start=eff.period_start,
        current_period_end=eff.period_end,
        cancel_at_period_end=bool(sub and sub.cancel_at_period_end),
        usage=UsageOut(
            used=used,
            limit=limit,
            remaining=max(0, limit - used),
            enforced=billing.quota_enforced(user),
            period_start=eff.period_start,
            period_end=eff.period_end,
        ),
    )


@router.get("/plans", response_model=PlanCatalog)
def list_plans() -> PlanCatalog:
    cat = billing.catalog()
    return PlanCatalog(
        currency=cat["currency"],
        currency_symbol=cat["currencySymbol"],
        annual_discount_label=cat["annualDiscountLabel"],
        default_plan=cat["defaultPlan"],
        plans=[plan_out(p) for p in cat["plans"]],
    )


@router.get("/subscription", response_model=SubscriptionOut)
def get_subscription(user: CurrentUser, db: DB) -> SubscriptionOut:
    out = subscription_out(db, user)
    db.commit()  # persist any lazy period rollover
    return out


@router.post("/checkout", response_model=SubscriptionOut)
def checkout(body: CheckoutRequest, user: CurrentUser, db: DB) -> SubscriptionOut:
    plan = billing.plan_by_id(body.plan_id)
    if plan is None:
        raise ApiError(404, "unknown_plan", "That plan does not exist.")
    if plan["contactSales"]:
        raise ApiError(409, "contact_sales", f"The {plan['name']} plan is arranged with our team. Contact sales to set it up.")
    eff = billing.effective(db, user)
    sub = eff.subscription
    if plan["id"] == billing.default_plan()["id"]:
        # Downgrading to the free plan = cancel at the end of the paid period.
        if sub is None:
            raise ApiError(409, "already_on_plan", "You are already on this plan.")
        sub.cancel_at_period_end = True
        audit.record(db, user, "billing.canceled", "user", user.id, plan=sub.plan_id)
    else:
        if sub is not None and sub.plan_id == plan["id"] and sub.interval is body.interval and not sub.cancel_at_period_end:
            raise ApiError(409, "already_on_plan", "You are already on this plan.")
        now = utcnow()
        previous = sub.plan_id if sub else eff.plan["id"]
        if sub is None:
            sub = Subscription(user_id=user.id)
            db.add(sub)
        sub.plan_id = plan["id"]
        sub.interval = body.interval
        sub.status = SubscriptionStatus.ACTIVE
        sub.cancel_at_period_end = False
        sub.current_period_start = now
        sub.current_period_end = billing.add_months(now, billing.period_length(body.interval))
        audit.record(
            db,
            user,
            "billing.subscribed",
            "user",
            user.id,
            plan=plan["id"],
            interval=body.interval.value,
            previous=previous,
            payment="demo",
        )
    db.flush()
    out = subscription_out(db, user)
    db.commit()
    return out


@router.post("/cancel", response_model=SubscriptionOut)
def cancel(user: CurrentUser, db: DB) -> SubscriptionOut:
    sub = billing.effective(db, user).subscription
    if sub is None:
        raise ApiError(409, "no_subscription", "You are on the free plan; there is nothing to cancel.")
    if not sub.cancel_at_period_end:
        sub.cancel_at_period_end = True
        audit.record(db, user, "billing.canceled", "user", user.id, plan=sub.plan_id)
    out = subscription_out(db, user)
    db.commit()
    return out


@router.post("/resume", response_model=SubscriptionOut)
def resume(user: CurrentUser, db: DB) -> SubscriptionOut:
    sub = billing.effective(db, user).subscription
    if sub is None:
        raise ApiError(409, "no_subscription", "There is no subscription to resume.")
    if sub.cancel_at_period_end:
        sub.cancel_at_period_end = False
        audit.record(db, user, "billing.resumed", "user", user.id, plan=sub.plan_id)
    out = subscription_out(db, user)
    db.commit()
    return out
