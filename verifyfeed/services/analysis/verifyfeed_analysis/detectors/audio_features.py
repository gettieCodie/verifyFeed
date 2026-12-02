"""Descriptive audio measurements with librosa. Not a synthetic-speech detector."""

from __future__ import annotations

import importlib.util

from ..base import AnalysisInput, EvidenceItem, EvidenceKind, ModelInfo, SourceType


class AudioFeatureDetector:
    id = "audio.features"
    supported = frozenset({SourceType.AUDIO})
    simulated = False

    def info(self) -> ModelInfo:
        return ModelInfo(
            name="Audio signal measurements",
            version="1.0.0",
            method="Decodes audio with librosa and reports duration, sample rate, loudness, spectral centroid and silence ratio.",
            limitations="Descriptive measurements only. No evaluated synthetic-speech model is integrated, so no voice-cloning judgement is made.",
        )

    def availability(self) -> tuple[bool, str | None]:
        if importlib.util.find_spec("librosa") is None:
            return False, "librosa is not installed (install verifyfeed-analysis[audio])."
        return True, None

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:
        import librosa
        import numpy as np

        if item.media_path is None:
            raise ValueError("No audio file available")
        y, sr = librosa.load(str(item.media_path), sr=None, mono=True, duration=300)
        if y.size == 0:
            raise ValueError("Audio decoded to zero samples")
        duration = float(y.size / sr)
        rms = librosa.feature.rms(y=y)[0]
        centroid = float(np.mean(librosa.feature.spectral_centroid(y=y, sr=sr)))
        silence = float(np.mean(rms < 0.01))
        return [
            EvidenceItem(
                kind=EvidenceKind.MEASUREMENT,
                label="Audio properties",
                detail=(
                    f"{duration:.1f} s at {sr} Hz; mean RMS {float(rms.mean()):.3f}; spectral centroid "
                    f"{centroid:.0f} Hz; {silence:.0%} near-silent frames."
                ),
                data={
                    "duration_s": round(duration, 3),
                    "sample_rate": int(sr),
                    "rms_mean": round(float(rms.mean()), 5),
                    "spectral_centroid_hz": round(centroid, 1),
                    "silence_ratio": round(silence, 4),
                },
            )
        ]
