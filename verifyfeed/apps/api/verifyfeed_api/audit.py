from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.orm import Session

from .models import AuditEvent, User


def record(db: Session, actor: User | None, action: str, entity_type: str, entity_id: uuid.UUID | str, **data: Any) -> None:
    """Append an audit event in the caller's transaction (committed together)."""
    clean = {k: (str(v) if isinstance(v, uuid.UUID) else v) for k, v in data.items() if v is not None}
    db.add(AuditEvent(actor_id=actor.id if actor else None, action=action, entity_type=entity_type, entity_id=str(entity_id), data=clean))
