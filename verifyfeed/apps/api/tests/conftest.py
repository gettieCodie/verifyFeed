from __future__ import annotations

import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def settings_env(tmp_path, monkeypatch) -> Iterator[dict[str, str]]:
    env = {
        "APP_ENV": "test",
        "ANALYSIS_MODE": "demo",
        "DATABASE_URL": f"sqlite:///{(tmp_path / 'test.db').as_posix()}",
        "LOCAL_STORAGE_DIR": str(tmp_path / "storage"),
        "QUEUE_BACKEND": "inline",
        "PUBLIC_BASE_URL": "http://testserver",
        "CORS_ORIGINS": "http://localhost:5173",
    }
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    yield env


def _reset_caches() -> None:
    from verifyfeed_api import config, db, storage

    config.get_settings.cache_clear()
    db.get_engine.cache_clear()
    db.session_factory.cache_clear()
    storage.get_storage.cache_clear()


@pytest.fixture
def make_client(settings_env, monkeypatch):
    """Factory so tests can tweak env (e.g. ANALYSIS_MODE=real) before startup."""
    clients: list[TestClient] = []

    def factory(**overrides: str) -> TestClient:
        for k, v in overrides.items():
            monkeypatch.setenv(k, v)
        _reset_caches()
        from verifyfeed_api import queue
        from verifyfeed_api.db import Base, get_engine
        from verifyfeed_api.main import create_app

        Base.metadata.create_all(get_engine())
        # Run jobs synchronously so tests are deterministic.
        monkeypatch.setattr(queue, "dispatch", lambda scan_id: queue.run_inline_now(scan_id))
        client = TestClient(create_app())
        client.__enter__()
        clients.append(client)
        return client

    yield factory
    for c in clients:
        c.__exit__(None, None, None)
    _reset_caches()


@pytest.fixture
def client(make_client) -> TestClient:
    return make_client()


def create_user(email: str, role: str, password: str = "correct-horse-battery") -> None:
    from verifyfeed_api.db import session_factory
    from verifyfeed_api.models import Role, User
    from verifyfeed_api.security import hash_password

    with session_factory()() as db:
        db.add(User(email=email, display_name=email.split("@")[0].title(), role=Role(role), password_hash=hash_password(password)))
        db.commit()


def login(client: TestClient, email: str, password: str = "correct-horse-battery") -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['token']}"}


@pytest.fixture
def users(client):
    create_user("submitter@verifyfeed.test", "submitter")
    create_user("other@verifyfeed.test", "submitter")
    create_user("reviewer@verifyfeed.test", "reviewer")
    create_user("admin@verifyfeed.test", "admin")
    return {
        "submitter": login(client, "submitter@verifyfeed.test"),
        "other": login(client, "other@verifyfeed.test"),
        "reviewer": login(client, "reviewer@verifyfeed.test"),
        "admin": login(client, "admin@verifyfeed.test"),
    }


os.environ.setdefault("APP_ENV", "test")
