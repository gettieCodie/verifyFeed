from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from . import __version__, queue
from .config import get_settings
from .db import session_factory
from .errors import ErrorResponse, install_handlers
from .routers import admin, auth, billing, cases, scans, system

log = logging.getLogger("verifyfeed")


def _operation_id(route: APIRoute) -> str:
    return route.name


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    if settings.queue_backend == "inline" and settings.app_env != "test":
        # Resume work interrupted by a restart (the inline pool is in-process).
        from .worker import recoverable_scan_ids

        with session_factory()() as db:
            for scan_id in recoverable_scan_ids(db):
                queue.dispatch(scan_id)
    yield
    queue.shutdown()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="VerifyFeed API",
        version=__version__,
        description="Media verification scans, evidence reports and fact-check review.",
        generate_unique_id_function=_operation_id,
        lifespan=lifespan,
        responses={
            400: {"model": ErrorResponse},
            401: {"model": ErrorResponse},
            403: {"model": ErrorResponse},
            404: {"model": ErrorResponse},
        },
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,  # bearer tokens, no cookies
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=600,
    )

    @app.middleware("http")
    async def security_headers(request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        return response

    install_handlers(app)
    for router in (system.router, auth.router, scans.router, cases.router, billing.router, admin.router):
        app.include_router(router, prefix="/api/v1")
    return app


app = create_app()
