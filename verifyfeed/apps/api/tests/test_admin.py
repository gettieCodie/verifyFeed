from __future__ import annotations

import datetime as dt
import uuid

from .conftest import create_user, login

ENDPOINTS = ["/api/v1/admin/analytics", "/api/v1/admin/activity", "/api/v1/admin/system-health", "/api/v1/admin/jobs"]


def _scan(client, headers, **body):
    res = client.post("/api/v1/scans", json=body, headers=headers)
    assert res.status_code in (200, 201, 202), res.text
    return res.json()["id"]


def _db():
    from verifyfeed_api.db import session_factory

    return session_factory()()


def _seed(client, users):
    """Three demo scans with known simulated evidence, plus one fact-check request."""
    portrait = _scan(client, users["submitter"], source_type="image", source_url="https://cdn.example.org/vf-demo-portrait.jpg")
    flood = _scan(client, users["submitter"], source_type="image", source_url="https://cdn.example.org/vf-demo-flood.jpg")
    quote = _scan(client, users["other"], source_type="text", text="demo-quote: a senator said it")
    case = client.post(f"/api/v1/scans/{quote}/fact-check", json={"note": "Real?"}, headers=users["other"]).json()
    return {"portrait": portrait, "flood": flood, "quote": quote, "case": case["id"]}


def test_admin_endpoints_require_admin_on_the_server(client, users):
    for url in ENDPOINTS:
        assert client.get(url).status_code == 401
        assert client.get(url, headers=users["submitter"]).status_code == 403
        assert client.get(url, headers=users["reviewer"]).status_code == 403
        assert client.get(url, headers=users["admin"]).status_code == 200


def test_analytics_figures_reconcile(client, users):
    _seed(client, users)
    a = client.get("/api/v1/admin/analytics?start=" + dt.date.today().isoformat(), headers=users["admin"]).json()
    k = a["kpis"]
    assert a["data_source"] == "live" and a["simulated_share"] == 1.0
    assert k["total_scans"]["value"] == 3
    assert sum(k["total_scans"]["series"]) == 3
    assert sum(p["scans"] for p in a["activity"]) == 3
    assert sum(t["count"] for t in a["by_type"]) == 3
    assert {t["source_type"]: t["count"] for t in a["by_type"]}["image"] == 2
    assert k["active_users"]["value"] == 2
    assert k["failure_rate"]["value"] == 0 and k["failure_rate"]["finished"] == 3

    det = a["detection"]
    cats = {c["key"]: c["count"] for c in det["categories"]}
    assert det["completed"] == 3
    # portrait: generation classifier 0.91 and a highlight artifact 0.74; flood: dated caption on
    # an image + inconclusive; quote: attributable claim in text + inconclusive. Categories overlap.
    assert cats == {"ai_generation": 1, "manipulation": 1, "recycled_content": 1, "claims_review": 1, "inconclusive": 2}
    assert sum(cats.values()) > det["completed"]

    q = a["review_queue"]
    assert (q["pending"], q["in_review"], q["resolved"], q["requested"]) == (1, 0, 0, 1)
    assert k["pending_reviews"]["value"] == 1 and k["pending_reviews"]["overdue"] == 0
    assert a["users"]["by_segment"] == {"free": 2, "paid": 0, "staff": 2}
    assert "overlap" in a["definitions"]["detection"] or "more than 100%" in a["definitions"]["detection"]


def test_analytics_filters(client, users):
    _seed(client, users)
    today = dt.date.today().isoformat()
    base = f"/api/v1/admin/analytics?start={today}"
    text = client.get(base + "&source_type=text", headers=users["admin"]).json()
    assert text["kpis"]["total_scans"]["value"] == 1 and text["review_queue"]["pending"] == 1
    image = client.get(base + "&source_type=image", headers=users["admin"]).json()
    assert image["kpis"]["total_scans"]["value"] == 2 and image["review_queue"]["pending"] == 0
    assert client.get(base + "&segment=staff", headers=users["admin"]).json()["kpis"]["total_scans"]["value"] == 0
    assert client.get(base + "&segment=free", headers=users["admin"]).json()["kpis"]["total_scans"]["value"] == 3

    # Upgrading moves the account into the paid segment.
    assert client.post("/api/v1/billing/checkout", json={"plan_id": "pro"}, headers=users["submitter"]).status_code == 200
    paid = client.get(base + "&segment=paid", headers=users["admin"]).json()
    assert paid["kpis"]["total_scans"]["value"] == 2
    assert paid["subscriptions"]["active_paid"] == 1 and paid["subscriptions"]["new"] == 1
    assert {p["plan_id"]: p["count"] for p in paid["subscriptions"]["by_plan"]}["pro"] == 1

    assert client.get(base + "&status=failed", headers=users["admin"]).json()["kpis"]["total_scans"]["value"] == 0


