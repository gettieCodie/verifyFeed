"""VerifyFeed analysis service.

Every detector implements :class:`verifyfeed_analysis.base.Detector`. The
registry selects detectors by evidence type and analysis mode. Demo detectors
emit only simulated evidence; real detectors never fall back to simulation.
"""

from .base import (
    AnalysisInput,
    Assessment,
    Detector,
    DetectorOutcome,
    DetectorStatus,
    EvidenceItem,
    SourceType,
)

__all__ = [
    "AnalysisInput",
    "Assessment",
    "Detector",
    "DetectorOutcome",
    "DetectorStatus",
    "EvidenceItem",
    "SourceType",
]
