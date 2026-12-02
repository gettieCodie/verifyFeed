"""Content sniffing. File types are decided from bytes, never from the
client-declared Content-Type or file extension."""

from __future__ import annotations

from .models import SourceType

ACCEPTED: dict[str, SourceType] = {
    "image/jpeg": SourceType.IMAGE,
    "image/png": SourceType.IMAGE,
    "image/webp": SourceType.IMAGE,
    "image/gif": SourceType.IMAGE,
    "video/mp4": SourceType.VIDEO,
    "video/quicktime": SourceType.VIDEO,
    "video/webm": SourceType.VIDEO,
    "audio/wav": SourceType.AUDIO,
    "audio/mpeg": SourceType.AUDIO,
    "audio/ogg": SourceType.AUDIO,
    "audio/flac": SourceType.AUDIO,
    "audio/mp4": SourceType.AUDIO,
}

EXTENSIONS = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
    "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
    "audio/wav": "wav", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/flac": "flac", "audio/mp4": "m4a",
}  # fmt: skip


def sniff(data: bytes) -> str | None:
    head = data[:64]
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "audio/wav"
    if head.startswith(b"fLaC"):
        return "audio/flac"
    if head.startswith(b"OggS"):
        return "audio/ogg"
    if head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return "audio/mpeg"
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "video/webm"
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand == b"qt  ":
            return "video/quicktime"
        if brand in (b"M4A ", b"M4B "):
            return "audio/mp4"
        return "video/mp4"
    return None
