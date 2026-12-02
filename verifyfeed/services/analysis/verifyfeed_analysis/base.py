"""Common detector interface and value types."""

from __future__ import annotations

import enum
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol, runtime_checkable


class SourceType(enum.StrEnum):
    IMAGE = "image"
    VIDEO = "video"
    AUDIO = "audio"
    TEXT = "text"
    PAGE = "page"


class Assessment(enum.StrEnum):
    """Overall outcome. Deliberately avoids 'real'/'fake' verdict language."""

    SIGNALS_DETECTED = "signals_detected"
    NO_SIGNALS_FOUND = "no_signals_found"
    INCONCLUSIVE = "inconclusive"
    INSUFFICIENT_EVIDENCE = "insufficient_evidence"


class DetectorStatus(enum.StrEnum):
    COMPLETED = "completed"
    UNAVAILABLE = "unavailable"  # dependency/model missing or not evaluated
    UNSUPPORTED = "unsupported"  # input type not handled
    FAILED = "failed"  # raised while running


class EvidenceKind(enum.StrEnum):
    CLASSIFIER = "classifier"
    ARTIFACT = "artifact"
    PROVENANCE = "provenance"
    CONTEXT = "context"
    MEASUREMENT = "measurement"


@dataclass(slots=True)
class AnalysisInput:
    source_type: SourceType
    media_path: Path | None = None
    media_mime: str | None = None
    text: str | None = None
    source_url: str | None = None
    page_url: str | None = None
    page_title: str | None = None

    def selection_key(self) -> str:
        """Stable string used for deterministic demo scenario selection."""
        parts = [self.source_url, self.text, self.page_url, self.media_path.name if self.media_path else None]
        return " ".join(p for p in parts if p)


@dataclass(slots=True)
class EvidenceItem:
    kind: EvidenceKind
    label: str
    detail: str
    score: float | None = None
    # True only for demo-mode output. UIs must label simulated evidence.
    simulated: bool = False
    # Whether this item feeds the overall assessment. Heuristic and
    # descriptive measurements must set False.
    contributes: bool = False
    data: dict[str, Any] = field(default_factory=dict)
    # Optional derived file (e.g. ELA visualization) to store alongside the scan.
    artifact_bytes: bytes | None = None
    artifact_mime: str | None = None


@dataclass(slots=True)
class ModelInfo:
    """Provenance for a detector run, surfaced in reports."""

    name: str
    version: str
    model_id: str | None = None
    model_revision: str | None = None
    method: str = ""
    evaluation: dict[str, Any] | None = None
    limitations: str = ""


@dataclass(slots=True)
class DetectorOutcome:
    detector_id: str
    status: DetectorStatus
    model: ModelInfo
    evidence: list[EvidenceItem] = field(default_factory=list)
    message: str | None = None
    duration_ms: int = 0
    # Demo scenarios supply these directly; real outcomes are aggregated.
    scenario: dict[str, Any] | None = None


@runtime_checkable
class Detector(Protocol):
    id: str
    supported: frozenset[SourceType]
    simulated: bool

    def info(self) -> ModelInfo: ...

    def availability(self) -> tuple[bool, str | None]:
        """Return (available, reason_if_not). Must be cheap."""
        ...

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:
        """Run the detector. Raise on failure; never fabricate output."""
        ...
