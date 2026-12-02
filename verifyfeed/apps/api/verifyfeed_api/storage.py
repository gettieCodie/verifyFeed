"""Object storage: S3-compatible (MinIO/AWS) or local filesystem for development.

Media is private. Clients receive short-lived signed URLs only.
"""

from __future__ import annotations

import hashlib
import hmac
import time
from functools import lru_cache
from pathlib import Path
from typing import Protocol
from urllib.parse import quote, urlencode

from .config import get_settings


class ObjectStorage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...
    def get(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...
    def signed_url(self, key: str) -> str: ...


def _sign(key: str, expires: int) -> str:
    secret = get_settings().signing_secret.encode()
    return hmac.new(secret, f"{key}:{expires}".encode(), hashlib.sha256).hexdigest()


def verify_signature(key: str, expires: int, sig: str) -> bool:
    return expires >= int(time.time()) and hmac.compare_digest(_sign(key, expires), sig)


class LocalStorage:
    def __init__(self, root: str) -> None:
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root):
            raise ValueError("Invalid storage key")
        return path

    def put(self, key: str, data: bytes, content_type: str) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        path.with_name(path.name + ".type").write_text(content_type, encoding="utf-8")

    def get(self, key: str) -> bytes:
        return self._path(key).read_bytes()

    def content_type(self, key: str) -> str:
        meta = self._path(key).with_name(self._path(key).name + ".type")
        return meta.read_text(encoding="utf-8") if meta.exists() else "application/octet-stream"

    def delete(self, key: str) -> None:
        for p in (self._path(key), self._path(key).with_name(self._path(key).name + ".type")):
            p.unlink(missing_ok=True)

    def signed_url(self, key: str) -> str:
        settings = get_settings()
        expires = int(time.time()) + settings.signed_url_ttl_seconds
        query = urlencode({"exp": expires, "sig": _sign(key, expires)})
        return f"{settings.public_base_url.rstrip('/')}/api/v1/media/{quote(key)}?{query}"


class S3Storage:  # pragma: no cover - exercised against MinIO in docker compose
    def __init__(self) -> None:
        import boto3

        s = get_settings()
        self.bucket = s.s3_bucket
        self.ttl = s.signed_url_ttl_seconds
        self.client = boto3.client(
            "s3",
            endpoint_url=s.s3_endpoint_url,
            aws_access_key_id=s.s3_access_key,
            aws_secret_access_key=s.s3_secret_key,
            region_name=s.s3_region,
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get(self, key: str) -> bytes:
        return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def signed_url(self, key: str) -> str:
        return self.client.generate_presigned_url("get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=self.ttl)


@lru_cache
def get_storage() -> ObjectStorage:
    s = get_settings()
    return S3Storage() if s.storage_backend == "s3" else LocalStorage(s.local_storage_dir)