def test_invalid_ranges_are_rejected(client, users):
    today = dt.date.today()
    h = users["admin"]
    assert client.get(f"/api/v1/admin/analytics?start={today}&end={today - dt.timedelta(days=1)}", headers=h).status_code == 422
    assert client.get(f"/api/v1/admin/analytics?end={today + dt.timedelta(days=1)}", headers=h).status_code == 422
    assert client.get(f"/api/v1/admin/analytics?start={today - dt.timedelta(days=400)}", headers=h).status_code == 422


def test_failure_rate_comparison_and_weekly_buckets(client, users):
    from verifyfeed_api.models import AnalysisMode, Scan, ScanStatus, SourceType, User

    _seed(client, users)
    today = dt.date.today()
    now = dt.datetime.now(dt.UTC)
    with _db() as db:
        owner = db.query(User).filter_by(email="submitter@verifyfeed.test").one()
        db.add(
            Scan(
                owner_id=owner.id,
                mode=AnalysisMode.DEMO,
                source_type=SourceType.IMAGE,
                status=ScanStatus.FAILED,
                error_code="fetch_failed",
                expires_at=now + dt.timedelta(days=30),
            )
        )
        # Two scans in the previous 7-day window, one of them failed.
        old = now - dt.timedelta(days=9)
        for status in (ScanStatus.COMPLETED, ScanStatus.FAILED):
            db.add(
                Scan(
                    owner_id=owner.id,
                    mode=AnalysisMode.DEMO,
                    source_type=SourceType.TEXT,
                    status=status,
                    created_at=old,
                    updated_at=old,
                    expires_at=now + dt.timedelta(days=30),
                )
            )
        db.commit()

    start = today - dt.timedelta(days=6)
    a = client.get(f"/api/v1/admin/analytics?start={start}&interval=week", headers=users["admin"]).json()
    fr = a["kpis"]["failure_rate"]
    assert (fr["failed"], fr["finished"]) == (1, 4) and fr["value"] == 0.25
    assert fr["previous"] == 0.5 and fr["change_pp"] == -25.0
    total = a["kpis"]["total_scans"]
    assert (total["value"], total["previous"]) == (4, 2) and total["change_pct"] == 100.0
    assert a["comparison"]["end"] == (start - dt.timedelta(days=1)).isoformat()
    assert sum(p["scans"] for p in a["activity"]) == 4 and sum(p["previous"] for p in a["activity"]) == 2
    assert all(dt.date.fromisoformat(p["start"]).weekday() == 0 or p["start"] == start.isoformat() for p in a["activity"])
    assert any(al["key"] == "failed_jobs" and al["count"] == 1 for al in a["alerts"])

    none = client.get(f"/api/v1/admin/analytics?start={start}&compare=none", headers=users["admin"]).json()
    assert none["comparison"] is None and none["kpis"]["total_scans"]["change_pct"] is None


