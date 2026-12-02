from __future__ import annotations

import io
import uuid

import httpx
import pytest
from PIL import Image

from .conftest import create_user, login


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), (10, 200, 90)).save(buf, "PNG")
    return buf.getvalue()


# ── auth ──────────────────────────────────────────────────────────────────
def test_login_me_logout(client, users):
    me = client.get("/api/v1/auth/me", headers=users["reviewer"]).json()
    assert me["user"]["role"] == "reviewer"
    assert client.post("/api/v1/auth/logout", headers=users["reviewer"]).status_code == 204
    res = client.get("/api/v1/auth/me", headers=users["reviewer"])
    assert res.status_code == 401 and res.json()["error"]["code"] == "invalid_token"


def test_bad_password_and_missing_token(client, users):
    res = client.post("/api/v1/auth/login", json={"email": "reviewer@verifyfeed.test", "password": "nope"})
    assert res.status_code == 401 and res.json()["error"]["code"] == "invalid_credentials"
    assert client.get("/api/v1/scans").status_code == 401


def test_register_is_always_submitter(client):
    res = client.post(
        "/api/v1/auth/register",
        json={"email": "New@Example.org", "password": "long-enough-pw", "display_name": "New", "role": "admin"},
    )
    assert res.status_code == 201
    assert res.json()["user"]["role"] == "submitter"
    assert res.json()["user"]["email"] == "new@example.org"


# ── scans (demo mode) ─────────────────────────────────────────────────────
def test_demo_scan_lifecycle(client, users):
    res = client.post(
        "/api/v1/scans",
        json={"source_type": "image", "source_url": "https://cdn.example.org/vf-demo-portrait.svg", "page_url": "https://example.org/feed"},
        headers=users["submitter"],
    )
    assert res.status_code == 202, res.text
    scan_id = res.json()["id"]
    detail = client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).json()
    assert detail["status"] == "completed"
    assert detail["mode"] == "demo" and detail["simulated"] is True
    assert detail["assessment"] == "signals_detected"
    assert detail["evidence"] and all(ev["simulated"] for ev in detail["evidence"])
    assert detail["thumbnail_url"] is None  # nothing stored for URL scans in demo mode
    full = client.get(f"/api/v1/scans/{scan_id}", headers=users["reviewer"]).json()
    assert full["detectors"][0]["detector_id"] == "demo.scenario"

    page = client.get("/api/v1/scans", headers=users["submitter"]).json()
    assert page["total"] == 1 and page["items"][0]["id"] == scan_id


def test_client_ref_is_idempotent(client, users):
    body = {"source_type": "text", "text": "demo-quote: a claim", "client_ref": "abc-123"}
    a = client.post("/api/v1/scans", json=body, headers=users["submitter"]).json()
    b = client.post("/api/v1/scans", json=body, headers=users["submitter"]).json()
    assert a["id"] == b["id"]


def test_scan_validation(client, users):
    res = client.post("/api/v1/scans", json={"source_type": "image"}, headers=users["submitter"])
    assert res.status_code == 422 and res.json()["error"]["code"] == "validation_error"
    res = client.post("/api/v1/scans", json={"source_type": "image", "source_url": "file:///etc/passwd"}, headers=users["submitter"])
    assert res.status_code == 422


def test_scan_privacy(client, users):
    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "hello"}, headers=users["submitter"]).json()["id"]
    assert client.get(f"/api/v1/scans/{scan_id}", headers=users["other"]).status_code == 404
    assert client.get(f"/api/v1/scans/{scan_id}", headers=users["reviewer"]).status_code == 200
    assert client.get("/api/v1/scans?scope=all", headers=users["other"]).status_code == 403
    assert client.delete(f"/api/v1/scans/{scan_id}", headers=users["reviewer"]).status_code == 403
    assert client.delete(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).status_code == 204
    assert client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).status_code == 404


