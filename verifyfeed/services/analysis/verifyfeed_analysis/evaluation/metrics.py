"""Binary-classification metrics computed from real predictions (no defaults)."""

from __future__ import annotations


def binary_metrics(labels: list[int], scores: list[float], threshold: float) -> dict[str, float | int]:
    if len(labels) != len(scores) or not labels:
        raise ValueError("labels and scores must be non-empty and the same length")
    tp = fp = tn = fn = 0
    for y, s in zip(labels, scores, strict=True):
        pred = 1 if s >= threshold else 0
        if pred and y:
            tp += 1
        elif pred and not y:
            fp += 1
        elif not pred and y:
            fn += 1
        else:
            tn += 1
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {
        "n": len(labels),
        "positives": sum(labels),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "accuracy": round((tp + tn) / len(labels), 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "false_positive_rate": round(fp / (fp + tn), 4) if fp + tn else 0.0,
        "auroc": round(auroc(labels, scores), 4),
    }


def auroc(labels: list[int], scores: list[float]) -> float:
    """Mann-Whitney U formulation, with ties counted as half."""
    pos = [s for y, s in zip(labels, scores, strict=True) if y]
    neg = [s for y, s in zip(labels, scores, strict=True) if not y]
    if not pos or not neg:
        return float("nan")
    wins = 0.0
    for p in pos:
        for n in neg:
            wins += 1.0 if p > n else 0.5 if p == n else 0.0
    return wins / (len(pos) * len(neg))
