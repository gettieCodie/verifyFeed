"""Evaluate the configured Hugging Face image classifier on a labelled dataset.

Dataset layout (you supply it; nothing is downloaded or invented):

    DATASET/
      authentic/   *.jpg|*.png|*.webp
      synthetic/   *.jpg|*.png|*.webp

Usage:

    HF_IMAGE_MODEL_ID=org/model HF_IMAGE_MODEL_REVISION=<commit> \\
    HF_IMAGE_SYNTHETIC_LABELS=artificial,fake \\
    python -m verifyfeed_analysis.evaluation.evaluate DATASET --threshold 0.5 --notes "..."

On success, a record with the measured metrics is written to the evaluation
registry, which unlocks the detector for that exact model revision.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import sys
from pathlib import Path

from ..detectors.hf_image_classifier import DETECTOR_ID, _config, _pipeline, score_synthetic
from .metrics import binary_metrics
from .registry import append_record

_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _files(folder: Path) -> list[Path]:
    return sorted(p for p in folder.rglob("*") if p.suffix.lower() in _EXTS)


def main(argv: list[str] | None = None) -> int:  # pragma: no cover - requires a model and dataset
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--notes", default="", help="Dataset provenance: where it came from, licence, generators covered")
    parser.add_argument("--min-per-class", type=int, default=50)
    args = parser.parse_args(argv)

    model_id, revision, labels = _config()
    if not model_id or not labels:
        print("Set HF_IMAGE_MODEL_ID and HF_IMAGE_SYNTHETIC_LABELS first.", file=sys.stderr)
        return 2
    authentic = _files(args.dataset / "authentic")
    synthetic = _files(args.dataset / "synthetic")
    if len(authentic) < args.min_per_class or len(synthetic) < args.min_per_class:
        print(
            f"Need at least {args.min_per_class} images per class; found {len(authentic)} authentic, {len(synthetic)} synthetic.",
            file=sys.stderr,
        )
        return 2

    from PIL import Image

    clf = _pipeline(model_id, revision)
    y: list[int] = []
    scores: list[float] = []
    digest = hashlib.sha256()
    for label, files in ((0, authentic), (1, synthetic)):
        for path in files:
            digest.update(path.read_bytes())
            with Image.open(path) as img:
                preds = clf(img.convert("RGB"), top_k=None)
            y.append(label)
            scores.append(score_synthetic(preds, labels))

    metrics = binary_metrics(y, scores, args.threshold)
    record = {
        "detector_id": DETECTOR_ID,
        "model_id": model_id,
        "model_revision": revision,
        "synthetic_labels": sorted(labels),
        "threshold": args.threshold,
        "dataset": {
            "path": str(args.dataset),
            "sha256": digest.hexdigest(),
            "authentic": len(authentic),
            "synthetic": len(synthetic),
            "notes": args.notes,
        },
        "metrics": metrics,
        "evaluated_at": dt.datetime.now(dt.UTC).isoformat(),
    }
    append_record(record)
    print(f"Recorded evaluation for {model_id}@{revision}: {metrics}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