def test_upload_validation_and_signed_media(client, users):
    bad = client.post("/api/v1/scans/upload", files={"file": ("x.png", b"not really a png", "image/png")}, headers=users["submitter"])
    assert bad.status_code == 415
    ok = client.post("/api/v1/scans/upload", files={"file": ("vf-demo-harbor.png", _png(), "image/png")}, headers=users["submitter"])
    assert ok.status_code == 202, ok.text
    detail = ok.json()
    assert detail["source_type"] == "image" and detail["media_url"]
    scan = client.get(f"/api/v1/scans/{detail['id']}", headers=users["submitter"]).json()
    assert scan["assessment"] == "no_signals_found"  # vf-demo-harbor scenario
    media = client.get(scan["media_url"].replace("http://testserver", ""))
    assert media.status_code == 200 and media.content.startswith(b"\x89PNG")
    tampered = scan["media_url"].replace("http://testserver", "").replace("sig=", "sig=0")
    assert client.get(tampered).status_code == 403


def test_upload_size_limit(make_client):
    client = make_client(MAX_UPLOAD_BYTES="100")
    create_user("s@verifyfeed.test", "submitter")
    res = client.post(
        "/api/v1/scans/upload", files={"file": ("a.png", _png() + b"0" * 200, "image/png")}, headers=login(client, "s@verifyfeed.test")
    )
    assert res.status_code == 413


# ── fact-check workflow ───────────────────────────────────────────────────
def test_fact_check_workflow_and_audit(client, users):
    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "demo-quote said X"}, headers=users["submitter"]).json()[
        "id"
    ]
    res = client.post(f"/api/v1/scans/{scan_id}/fact-check", json={"note": "Is this real?", "priority": "high"}, headers=users["submitter"])
    assert res.status_code == 201
    case = res.json()
    assert case["priority"] == "normal"  # submitters cannot set priority
    again = client.post(f"/api/v1/scans/{scan_id}/fact-check", json={}, headers=users["submitter"])
    assert again.status_code == 200 and again.json()["id"] == case["id"]

    assert client.get("/api/v1/cases", headers=users["submitter"]).status_code == 403
    queue = client.get("/api/v1/cases?status=open", headers=users["reviewer"]).json()
    assert queue["total"] == 1 and queue["counts"]["open"] == 1

    reviewer_id = client.get("/api/v1/auth/me", headers=users["reviewer"]).json()["user"]["id"]
    assigned = client.post(f"/api/v1/cases/{case['id']}/assign", json={"assignee_id": reviewer_id}, headers=users["reviewer"]).json()
    assert assigned["case"]["status"] == "in_review"

    short = client.post(f"/api/v1/cases/{case['id']}/resolve", json={"resolution": "false", "note": "no"}, headers=users["reviewer"])
    assert short.status_code == 422
    resolved = client.post(
        f"/api/v1/cases/{case['id']}/resolve",
        json={"resolution": "unverifiable", "note": "No primary source for the quote could be located."},
        headers=users["reviewer"],
    ).json()
    assert resolved["case"]["status"] == "resolved" and resolved["case"]["resolution"] == "unverifiable"
    assert (
        client.post(
            f"/api/v1/cases/{case['id']}/resolve", json={"resolution": "false", "note": "changing my mind"}, headers=users["reviewer"]
        ).status_code
        == 409
    )

    # Submitter sees the resolution on their scan.
    scan = client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).json()
    assert scan["case"]["resolution"] == "unverifiable"

    reopened = client.post(f"/api/v1/cases/{case['id']}/reopen", json={"reason": "New evidence surfaced"}, headers=users["reviewer"]).json()
    assert reopened["case"]["status"] == "in_review" and reopened["case"]["resolution"] is None
    actions = [e["action"] for e in reopened["events"]]
    assert actions == ["scan.created", "case.opened", "case.assigned", "case.resolved", "case.reopened"]

    assert client.get("/api/v1/audit", headers=users["reviewer"]).status_code == 403
    assert client.get("/api/v1/audit", headers=users["admin"]).json()["total"] >= 5