def test_review_backlog_is_separate_from_resolved_and_overdue_alerts(client, users):
    from verifyfeed_api.models import FactCheckCase

    seeded = _seed(client, users)
    with _db() as db:
        case = db.get(FactCheckCase, uuid.UUID(seeded["case"]))
        case.created_at = dt.datetime.now(dt.UTC) - dt.timedelta(hours=60)
        db.commit()
    a = client.get("/api/v1/admin/analytics", headers=users["admin"]).json()
    assert a["kpis"]["pending_reviews"]["overdue"] == 1
    alert = next(al for al in a["alerts"] if al["key"] == "overdue_reviews")
    assert alert["severity"] == "critical" and "48 hours" in alert["detail"]

    reviewer_id = client.get("/api/v1/auth/me", headers=users["reviewer"]).json()["user"]["id"]
    client.post(f"/api/v1/cases/{seeded['case']}/assign", json={"assignee_id": reviewer_id}, headers=users["reviewer"])
    client.post(
        f"/api/v1/cases/{seeded['case']}/resolve",
        json={"resolution": "unverifiable", "note": "No primary source could be located."},
        headers=users["reviewer"],
    )
    a = client.get("/api/v1/admin/analytics", headers=users["admin"]).json()
    q = a["review_queue"]
    assert (q["pending"], q["in_review"], q["resolved"]) == (0, 0, 1)
    assert a["kpis"]["pending_reviews"]["value"] == 0 and a["kpis"]["pending_reviews"]["overdue"] == 0
    assert q["median_resolution_hours"] is not None and q["median_resolution_hours"] >= 59
    assert q["resolutions"] == [{"resolution": "unverifiable", "count": 1}]
    assert not any(al["key"] == "overdue_reviews" for al in a["alerts"])


def test_activity_feed_rolls_up_scans_and_hides_personal_data(client, users):
    seeded = _seed(client, users)
    client.post("/api/v1/billing/checkout", json={"plan_id": "pro", "interval": "year"}, headers=users["submitter"])
    page = client.get("/api/v1/admin/activity", headers=users["admin"]).json()
    titles = [i["title"] for i in page["items"]]
    assert "3 scans completed" in titles
    assert "Fact-check requested" in titles
    assert "New Pro subscription activated" in titles
    blob = str(page)
    assert "@verifyfeed.test" not in blob and "Submitter" not in blob and "Other" not in blob
    case_item = next(i for i in page["items"] if i["title"] == "Fact-check requested")
    assert case_item["entity_type"] == "case" and case_item["entity_id"] == seeded["case"]

    reviews = client.get("/api/v1/admin/activity?kind=reviews", headers=users["admin"]).json()
    assert reviews["items"] and all(i["kind"] == "reviews" for i in reviews["items"])
    asc = client.get("/api/v1/admin/activity?order=asc", headers=users["admin"]).json()["items"]
    assert [i["at"] for i in asc] == sorted(i["at"] for i in asc)


def test_system_health_and_jobs(client, users):
    from verifyfeed_api.models import AnalysisMode, Scan, ScanStatus, SourceType, User

    now = dt.datetime.now(dt.UTC)
    with _db() as db:
        owner = db.query(User).filter_by(email="submitter@verifyfeed.test").one()
        db.add(
            Scan(
                owner_id=owner.id,
                mode=AnalysisMode.DEMO,
                source_type=SourceType.IMAGE,
                status=ScanStatus.QUEUED,
                expires_at=now + dt.timedelta(days=30),
            )
        )
        db.add(
            Scan(
                owner_id=owner.id,
                mode=AnalysisMode.DEMO,
                source_type=SourceType.VIDEO,
                status=ScanStatus.PROCESSING,
                lease_until=now - dt.timedelta(minutes=5),
                expires_at=now + dt.timedelta(days=30),
            )
        )
        db.commit()
    h = client.get("/api/v1/admin/system-health", headers=users["admin"]).json()
    assert h["data_source"] == "live" and h["uptime"]["percent"] is None
    assert {c["key"] for c in h["components"]} >= {"database", "queue", "storage", "analysis"}
    assert h["jobs"]["queued"] == 1 and h["jobs"]["stale"] == 1 and h["status"] == "degraded"

    jobs = client.get("/api/v1/admin/jobs?status=stale", headers=users["admin"]).json()
    assert jobs["total"] == 1 and jobs["items"][0]["status"] == "stale"
    assert "owner" not in jobs["items"][0]
    alerts = client.get("/api/v1/admin/analytics", headers=users["admin"]).json()["alerts"]
    assert {a["key"] for a in alerts} >= {"stale_jobs", "processing_backlog"}


def test_overdue_threshold_is_configurable(make_client):
    client = make_client(REVIEW_OVERDUE_HOURS="1")
    create_user("admin@verifyfeed.test", "admin")
    h = login(client, "admin@verifyfeed.test")
    a = client.get("/api/v1/admin/analytics", headers=h).json()
    assert a["kpis"]["pending_reviews"]["overdue_after_hours"] == 1
