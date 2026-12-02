"""Authentication and server-side authorization.

Passwords: scrypt (stdlib). Sessions: opaque random bearer tokens; only their
SHA-256 hash is stored, so a database leak does not leak live tokens. Roles are
read from the database on every request; the client never asserts a role.
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import secrets
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .errors import ApiError
from .models import AuthToken, Role, User, utcnow

_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${_N}${_R}${_P}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, n, r, p, salt_b64, digest_b64 = stored.split("$")
    except ValueError:
        return False
    if algo != "scrypt":
        return False
    digest = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt_b64), n=int(n), r=int(r), p=int(p), dklen=32)
    return hmac.compare_digest(digest, base64.b64decode(digest_b64))


# Spend comparable time for unknown emails to avoid account enumeration by timing.
_DUMMY_HASH = hash_password(secrets.token_hex(8))


def authenticate(db: Session, email: str, password: str) -> User | None:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        verify_password(password, _DUMMY_HASH)
        return None
    if not user.is_active or not verify_password(password, user.password_hash):
        return None
    return user


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_token(db: Session, user: User, client: str) -> tuple[str, dt.datetime]:
    token = secrets.token_urlsafe(32)
    expires = utcnow() + dt.timedelta(hours=get_settings().token_ttl_hours)
    db.add(AuthToken(user_id=user.id, token_hash=_token_hash(token), client=client[:32], expires_at=expires))
    return token, expires


def revoke_token(db: Session, token: str) -> None:
    row = db.scalar(select(AuthToken).where(AuthToken.token_hash == _token_hash(token)))
    if row and row.revoked_at is None:
        row.revoked_at = utcnow()


def _bearer(authorization: Annotated[str | None, Header()] = None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise ApiError(401, "unauthenticated", "Sign in required.")
    return authorization.split(" ", 1)[1].strip()


def current_token(token: Annotated[str, Depends(_bearer)]) -> str:
    return token


def current_user(token: Annotated[str, Depends(_bearer)], db: Annotated[Session, Depends(get_db)]) -> User:
    row = db.scalar(select(AuthToken).where(AuthToken.token_hash == _token_hash(token)))
    if row is None or row.revoked_at is not None or row.expires_at <= utcnow() or not row.user.is_active:
        raise ApiError(401, "invalid_token", "Your session has expired. Sign in again.")
    return row.user


def require_role(*roles: Role) -> Callable[[User], User]:
    def dep(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in roles:
            raise ApiError(403, "forbidden", "Your account does not have permission for this action.")
        return user

    return dep


BearerToken = Annotated[str, Depends(current_token)]
CurrentUser = Annotated[User, Depends(current_user)]
Reviewer = Annotated[User, Depends(require_role(Role.REVIEWER, Role.ADMIN))]
Admin = Annotated[User, Depends(require_role(Role.ADMIN))]
DB = Annotated[Session, Depends(get_db)]


def can_view_scan(user: User, owner_id: object) -> bool:
    return user.id == owner_id or user.role in (Role.REVIEWER, Role.ADMIN)