def test_reviewer_cannot_assign_others(client, users):
    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "x"}, headers=users["submitter"]).json()["id"]
    case_id = client.post(f"/api/v1/scans/{scan_id}/fact-check", json={}, headers=users["submitter"]).json()["id"]
    admin_id = client.get("/api/v1/auth/me", headers=users["admin"]).json()["user"]["id"]
    res = client.post(f"/api/v1/cases/{case_id}/assign", json={"assignee_id": admin_id}, headers=users["reviewer"])
    assert res.status_code == 403
    res = client.post(f"/api/v1/cases/{case_id}/assign", json={"assignee_id": str(uuid.uuid4())}, headers=users["admin"])
    assert res.status_code == 422


# ── real mode ─────────────────────────────────────────────────────────────
def test_real_mode_upload_runs_real_detectors(make_client, monkeypatch):
    monkeypatch.delenv("HF_IMAGE_MODEL_ID", raising=False)
    client = make_client(ANALYSIS_MODE="real")
    create_user("s@verifyfeed.test", "submitter")
    headers = login(client, "s@verifyfeed.test")
    client.post("/api/v1/billing/checkout", json={"plan_id": "pro"}, headers=headers)  # full report
    res = client.post("/api/v1/scans/upload", files={"file": ("photo.png", _png(), "image/png")}, headers=headers)
    scan = client.get(f"/api/v1/scans/{res.json()['id']}", headers=headers).json()
    assert scan["mode"] == "real" and scan["simulated"] is False
    assert scan["thumbnail_url"] and scan["thumbnail_url"] == scan["media_url"]
    assert scan["assessment"] == "insufficient_evidence"
    statuses = {d["detector_id"]: d["status"] for d in scan["detectors"]}
    assert statuses["image.metadata"] == "completed"
    assert statuses["image.hf_classifier"] == "unavailable"
    ela = next(e for e in scan["evidence"] if e["detector_id"] == "image.ela")
    assert ela["artifact_url"] and not ela["simulated"]


def test_real_mode_blocks_private_urls(make_client):
    client = make_client(ANALYSIS_MODE="real")
    create_user("s@verifyfeed.test", "submitter")
    headers = login(client, "s@verifyfeed.test")
    for url in [
        "http://127.0.0.1/a.png",
        "http://169.254.169.254/latest/meta-data",
        "http://localhost:8000/x.png",
        "http://10.0.0.5/a.jpg",
    ]:
        res = client.post("/api/v1/scans", json={"source_type": "image", "source_url": url}, headers=headers)
        assert res.status_code == 422, url
        assert res.json()["error"]["code"] in ("blocked_url", "invalid_url")


def test_real_mode_fetch_failure_is_explicit(make_client, monkeypatch):
    from verifyfeed_api import urlsafety, worker

    urlsafety.set_resolver(lambda host, port: ["93.184.215.14"])
    try:
        client = make_client(ANALYSIS_MODE="real")
        create_user("s@verifyfeed.test", "submitter")
        headers = login(client, "s@verifyfeed.test")

        def not_found(url, max_bytes, timeout):
            raise urlsafety.FetchError("fetch_failed", "Source server returned HTTP 404.", transient=False)

        monkeypatch.setattr(worker, "safe_fetch", not_found)
        res = client.post("/api/v1/scans", json={"source_type": "image", "source_url": "https://img.example.org/a.jpg"}, headers=headers)
        scan = client.get(f"/api/v1/scans/{res.json()['id']}", headers=headers).json()
        assert scan["status"] == "failed" and scan["error_code"] == "fetch_failed"
        assert scan["assessment"] is None and scan["evidence"] == []  # no simulated substitute
    finally:
        urlsafety.set_resolver(None)


