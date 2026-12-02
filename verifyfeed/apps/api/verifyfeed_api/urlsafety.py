"""SSRF-resistant URL validation and fetching.

* Only http/https on default or common web ports.
* Every resolved address must be globally routable (no loopback, private,
  link-local, multicast, reserved or cloud-metadata ranges).
* The connection is pinned to the validated IP (Host header + TLS SNI keep the
  original hostname), preventing DNS-rebinding between check and connect.
* Redirects are followed manually and each hop is re-validated.
* Responses are size-capped while streaming.
"""

from __future__ import annotations

import ipaddress
import socket
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx

from .errors import ApiError

ALLOWED_PORTS = {None, 80, 443, 8080, 8443}
MAX_REDIRECTS = 4
_USER_AGENT = "VerifyFeedFetcher/0.1 (+media verification)"

Resolver = Callable[[str, int], list[str]]


def _default_resolver(host: str, port: int) -> list[str]:
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return sorted({info[4][0] for info in infos})


_resolver: Resolver = _default_resolver


def set_resolver(resolver: Resolver | None) -> None:
    """Test hook."""
    global _resolver
    _resolver = resolver or _default_resolver


def _is_public(ip: str) -> bool:
    addr = ipaddress.ip_address(ip.split("%")[0])
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return addr.is_global and not addr.is_multicast


@dataclass(frozen=True, slots=True)
class ValidatedUrl:
    url: str
    host: str
    port: int
    ip: str


def validate_public_url(url: str) -> ValidatedUrl:
    if len(url) > 2048:
        raise ApiError(422, "invalid_url", "URL is too long.")
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https"):
        raise ApiError(422, "invalid_url", "Only http and https URLs can be scanned.")
    if not parts.hostname or parts.username or parts.password:
        raise ApiError(422, "invalid_url", "URL must have a host and no embedded credentials.")
    try:
        port = parts.port
    except ValueError as exc:
        raise ApiError(422, "invalid_url", "URL has an invalid port.") from exc
    if port not in ALLOWED_PORTS:
        raise ApiError(422, "invalid_url", "URL uses a port that is not allowed.")
    effective_port = port or (443 if parts.scheme == "https" else 80)
    host = parts.hostname.rstrip(".").lower()
    if host in ("localhost",) or host.endswith((".localhost", ".local", ".internal")):
        raise ApiError(422, "blocked_url", "URLs pointing to internal hosts cannot be scanned.")
    try:
        ips = _resolver(host, effective_port)
    except (OSError, UnicodeError) as exc:
        raise ApiError(422, "unresolvable_url", "The URL's host could not be resolved.") from exc
    if not ips or not all(_is_public(ip) for ip in ips):
        raise ApiError(422, "blocked_url", "URLs pointing to private or reserved networks cannot be scanned.")
    return ValidatedUrl(url=urlunsplit(parts), host=host, port=effective_port, ip=ips[0])


@dataclass(slots=True)
class FetchedMedia:
    data: bytes
    content_type: str
    final_url: str


class FetchError(Exception):
    def __init__(self, code: str, message: str, transient: bool) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.transient = transient


def safe_fetch(url: str, max_bytes: int, timeout: float, transport: httpx.BaseTransport | None = None) -> FetchedMedia:
    current = url
    with httpx.Client(timeout=timeout, follow_redirects=False, transport=transport, trust_env=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            try:
                target = validate_public_url(current)
            except ApiError as exc:
                raise FetchError(exc.code, exc.message, transient=False) from exc
            parts = urlsplit(target.url)
            ip_host = f"[{target.ip}]" if ":" in target.ip else target.ip
            pinned = urlunsplit((parts.scheme, f"{ip_host}:{target.port}", parts.path or "/", parts.query, ""))
            headers = {"Host": parts.netloc.split("@")[-1], "User-Agent": _USER_AGENT, "Accept": "image/*,video/*,audio/*;q=0.9,*/*;q=0.1"}
            extensions = {"sni_hostname": target.host} if parts.scheme == "https" else {}
            try:
                with client.stream("GET", pinned, headers=headers, extensions=extensions) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308):
                        location = resp.headers.get("location")
                        if not location:
                            raise FetchError("fetch_failed", "Redirect without a location.", transient=False)
                        current = urljoin(target.url, location)
                        continue
                    if resp.status_code >= 500 or resp.status_code == 429:
                        raise FetchError("fetch_failed", f"Source server returned HTTP {resp.status_code}.", transient=True)
                    if resp.status_code >= 400:
                        raise FetchError("fetch_failed", f"Source server returned HTTP {resp.status_code}.", transient=False)
                    declared = int(resp.headers.get("content-length") or 0)
                    if declared > max_bytes:
                        raise FetchError("too_large", "The remote file exceeds the size limit.", transient=False)
                    buf = bytearray()
                    for chunk in resp.iter_bytes():
                        buf.extend(chunk)
                        if len(buf) > max_bytes:
                            raise FetchError("too_large", "The remote file exceeds the size limit.", transient=False)
                    ctype = resp.headers.get("content-type", "application/octet-stream").split(";")[0].strip()
                    return FetchedMedia(bytes(buf), ctype, target.url)
            except httpx.TimeoutException as exc:
                raise FetchError("fetch_timeout", "Timed out fetching the source.", transient=True) from exc
            except httpx.TransportError as exc:
                raise FetchError("fetch_failed", f"Could not connect to the source: {type(exc).__name__}.", transient=True) from exc
    raise FetchError("too_many_redirects", "The source redirected too many times.", transient=False)
