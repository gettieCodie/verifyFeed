from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Evidence, Scan, utcnow
from .schemas import PurgeResult
from .storage import get_storage

log = logging.getLogger("verifyfeed.retention")


def delete_scan_objects(db: Session, scan: Scan) -> int:
    """Delete stored media and derived artifacts for one scan."""
    storage = get_storage()
    keys = [scan.media_key] if scan.media_key else []
    keys += [k for k in db.scalars(select(Evidence.artifact_key).where(Evidence.scan_id == scan.id)) if k]
    deleted = 0
    for key in keys:
        try:
            storage.delete(key)
            deleted += 1
        except Exception:
            log.warning("could not delete object %s", key, exc_info=True)
    return deleted


def purge_expired_scans(db: Session, batch: int = 500) -> PurgeResult:
    scans = list(db.scalars(select(Scan).where(Scan.expires_at < utcnow()).limit(batch)))
    objects = 0
    for scan in scans:
        objects += delete_scan_objects(db, scan)
        db.delete(scan)
    db.commit()
    return PurgeResult(deleted_scans=len(scans), deleted_objects=objects)
