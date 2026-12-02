"""Error Level Analysis (ELA) visualization.

ELA is a heuristic aid for human reviewers. It has not been evaluated as a
classifier here, so it never contributes to the overall assessment.
"""

from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image

from ..base import AnalysisInput, EvidenceItem, EvidenceKind, ModelInfo, SourceType

_QUALITY = 90
_MAX_SIDE = 2048


class ErrorLevelAnalysisDetector:
    id = "image.ela"
    supported = frozenset({SourceType.IMAGE})
    simulated = False

    def info(self) -> ModelInfo:
        return ModelInfo(
            name="Error level analysis",
            version="1.0.0",
            method=f"Re-encodes the image as JPEG (quality {_QUALITY}) and measures per-pixel differences with OpenCV.",
            limitations=(
                "Heuristic visualization for reviewers, not a detector. High error levels also appear at edges, "
                "text and after platform recompression. Not evaluated as a classifier; excluded from the assessment."
            ),
        )

    def availability(self) -> tuple[bool, str | None]:
        return True, None

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:
        if item.media_path is None:
            raise ValueError("No image file available for error level analysis")
        with Image.open(item.media_path) as img:
            img = img.convert("RGB")
            img.thumbnail((_MAX_SIDE, _MAX_SIDE))
            original = np.asarray(img, dtype=np.uint8)
            buf = io.BytesIO()
            img.save(buf, "JPEG", quality=_QUALITY)
        recompressed = cv2.imdecode(np.frombuffer(buf.getvalue(), np.uint8), cv2.IMREAD_COLOR)
        recompressed = cv2.cvtColor(recompressed, cv2.COLOR_BGR2RGB)

        diff = cv2.absdiff(original, recompressed)
        gray = diff.max(axis=2).astype(np.float32)
        mean = float(gray.mean())
        p99 = float(np.percentile(gray, 99))
        peak = float(gray.max())
        high_fraction = float((gray > max(p99, 1.0)).mean())

        scale = 255.0 / max(peak, 1.0)
        vis = cv2.applyColorMap(np.clip(gray * scale, 0, 255).astype(np.uint8), cv2.COLORMAP_INFERNO)
        ok, png = cv2.imencode(".png", vis)
        if not ok:  # pragma: no cover - OpenCV encode failure
            raise RuntimeError("Could not encode ELA visualization")

        return [
            EvidenceItem(
                kind=EvidenceKind.MEASUREMENT,
                label="Error level analysis map",
                detail=(
                    f"Mean error level {mean:.2f}, 99th percentile {p99:.1f}, peak {peak:.0f} (0–255). "
                    "Inspect the map for regions that differ sharply from similar textures nearby."
                ),
                data={
                    "mean": round(mean, 3),
                    "p99": round(p99, 3),
                    "peak": peak,
                    "high_fraction": round(high_fraction, 5),
                    "jpeg_quality": _QUALITY,
                },
                artifact_bytes=png.tobytes(),
                artifact_mime="image/png",
            )
        ]
