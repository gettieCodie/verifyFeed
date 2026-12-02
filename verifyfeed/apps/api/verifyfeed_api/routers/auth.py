from __future__ import annotations

from fastapi import APIRouter, status
from sqlalchemy import select

from .. import audit, billing
from ..config import get_settings
from ..errors import ApiError
from ..models import Role, User
from ..schemas import LoginRequest, MeOut, QuotaOut, RegisterRequest, TokenResponse, UserOut
from ..security import DB, BearerToken, CurrentUser, authenticate, hash_password, issue_token, revoke_token

router = APIRouter(prefix="/auth", tags=["auth"])


def quota_for(db, user: User) -> QuotaOut:
    eff = billing.effective(db, user)
    limit = int(eff.entitlements["scansPerMonth"])
    used = billing.scans_used(db, user, eff.period_start)
    return QuotaOut(
        enforced=billing.quota_enforced(user),
        limit=limit,
        used=used,
        remaining=max(0, limit - used),
        plan_id=eff.plan["id"],
        period_end=eff.period_end,
    )


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: DB) -> TokenResponse:
    user = authenticate(db, body.email, body.password)
    if user is None:
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect.")
    token, expires = issue_token(db, user, body.client)
    audit.record(db, user, "auth.login", "user", user.id, client=body.client)
    db.commit()
    return TokenResponse(token=token, expires_at=expires, user=UserOut.model_validate(user))


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: DB) -> TokenResponse:
    if not get_settings().allow_registration:
        raise ApiError(403, "registration_closed", "Self-registration is disabled on this server.")
    if db.scalar(select(User.id).where(User.email == body.email)):
        raise ApiError(409, "email_taken", "An account with this email already exists.")
    # Self-registered accounts are always submitters; roles are granted by admins.
    user = User(email=body.email, display_name=body.display_name.strip(), role=Role.SUBMITTER, password_hash=hash_password(body.password))
    db.add(user)
    db.flush()
    token, expires = issue_token(db, user, body.client)
    audit.record(db, user, "auth.register", "user", user.id)
    db.commit()
    return TokenResponse(token=token, expires_at=expires, user=UserOut.model_validate(user))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(user: CurrentUser, db: DB, token: BearerToken) -> None:
    revoke_token(db, token)
    db.commit()


@router.get("/me", response_model=MeOut)
def me(user: CurrentUser, db: DB) -> MeOut:
    return MeOut(user=UserOut.model_validate(user), quota=quota_for(db, user))
