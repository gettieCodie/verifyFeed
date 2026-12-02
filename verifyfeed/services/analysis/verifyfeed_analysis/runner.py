"""Detector registry, execution and aggregation."""

from __future__ import annotations

import enum
import time
from dataclasses import dataclass, field

from .base import (
    AnalysisInput,
    Assessment,
    Detector,
    DetectorOutcome,
    DetectorStatus,
    EvidenceItem,
    EvidenceKind,
)
from .demo import DemoDetector
from .detectors.audio_features import AudioFeatureDetector
from .detectors.hf_image_classifier import HuggingFaceImageClassifier
from .detectors.image_ela import ErrorLevelAnalysisDetector
from .detectors.image_metadata import ImageMetadataDetector
from .detectors.video_probe import VideoProbeDetector


class AnalysisMode(enum.StrEnum):
    DEMO = "demo"
    REAL = "real"


def real_detectors() -> list[Detector]:
    return [
        ImageMetadataDetector(),
        ErrorLevelAnalysisDetector(),
        HuggingFaceImageClassifier(),
        AudioFeatureDetector(),
        VideoProbeDetector(),
    ]


def detectors_for(mode: AnalysisMode) -> list[Detector]:
    return [DemoDetector()] if mode is AnalysisMode.DEMO else real_detectors()


@dataclass(slots=True)
class AnalysisResult:
    assessment: Assessment
    score: float | None
    summary: str
    uncertainty: str
    simulated: bool
    suggest_fact_check: bool
    outcomes: list[DetectorOutcome] = field(default_factory=list)


def run_detector(detector: Detector, item: AnalysisInput) -> DetectorOutcome:
    info = detector.info()
    if item.source_type not in detector.supported:
        return DetectorOutcome(detector.id, DetectorStatus.UNSUPPORTED, info)
    available, reason = detector.availability()
    if not available:
        return DetectorOutcome(detector.id, DetectorStatus.UNAVAILABLE, info, message=reason)
    start = time.perf_counter()
    try:
        evidence = detector.analyze(item)
    except Exception as exc:  # noqa: BLE001 - recorded honestly, never replaced
        return DetectorOutcome(
            detector.id,
            DetectorStatus.FAILED,
            info,
            message=f"{type(exc).__name__}: {exc}"[:500],
            duration_ms=int((time.perf_counter() - start) * 1000),
        )
    return DetectorOutcome(
        detector.id,
        DetectorStatus.COMPLETED,
        info,
        evidence=evidence,
        duration_ms=int((time.perf_counter() - start) * 1000),
    )


def analyze(item: AnalysisInput, mode: AnalysisMode, detectors: list[Detector] | None = None) -> AnalysisResult:
    detectors = detectors if detectors is not None else detectors_for(mode)
    if mode is AnalysisMode.DEMO:
        return _demo(item, detectors)
    outcomes = [o for o in (run_detector(d, item) for d in detectors) if o.status is not DetectorStatus.UNSUPPORTED]
    return aggregate(outcomes)


def _demo(item: AnalysisInput, detectors: list[Detector]) -> AnalysisResult:
    demo = next(d for d in detectors if isinstance(d, DemoDetector))
    outcome = run_detector(demo, item)
    if outcome.status is not DetectorStatus.COMPLETED:
        raise RuntimeError(outcome.message or "Demo detector unavailable")
    scenario = demo.pick(item)
    outcome.scenario = scenario
    return AnalysisResult(
        assessment=Assessment(scenario["assessment"]),
        score=scenario.get("score"),
        summary=scenario["summary"],
        uncertainty=scenario["uncertainty"],
        simulated=True,
        suggest_fact_check=bool(scenario.get("suggestFactCheck")),
        outcomes=[outcome],
    )


def _is_signal(ev: EvidenceItem) -> bool:
    if ev.data.get("signal") is True:
        return True
    threshold = float(ev.data.get("threshold", 0.5))
    return ev.score is not None and ev.score >= threshold


def aggregate(outcomes: list[DetectorOutcome]) -> AnalysisResult:
    completed = [o for o in outcomes if o.status is DetectorStatus.COMPLETED]
    contributing = [ev for o in completed for ev in o.evidence if ev.contributes]
    scored = [ev.score for ev in contributing if ev.score is not None]
    signals = [ev for ev in contributing if _is_signal(ev)]
    classifiers = [ev for ev in contributing if ev.kind is EvidenceKind.CLASSIFIER and ev.score is not None]

    skipped = [o for o in outcomes if o.status in (DetectorStatus.UNAVAILABLE, DetectorStatus.FAILED)]
    skipped_note = ""
    if skipped:
        names = ", ".join(f"{o.model.name} ({o.status.value})" for o in skipped)
        skipped_note = f" Not run: {names}."

    if signals:
        labels = "; ".join(ev.label for ev in signals)
        return AnalysisResult(
            Assessment.SIGNALS_DETECTED,
            max(scored) if scored else None,
            f"Signals found: {labels}.",
            "Signals indicate the content warrants review; they are not proof of manipulation." + skipped_note,
            simulated=False,
            suggest_fact_check=True,
            outcomes=outcomes,
        )
    if classifiers:
        return AnalysisResult(
            Assessment.NO_SIGNALS_FOUND,
            max(scored) if scored else None,
            "Evaluated detectors found no signals above their review thresholds.",
            "Absence of signals does not establish authenticity, and says nothing about whether captions or claims are accurate."
            + skipped_note,
            simulated=False,
            suggest_fact_check=False,
            outcomes=outcomes,
        )
    measured = sum(len(o.evidence) for o in completed)
    return AnalysisResult(
        Assessment.INSUFFICIENT_EVIDENCE,
        None,
        (
            f"No evaluated detector produced a judgement. {measured} descriptive finding(s) are available for a reviewer."
            if measured
            else "No evaluated detector supports this content type yet."
        ),
        "VerifyFeed cannot assess this content automatically. Route it to a human fact-check if it matters." + skipped_note,
        simulated=False,
        suggest_fact_check=True,
        outcomes=outcomes,
    )


def capabilities(mode: AnalysisMode) -> list[dict[str, object]]:
    """Detector availability for the /meta endpoint."""
    caps = []
    for d in detectors_for(mode):
        ok, reason = d.availability()
        info = d.info()
        caps.append(
            {
                "id": d.id,
                "name": info.name,
                "version": info.version,
                "simulated": d.simulated,
                "supported": sorted(s.value for s in d.supported),
                "available": ok,
                "reason": reason,
                "evaluated": info.evaluation is not None,
            }
        )
    return caps
