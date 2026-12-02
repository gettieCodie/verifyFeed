from __future__ import annotations

import io
from pathlib import Path

import pytest
from PIL import Image
from verifyfeed_analysis.base import AnalysisInput, Assessment, DetectorStatus, EvidenceItem, EvidenceKind, ModelInfo, SourceType
from verifyfeed_analysis.demo import fnv1a32, load_scenarios, normalize, select_scenario
from verifyfeed_analysis.evaluation.metrics import auroc, binary_metrics
from verifyfeed_analysis.runner import AnalysisMode, analyze, run_detector


def test_shared_test_vectors_match():
    data = load_scenarios()
    for vec in data["testVectors"]:
        assert select_scenario(vec["input"])["id"] == vec["expected"], vec
        if "fnv1a32" in vec:
            assert f"{fnv1a32(normalize(vec['input'])):08x}" == vec["fnv1a32"]


def test_demo_mode_is_simulated_and_deterministic():
    item = AnalysisInput(SourceType.IMAGE, source_url="https://x.test/vf-demo-crowd.png")
    first = analyze(item, AnalysisMode.DEMO)
    second = analyze(item, AnalysisMode.DEMO)
    assert first.simulated is True
    assert first.assessment == second.assessment == Assessment.SIGNALS_DETECTED
    assert all(ev.simulated for o in first.outcomes for ev in o.evidence)


def _jpeg(tmp_path: Path, xmp: bytes | None = None) -> Path:
    img = Image.new("RGB", (64, 48), (120, 80, 40))
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[0x0131] = "UnitTest Editor 1.0"  # Software
    img.save(buf, "JPEG", exif=exif.tobytes(), quality=92)
    data = buf.getvalue()
    if xmp:
        data = data[:2] + b"\xff\xe1" + (len(xmp) + 2).to_bytes(2, "big") + xmp + data[2:]
    path = tmp_path / "sample.jpg"
    path.write_bytes(data)
    return path


def test_real_mode_image_without_classifier_is_insufficient(tmp_path, monkeypatch):
    monkeypatch.delenv("HF_IMAGE_MODEL_ID", raising=False)
    item = AnalysisInput(SourceType.IMAGE, media_path=_jpeg(tmp_path), media_mime="image/jpeg")
    result = analyze(item, AnalysisMode.REAL)
    assert result.simulated is False
    assert result.assessment == Assessment.INSUFFICIENT_EVIDENCE
    by_id = {o.detector_id: o for o in result.outcomes}
    assert by_id["image.metadata"].status == DetectorStatus.COMPLETED
    assert any("UnitTest Editor" in ev.detail for ev in by_id["image.metadata"].evidence)
    assert by_id["image.ela"].evidence[0].artifact_bytes.startswith(b"\x89PNG")
    hf = by_id["image.hf_classifier"]
    assert hf.status == DetectorStatus.UNAVAILABLE and "HF_IMAGE_MODEL_ID" in (hf.message or "")
    assert not any(ev.simulated for o in result.outcomes for ev in o.evidence)


def test_declared_synthetic_metadata_is_a_signal(tmp_path):
    xmp = (
        b"http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta><rdf:Description "
        b'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></x:xmpmeta>'
    )
    item = AnalysisInput(SourceType.IMAGE, media_path=_jpeg(tmp_path, xmp))
    result = analyze(item, AnalysisMode.REAL)
    assert result.assessment == Assessment.SIGNALS_DETECTED
    assert "Creator-declared synthetic origin" in result.summary


def test_real_text_has_no_detectors():
    result = analyze(AnalysisInput(SourceType.TEXT, text="Some claim"), AnalysisMode.REAL)
    assert result.assessment == Assessment.INSUFFICIENT_EVIDENCE
    assert result.score is None and result.suggest_fact_check


def test_detector_failure_is_reported_not_replaced():
    class Boom:
        id = "test.boom"
        supported = frozenset({SourceType.IMAGE})
        simulated = False

        def info(self):
            return ModelInfo(name="Boom", version="0")

        def availability(self):
            return True, None

        def analyze(self, item):
            raise OSError("disk on fire")

    outcome = run_detector(Boom(), AnalysisInput(SourceType.IMAGE))
    assert outcome.status == DetectorStatus.FAILED
    assert "disk on fire" in outcome.message
    assert outcome.evidence == []


def test_classifier_below_threshold_gives_no_signals():
    from verifyfeed_analysis.base import DetectorOutcome
    from verifyfeed_analysis.runner import aggregate

    ev = EvidenceItem(EvidenceKind.CLASSIFIER, "clf", "", score=0.2, contributes=True, data={"threshold": 0.6})
    result = aggregate([DetectorOutcome("x", DetectorStatus.COMPLETED, ModelInfo("x", "1"), evidence=[ev])])
    assert result.assessment == Assessment.NO_SIGNALS_FOUND


def test_metrics():
    m = binary_metrics([0, 0, 1, 1], [0.1, 0.6, 0.4, 0.9], 0.5)
    assert (m["tp"], m["fp"], m["tn"], m["fn"]) == (1, 1, 1, 1)
    assert m["accuracy"] == 0.5
    assert auroc([0, 1], [0.2, 0.8]) == 1.0
    with pytest.raises(ValueError):
        binary_metrics([], [], 0.5)
