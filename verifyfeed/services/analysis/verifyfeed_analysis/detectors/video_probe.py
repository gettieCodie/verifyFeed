"""Video container inspection with FFmpeg's ffprobe. Descriptive only."""

from __future__ import annotations

import json
import os
import shutil
import subprocess

from ..base import AnalysisInput, EvidenceItem, EvidenceKind, ModelInfo, SourceType


def _ffprobe() -> str | None:
    return os.environ.get("FFPROBE_PATH") or shutil.which("ffprobe")


class VideoProbeDetector:
    id = "video.probe"
    supported = frozenset({SourceType.VIDEO})
    simulated = False

    def info(self) -> ModelInfo:
        return ModelInfo(
            name="Video container inspection",
            version="1.0.0",
            method="Runs ffprobe to read container, stream and encoder metadata.",
            limitations="Reports metadata only. No evaluated video-manipulation model is integrated.",
        )

    def availability(self) -> tuple[bool, str | None]:
        if _ffprobe() is None:
            return False, "FFmpeg (ffprobe) is not installed on the analysis worker."
        return True, None

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:
        if item.media_path is None:
            raise ValueError("No video file available")
        probe = _ffprobe()
        assert probe
        out = subprocess.run(  # noqa: S603 - fixed argv, no shell; path is a worker temp file
            [probe, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(item.media_path)],
            capture_output=True,
            text=True,
            timeout=60,
            check=True,
        )
        info = json.loads(out.stdout)
        fmt = info.get("format", {})
        streams = info.get("streams", [])
        video = next((s for s in streams if s.get("codec_type") == "video"), {})
        tags = {k.lower(): v for k, v in (fmt.get("tags") or {}).items()}
        evidence = [
            EvidenceItem(
                kind=EvidenceKind.MEASUREMENT,
                label="Video properties",
                detail=(
                    f"{fmt.get('format_long_name', 'unknown container')}, {float(fmt.get('duration', 0)):.1f} s, "
                    f"{video.get('codec_name', '?')} {video.get('width', '?')}×{video.get('height', '?')}."
                ),
                data={
                    "format": fmt.get("format_name"),
                    "duration": fmt.get("duration"),
                    "video_codec": video.get("codec_name"),
                    "width": video.get("width"),
                    "height": video.get("height"),
                },
            )
        ]
        if tags.get("encoder") or tags.get("creation_time"):
            evidence.append(
                EvidenceItem(
                    kind=EvidenceKind.PROVENANCE,
                    label="Container metadata",
                    detail="; ".join(f"{k}: {tags[k]}" for k in ("encoder", "creation_time") if k in tags),
                    data={k: tags[k] for k in ("encoder", "creation_time") if k in tags},
                )
            )
        return evidence
