"""Hugging Face image-classification detector, gated by evaluation.

Configured with HF_IMAGE_MODEL_ID, HF_IMAGE_MODEL_REVISION and
HF_IMAGE_SYNTHETIC_LABELS (comma-separated label names meaning "synthetic" /
"manipulated" in that model's label space). The detector reports nothing
unless an evaluation record exists for that exact model and revision.
"""

from __future__ import annotations

import importlib.util
import os
from functools import lru_cache
from typing import Any

from ..base import AnalysisInput, EvidenceItem, EvidenceKind, ModelInfo, SourceType
from ..evaluation.registry import find_record

DETECTOR_ID = "image.hf_classifier"


def _config() -> tuple[str | None, str | None, set[str]]:
    model_id = os.environ.get("HF_IMAGE_MODEL_ID") or None
    revision = os.environ.get("HF_IMAGE_MODEL_REVISION") or None
    labels = {s.strip().lower() for s in os.environ.get("HF_IMAGE_SYNTHETIC_LABELS", "").split(",") if s.strip()}
    return model_id, revision, labels


@lru_cache(maxsize=2)
def _pipeline(model_id: str, revision: str | None) -> Any:  # pragma: no cover - needs model download
    from transformers import pipeline

    return pipeline("image-classification", model=model_id, revision=revision, device=-1)


def score_synthetic(predictions: list[dict[str, Any]], synthetic_labels: set[str]) -> float:
    """Sum of probabilities assigned to labels designated as synthetic."""
    return float(sum(p["score"] for p in predictions if str(p["label"]).lower() in synthetic_labels))


class HuggingFaceImageClassifier:
    id = DETECTOR_ID
    supported = frozenset({SourceType.IMAGE})
    simulated = False

    def _record(self) -> dict[str, Any] | None:
        model_id, revision, _ = _config()
        return find_record(self.id, model_id, revision) if model_id else None

    def info(self) -> ModelInfo:
        model_id, revision, _ = _config()
        record = self._record()
        return ModelInfo(
            name="Pretrained synthetic-image classifier",
            version="1.0.0",
            model_id=model_id,
            model_revision=revision,
            method="Hugging Face Transformers image-classification pipeline on CPU.",
            evaluation=record,
            limitations=(
                "Accuracy is bounded by the evaluation dataset listed here and degrades on content unlike it "
                "(new generators, heavy compression, screenshots)."
            ),
        )

    def availability(self) -> tuple[bool, str | None]:
        model_id, _, labels = _config()
        if not model_id:
            return False, "No model configured (HF_IMAGE_MODEL_ID is unset)."
        if not labels:
            return False, "HF_IMAGE_SYNTHETIC_LABELS is unset, so model outputs cannot be interpreted."
        if importlib.util.find_spec("transformers") is None or importlib.util.find_spec("torch") is None:
            return False, "PyTorch/Transformers are not installed (install verifyfeed-analysis[ml])."
        if self._record() is None:
            return False, "Model has no evaluation record for this revision; results are withheld until it is evaluated."
        return True, None

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:  # pragma: no cover - needs model download
        from PIL import Image

        if item.media_path is None:
            raise ValueError("No image file available for classification")
        model_id, revision, labels = _config()
        record = self._record()
        assert model_id and record
        with Image.open(item.media_path) as img:
            preds = _pipeline(model_id, revision)(img.convert("RGB"), top_k=None)
        score = score_synthetic(preds, labels)
        threshold = float(record.get("threshold", 0.5))
        return [
            EvidenceItem(
                kind=EvidenceKind.CLASSIFIER,
                label="Synthetic-image classifier",
                detail=(f"{model_id} assigned {score:.0%} to synthetic labels (review threshold {threshold:.0%} from evaluation)."),
                score=round(score, 4),
                contributes=True,
                data={"threshold": threshold, "predictions": preds[:5]},
            )
        ]
