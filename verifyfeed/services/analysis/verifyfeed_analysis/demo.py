"""Deterministic demo detector backed by packages/contracts/demo-scenarios.json.

Output is always marked ``simulated=True``. This detector is only registered
when the API runs with ANALYSIS_MODE=demo; it is never used as a fallback for
failed real analysis.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from .base import AnalysisInput, EvidenceItem, EvidenceKind, ModelInfo, SourceType

_DEFAULT_PATH = Path(__file__).resolve().parents[3] / "packages" / "contracts" / "demo-scenarios.json"


def scenarios_path() -> Path:
    return Path(os.environ.get("DEMO_SCENARIOS_PATH", _DEFAULT_PATH))


@lru_cache(maxsize=4)
def load_scenarios(path: str | None = None) -> dict[str, Any]:
    with open(path or scenarios_path(), encoding="utf-8") as fh:
        return json.load(fh)


def fnv1a32(value: str) -> int:
    h = 0x811C9DC5
    for byte in value.encode("utf-8"):
        h ^= byte
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def normalize(value: str) -> str:
    return value.strip().lower()


def select_scenario(key: str, data: dict[str, Any] | None = None) -> dict[str, Any]:
    data = data or load_scenarios()
    norm = normalize(key)
    by_id = {s["id"]: s for s in data["scenarios"]}
    for scenario in data["scenarios"]:
        if any(token in norm for token in scenario.get("match", [])):
            return scenario
    order = data["fallbackOrder"]
    return by_id[order[fnv1a32(norm) % len(order)]]


class DemoDetector:
    id = "demo.scenario"
    supported = frozenset(SourceType)
    simulated = True

    def info(self) -> ModelInfo:
        return ModelInfo(
            name="Demo scenario engine",
            version=f"scenarios-v{load_scenarios()['version']}",
            method="Deterministic lookup into seeded scenarios. No analysis is performed.",
            limitations="Simulated output for demonstrations only. Not evidence of anything.",
        )

    def availability(self) -> tuple[bool, str | None]:
        try:
            load_scenarios()
        except OSError as exc:  # pragma: no cover - configuration error
            return False, f"Demo scenarios file not readable: {exc}"
        return True, None

    def pick(self, item: AnalysisInput) -> dict[str, Any]:
        return select_scenario(item.selection_key())

    def analyze(self, item: AnalysisInput) -> list[EvidenceItem]:
        scenario = self.pick(item)
        return [
            EvidenceItem(
                kind=EvidenceKind(ev["kind"]),
                label=ev["label"],
                detail=ev["detail"],
                score=ev.get("score"),
                simulated=True,
                contributes=ev.get("score") is not None,
                data={"scenario_id": scenario["id"]},
            )
            for ev in scenario["evidence"]
        ]