def test_transient_failures_retry_then_fail(make_client, monkeypatch):
    from verifyfeed_api import urlsafety, worker

    urlsafety.set_resolver(lambda host, port: ["93.184.215.14"])
    calls = {"n": 0}

    def flaky(url, max_bytes, timeout):
        calls["n"] += 1
        raise urlsafety.FetchError("fetch_timeout", "Timed out fetching the source.", transient=True)

    monkeypatch.setattr(worker, "safe_fetch", flaky)
    monkeypatch.setattr("verifyfeed_api.queue.time.sleep", lambda s: None)
    try:
        client = make_client(ANALYSIS_MODE="real", MAX_ATTEMPTS="3")
        create_user("s@verifyfeed.test", "submitter")
        headers = login(client, "s@verifyfeed.test")
        res = client.post("/api/v1/scans", json={"source_type": "image", "source_url": "https://img.example.org/a.jpg"}, headers=headers)
        scan = client.get(f"/api/v1/scans/{res.json()['id']}", headers=headers).json()
        assert calls["n"] == 3
        assert scan["status"] == "failed" and scan["attempts"] == 3 and "gave up" in scan["error_message"]
        retried = client.post(f"/api/v1/scans/{scan['id']}/retry", headers=headers)
        assert retried.status_code == 202
    finally:
        urlsafety.set_resolver(None)


def _small_plans(tmp_path, monkeypatch, scans: int = 2):
    """A plans file with a tiny free allowance, to exercise enforcement."""
    import json

    from verifyfeed_api import billing

    data = json.loads(billing._DEFAULT_PATH.read_text(encoding="utf-8"))
    data["plans"][0]["entitlements"]["scansPerMonth"] = scans
    path = tmp_path / "plans.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setenv("PLANS_PATH", str(path))


def test_plan_quota_enforced_for_submitters(make_client, tmp_path, monkeypatch):
    _small_plans(tmp_path, monkeypatch)
    client = make_client(ANALYSIS_MODE="real")
    create_user("s@verifyfeed.test", "submitter")
    create_user("r@verifyfeed.test", "reviewer")
    headers = login(client, "s@verifyfeed.test")
    for _ in range(2):
        assert client.post("/api/v1/scans", json={"source_type": "text", "text": "a"}, headers=headers).status_code == 202
    res = client.post("/api/v1/scans", json={"source_type": "text", "text": "a"}, headers=headers)
    assert res.status_code == 429 and res.json()["error"]["code"] == "quota_exceeded"
    assert int(res.headers["Retry-After"]) > 0
    quota = client.get("/api/v1/auth/me", headers=headers).json()["quota"]
    assert quota == quota | {"enforced": True, "limit": 2, "used": 2, "remaining": 0, "plan_id": "free"}
    # Upgrading raises the allowance immediately (demo checkout, no payment).
    sub = client.post("/api/v1/billing/checkout", json={"plan_id": "pro", "interval": "month"}, headers=headers)
    assert sub.status_code == 200, sub.text
    assert sub.json()["plan"]["id"] == "pro" and sub.json()["billing_mode"] == "demo"
    assert client.post("/api/v1/scans", json={"source_type": "text", "text": "a"}, headers=headers).status_code == 202
    # Staff are exempt from allowances.
    staff = login(client, "r@verifyfeed.test")
    for _ in range(3):
        assert client.post("/api/v1/scans", json={"source_type": "text", "text": "a"}, headers=staff).status_code == 202


def test_billing_plans_checkout_cancel_resume_and_audit(client, users):
    plans = client.get("/api/v1/billing/plans").json()
    assert [p["id"] for p in plans["plans"]] == ["free", "pro", "team"]
    assert plans["currency"] == "PHP"

    sub = client.get("/api/v1/billing/subscription", headers=users["submitter"]).json()
    assert sub["status"] == "free" and sub["plan"]["id"] == "free" and sub["usage"]["enforced"] is True

    # Team is arranged with sales; unknown plans 404.
    assert (
        client.post("/api/v1/billing/checkout", json={"plan_id": "team"}, headers=users["submitter"]).json()["error"]["code"]
        == "contact_sales"
    )
    assert client.post("/api/v1/billing/checkout", json={"plan_id": "gold"}, headers=users["submitter"]).status_code == 404
    assert client.post("/api/v1/billing/cancel", headers=users["submitter"]).status_code == 409

    sub = client.post("/api/v1/billing/checkout", json={"plan_id": "pro", "interval": "year"}, headers=users["submitter"]).json()
    assert sub["status"] == "active" and sub["interval"] == "year"
    assert (
        client.post("/api/v1/billing/checkout", json={"plan_id": "pro", "interval": "year"}, headers=users["submitter"]).status_code == 409
    )
    sub = client.post("/api/v1/billing/cancel", headers=users["submitter"]).json()
    assert sub["status"] == "canceling" and sub["plan"]["id"] == "pro"  # keeps Pro until the period ends
    sub = client.post("/api/v1/billing/resume", headers=users["submitter"]).json()
    assert sub["status"] == "active"

    # Other users are unaffected.
    assert client.get("/api/v1/billing/subscription", headers=users["other"]).json()["plan"]["id"] == "free"
    actions = [e["action"] for e in client.get("/api/v1/audit", headers=users["admin"]).json()["items"]]
    assert {"billing.subscribed", "billing.canceled", "billing.resumed"} <= set(actions)


