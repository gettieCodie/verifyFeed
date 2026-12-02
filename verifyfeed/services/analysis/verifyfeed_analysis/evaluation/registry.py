"""Evaluation registry.

A model-backed detector may only report findings when an evaluation record
for its exact model id and revision exists. Records are produced by
``python -m verifyfeed_analysis.evaluation.evaluate`` from a labelled dataset
you supply; this repository ships with no records and no metrics.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

_DEFAULT = Path(__file__).with_name("evaluations.json")


def registry_path() -> Path:
    return Path(os.environ.get("EVALUATIONS_PATH", _DEFAULT))


def load_records(path: Path | None = None) -> list[dict[str, Any]]:
    path = path or registry_path()
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    return list(data.get("records", []))


def find_record(detector_id: str, model_id: str, revision: str | None) -> dict[str, Any] | None:
    for record in load_records():
        if (
            record.get("detector_id") == detector_id
            and record.get("model_id") == model_id
            and (record.get("model_revision") or None) == (revision or None)
        ):
            return record
    return None


def append_record(record: dict[str, Any], path: Path | None = None) -> None:
    path = path or registry_path()
    records = load_records(path)
    records = [
        r
        for r in records
        if not (
            r.get("detector_id") == record["detector_id"]
            and r.get("model_id") == record["model_id"]
            and r.get("model_revision") == record.get("model_revision")
        )
    ]
    records.append(record)
    path.write_text(json.dumps({"records": records}, indent=2) + "\n", encoding="utf-8")
