"""Image metadata and provenance-marker extraction (deterministic, real).

Reports facts found in the file. It does not validate C2PA signatures; when a
manifest is present the report says it was not validated.
"""

from __future__ import annotations

import re

from PIL import ExifTags, Image

from ..base import AnalysisInput, EvidenceItem, EvidenceKind, ModelInfo, SourceType

# IPTC NewsCodes digital source types that declare generative/synthetic origin.
_SYNTHETIC_SOURCE_TYPES = {
    "trainedalgorithmicmedia": "Created by a trained algorithmic model (generative AI)",
    "compositesynthetic": "Composite that includes synthetic elements",
    "algorithmicmedia": "Created purely by an algorithm",
    "compositewithtrainedalgorithmicmedia": "Composite including generative-AI elements",
}
_DST_RE = re.compile(rb"digitalsourcetype[^a-z]{0,40}?(?:[a-z/:.]*/)?([a-z]+)", re.IGNORECASE)
_MAX_SCAN_BYTES = 4 * 1024 * 1024


class ImageMetadataDetector:
    id = "image.metadata"
    supported = frozenset({SourceType.IMAGE})
    simulated = False

    def info(self) -> ModelInfo:
        return ModelInfo(
            name="Image metadata & provenance markers",
            version="1.0.0",
            method="Reads EXIF tags with Pillow and scans file bytes for IPTC DigitalSourceType and C2PA/JUMBF markers.",
            limitations=(
                "Metadata is easily stripped or forged, and most platforms remove it on upload. "
                "Absence of metadata is not a signal. C2PA signatures are detected but not cryptographically validated."
            ),
        )

    def availability(self) -> tuple[bool, str | None]:
        return True, None

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:
        if item.media_path is None:
            raise ValueError("No image file available to inspect")
        raw = item.media_path.read_bytes()[:_MAX_SCAN_BYTES]
        evidence: list[EvidenceItem] = []

        with Image.open(item.media_path) as img:
            fmt = img.format or "unknown"
            width, height = img.size
            exif = img.getexif()
            tags: dict[str, str] = {}
            for tag_id, value in exif.items():
                name = ExifTags.TAGS.get(tag_id)
                if name in {"Make", "Model", "Software", "DateTime", "Artist"}:
                    tags[name] = str(value).strip("\x00 ")
            sub = exif.get_ifd(ExifTags.IFD.Exif)
            for tag_id in (36867, 36868):  # DateTimeOriginal, DateTimeDigitized
                if tag_id in sub:
                    tags[ExifTags.TAGS[tag_id]] = str(sub[tag_id]).strip("\x00 ")

        evidence.append(
            EvidenceItem(
                kind=EvidenceKind.MEASUREMENT,
                label="File properties",
                detail=f"{fmt} image, {width}×{height} px.",
                data={"format": fmt, "width": width, "height": height},
            )
        )

        if tags:
            parts = [f"{k}: {v}" for k, v in tags.items()]
            evidence.append(
                EvidenceItem(
                    kind=EvidenceKind.PROVENANCE,
                    label="Embedded EXIF metadata",
                    detail="; ".join(parts),
                    data={"exif": tags},
                )
            )
        else:
            evidence.append(
                EvidenceItem(
                    kind=EvidenceKind.PROVENANCE,
                    label="No EXIF capture metadata",
                    detail="The file has no camera/software EXIF tags. Platforms commonly strip these; this is not a manipulation signal.",
                )
            )

        lowered = raw.lower()
        match = _DST_RE.search(lowered)
        if match:
            code = match.group(1).decode("ascii", "ignore")
            meaning = _SYNTHETIC_SOURCE_TYPES.get(code)
            if meaning:
                evidence.append(
                    EvidenceItem(
                        kind=EvidenceKind.PROVENANCE,
                        label="Creator-declared synthetic origin",
                        detail=f"Embedded IPTC DigitalSourceType is '{code}': {meaning}. This is a declaration in the file, not a detection.",
                        contributes=True,
                        data={"digital_source_type": code, "signal": True},
                    )
                )
            else:
                evidence.append(
                    EvidenceItem(
                        kind=EvidenceKind.PROVENANCE,
                        label="IPTC digital source type",
                        detail=f"Embedded DigitalSourceType is '{code}'.",
                        data={"digital_source_type": code},
                    )
                )

        if b"c2pa" in lowered and b"jumb" in lowered:
            evidence.append(
                EvidenceItem(
                    kind=EvidenceKind.PROVENANCE,
                    label="C2PA content credentials present",
                    detail="The file contains C2PA/JUMBF manifest bytes. Signature and manifest validation are not implemented, so its claims were not verified.",
                    data={"c2pa_present": True, "validated": False},
                )
            )
        return evidence