def test_canceled_subscription_ends_at_period_end(client, users):
    import datetime as dt

    from verifyfeed_api import billing
    from verifyfeed_api.db import session_factory
    from verifyfeed_api.models import User

    client.post("/api/v1/billing/checkout", json={"plan_id": "pro"}, headers=users["submitter"])
    client.post("/api/v1/billing/cancel", headers=users["submitter"])
    with session_factory()() as db:
        user = db.query(User).filter_by(email="submitter@verifyfeed.test").one()
        later = billing.effective(db, user).period_end + dt.timedelta(minutes=1)
        assert billing.effective(db, user, now=later).plan["id"] == "free"


def test_active_subscription_rolls_over():
    import datetime as dt

    from verifyfeed_api import billing

    jan31 = dt.datetime(2026, 1, 31, 12, tzinfo=dt.UTC)
    assert billing.add_months(jan31, 1) == dt.datetime(2026, 2, 28, 12, tzinfo=dt.UTC)
    assert billing.add_months(jan31, 12) == dt.datetime(2027, 1, 31, 12, tzinfo=dt.UTC)
    assert billing.month_start(jan31) == dt.datetime(2026, 1, 1, tzinfo=dt.UTC)


def test_report_level_and_export_follow_the_plan(client, users):
    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "demo-quote claim"}, headers=users["submitter"]).json()[
        "id"
    ]
    detail = client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).json()
    assert detail["report_level"] == "summary" and detail["detectors"] == [] and detail["evidence"]
    res = client.get(f"/api/v1/scans/{scan_id}/export", headers=users["submitter"])
    assert res.status_code == 402 and res.json()["error"]["code"] == "plan_required"
    # Reviewers always get the full report.
    assert client.get(f"/api/v1/scans/{scan_id}", headers=users["reviewer"]).json()["report_level"] == "full"

    client.post("/api/v1/billing/checkout", json={"plan_id": "pro"}, headers=users["submitter"])
    detail = client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).json()
    assert detail["report_level"] == "full" and detail["detectors"]
    res = client.get(f"/api/v1/scans/{scan_id}/export", headers=users["submitter"])
    assert res.status_code == 200 and "attachment" in res.headers["content-disposition"]
    assert res.json()["id"] == scan_id


def test_scan_search_and_type_filter(client, users):
    h = users["submitter"]
    client.post("/api/v1/scans", json={"source_type": "text", "text": "The bridge collapsed"}, headers=h)
    client.post("/api/v1/scans", json={"source_type": "image", "source_url": "https://img.example.org/harbor.jpg"}, headers=h)
    assert client.get("/api/v1/scans", params={"q": "BRIDGE"}, headers=h).json()["total"] == 1
    assert client.get("/api/v1/scans", params={"source_type": "image"}, headers=h).json()["total"] == 1
    assert client.get("/api/v1/scans", params={"q": "nothing-matches"}, headers=h).json()["total"] == 0


def test_claim_is_exclusive(client, users):
    from verifyfeed_api.db import session_factory
    from verifyfeed_api.models import Scan, ScanStatus
    from verifyfeed_api.worker import claim, process_scan

    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "x"}, headers=users["submitter"]).json()["id"]
    with session_factory()() as db:
        scan = db.get(Scan, uuid.UUID(scan_id))
        assert scan.status is ScanStatus.COMPLETED
        assert claim(db, scan.id) is False  # completed scans are never re-claimed
    assert process_scan(scan_id).status == "skipped"


# ── system ────────────────────────────────────────────────────────────────
def test_meta_and_health(client):
    meta = client.get("/api/v1/meta").json()
    assert meta["analysis_mode"] == "demo"
    assert meta["detectors"][0]["simulated"] is True
    assert client.get("/api/v1/health").json()["status"] == "ok"


def test_cors_only_allows_listed_origins(client):
    ok = client.options("/api/v1/meta", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.options("/api/v1/meta", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers


def test_wildcard_cors_rejected(monkeypatch):
    from verifyfeed_api.config import Settings

    with pytest.raises(ValueError):
        Settings(cors_origins="*")


def test_retention_purge(client, users):
    import datetime as dt

    from verifyfeed_api.db import session_factory
    from verifyfeed_api.models import Scan

    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "old"}, headers=users["submitter"]).json()["id"]
    with session_factory()() as db:
        db.get(Scan, uuid.UUID(scan_id)).expires_at = dt.datetime.now(dt.UTC) - dt.timedelta(days=1)
        db.commit()
    assert client.post("/api/v1/admin/retention/purge", headers=users["reviewer"]).status_code == 403
    res = client.post("/api/v1/admin/retention/purge", headers=users["admin"]).json()
    assert res["deleted_scans"] == 1


# ── SSRF unit tests ───────────────────────────────────────────────────────
def test_safe_fetch_revalidates_redirects():
    from verifyfeed_api import urlsafety

    def resolver(host, port):
        return {"public.example.org": ["93.184.215.14"], "internal.example.org": ["10.1.2.3"]}[host]

    urlsafety.set_resolver(resolver)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "93.184.215.14"  # connection pinned to validated IP
        assert request.headers["host"] == "public.example.org"
        return httpx.Response(302, headers={"location": "http://internal.example.org/secret"})

    try:
        with pytest.raises(urlsafety.FetchError) as err:
            urlsafety.safe_fetch("http://public.example.org/img.png", 1000, 5, transport=httpx.MockTransport(handler))
        assert err.value.code == "blocked_url"
    finally:
        urlsafety.set_resolver(None)


def test_safe_fetch_size_cap():
    from verifyfeed_api import urlsafety

    urlsafety.set_resolver(lambda h, p: ["93.184.215.14"])
    try:
        transport = httpx.MockTransport(lambda r: httpx.Response(200, content=b"x" * 5000, headers={"content-type": "image/png"}))
        with pytest.raises(urlsafety.FetchError) as err:
            urlsafety.safe_fetch("https://public.example.org/a.png", 1000, 5, transport=transport)
        assert err.value.code == "too_large"
    finally:
        urlsafety.set_resolver(None)


def test_celery_task_processes_persisted_scan(client, users, monkeypatch):
    """The Celery task runs the same worker code (eager mode; no Redis needed)."""
    from verifyfeed_api import queue
    from verifyfeed_api.celery_app import celery, process_scan_task

    monkeypatch.setattr(queue, "dispatch", lambda scan_id: None)  # persist only
    scan_id = client.post("/api/v1/scans", json={"source_type": "text", "text": "demo-quote"}, headers=users["submitter"]).json()["id"]
    assert client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).json()["status"] == "queued"
    celery.conf.task_always_eager = True
    try:
        assert process_scan_task.apply(args=[scan_id]).get() == "completed"
        assert process_scan_task.apply(args=[scan_id]).get() == "skipped"  # duplicate delivery is a no-op
    finally:
        celery.conf.task_always_eager = False
    assert client.get(f"/api/v1/scans/{scan_id}", headers=users["submitter"]).json()["assessment"] == "inconclusive"
