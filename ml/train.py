"""Train AdaptLens's struggle classifier and page-difficulty model.

Usage (from the repo root):
    python ml/train.py ml/data/pilot/*.json       # train, print metrics, write ml/weights.json
    python ml/train.py --selftest                 # check the script on synthetic data
    python ml/train.py FILES --out other.json     # write somewhere else
    python ml/train.py FILES --include-adapted    # keep answers given while adaptations were on

Input: files exported from the dashboard (format in ml/collect/README.md).
Output: ml/weights.json, bundled into the extension at the next build.

Both models are logistic regression: a weight per feature plus a bias, turned
into a probability by the sigmoid. Features are already normalised to 0-1 by
the extension, so the weights here are used as they are in the browser.
"""

from __future__ import annotations

import argparse
import glob
import json
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict

FEATURE_VERSION = 1
FEATURE_NAMES = [
    "scrollBacksPerMin", "secondsPer100Words", "meanParagraphDwellSec", "zoomChanges", "zoomLevel",
    "selections", "tabSwitches", "hiddenFraction", "idleFraction", "textDensity",
    "avgLineLengthChars", "fleschPage", "fleschSection", "distractions",
]
PAGE_FEATURES = ["textDensity", "avgLineLengthChars", "fleschPage", "distractions"]

# Below these, a trained model would mostly fit noise: keep the hand-set prior instead.
MIN_SAMPLES = 30
MIN_PER_CLASS = 8

DEFAULT_OUT = Path(__file__).resolve().parent / "weights.json"


def load_samples(paths: list[str], include_adapted: bool) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """Reads exported files; returns X (n x 14), y (n), and the site of each sample."""
    rows, labels, sites = [], [], []
    skipped_version = skipped_adapted = 0
    seen_ids: set[str] = set()
    for path in paths:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if data.get("format") != "adaptlens-labels":
            raise SystemExit(f"{path}: not an AdaptLens labels export")
        if data.get("featureNames") != FEATURE_NAMES:
            raise SystemExit(f"{path}: feature list differs from this script's; update FEATURE_NAMES")
        for sample in data["samples"]:
            if sample["id"] in seen_ids:  # the same answer exported twice
                continue
            seen_ids.add(sample["id"])
            if sample["featureVersion"] != FEATURE_VERSION:
                skipped_version += 1
                continue
            if sample["activeAdaptations"] and not include_adapted:
                # Adaptations change the page (e.g. focus mode lowers distractions),
                # so these answers describe a different page from the one measured on load.
                skipped_adapted += 1
                continue
            rows.append(sample["features"])
            labels.append(int(sample["label"]))
            sites.append(sample["site"])
    if skipped_version:
        print(f"skipped {skipped_version} samples from another feature version")
    if skipped_adapted:
        print(f"skipped {skipped_adapted} samples answered with adaptations on (use --include-adapted to keep)")
    return np.array(rows, dtype=float).reshape(-1, len(FEATURE_NAMES)), np.array(labels, dtype=int), sites


def evaluate(X: np.ndarray, y: np.ndarray, name: str) -> dict:
    """Cross-validated metrics: every answer is predicted by a model that never saw it."""
    folds = int(min(5, np.bincount(y).min()))
    model = LogisticRegression(class_weight="balanced", C=1.0, max_iter=1000)
    cv = StratifiedKFold(n_splits=folds, shuffle=True, random_state=0)
    probabilities = cross_val_predict(model, X, y, cv=cv, method="predict_proba")[:, 1]
    predicted = (probabilities >= 0.5).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, predicted, labels=[0, 1]).ravel()
    metrics = {
        "folds": folds,
        "accuracy": round(float(accuracy_score(y, predicted)), 3),
        "f1": round(float(f1_score(y, predicted)), 3),
        "rocAuc": round(float(roc_auc_score(y, probabilities)), 3),
        "confusion": {"trueNegative": int(tn), "falsePositive": int(fp), "falseNegative": int(fn), "truePositive": int(tp)},
        "baselineAccuracy": round(float(max(y.mean(), 1 - y.mean())), 3),
    }
    print(f"\n{name} model ({folds}-fold cross-validation)")
    print(f"  accuracy {metrics['accuracy']}  (always guessing the common answer: {metrics['baselineAccuracy']})")
    print(f"  F1 {metrics['f1']}   ROC AUC {metrics['rocAuc']}")
    print(f"  confusion: said hard & was hard {tp}, said hard but was fine {fp}, missed {fn}, said fine & was fine {tn}")
    return metrics


def fit(X: np.ndarray, y: np.ndarray, names: list[str]) -> dict:
    """Final model on all data. class_weight='balanced' so a rare 'hard' answer still counts."""
    model = LogisticRegression(class_weight="balanced", C=1.0, max_iter=1000).fit(X, y)
    weights = [round(float(w), 4) for w in model.coef_[0]]
    print("  weights (positive = points towards struggling):")
    for name, weight in sorted(zip(names, weights), key=lambda pair: -abs(pair[1])):
        print(f"    {name:24s} {weight:+.3f}")
    return {"featureNames": names, "weights": weights, "bias": round(float(model.intercept_[0]), 4)}


def train(X: np.ndarray, y: np.ndarray, sites: list[str], out: Path, force: bool) -> dict:
    counts = np.bincount(y, minlength=2)
    print(f"{len(y)} answers ({counts[1]} hard, {counts[0]} not hard) from {len(set(sites))} sites")
    if (len(y) < MIN_SAMPLES or counts.min() < MIN_PER_CLASS) and not force:
        raise SystemExit(
            f"Too little data to train (need {MIN_SAMPLES}+ answers and {MIN_PER_CLASS}+ of each kind). "
            "Keeping the current weights. Use --force to train anyway."
        )
    page_columns = [FEATURE_NAMES.index(name) for name in PAGE_FEATURES]
    struggle_metrics = evaluate(X, y, "Struggle")
    struggle = fit(X, y, FEATURE_NAMES)
    page_metrics = evaluate(X[:, page_columns], y, "Page-difficulty")
    page = fit(X[:, page_columns], y, PAGE_FEATURES)
    result = {
        "format": "adaptlens-weights",
        "formatVersion": 1,
        "source": "trained",
        "note": "Trained by ml/train.py on labelling-mode answers. Metrics are cross-validated.",
        "featureVersion": FEATURE_VERSION,
        "struggle": struggle,
        "page": page,
        "metrics": {
            "trainedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "samples": int(len(y)),
            "hard": int(counts[1]),
            "sites": len(set(sites)),
            "struggle": struggle_metrics,
            "page": page_metrics,
        },
    }
    out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(f"\nwrote {out}. Rebuild the extension (npm run build) to ship it.")
    return result


def selftest() -> None:
    """Synthetic data drawn from known weights: training must find their signs again."""
    rng = np.random.default_rng(0)
    true_weights = np.array([3, 2.5, 0.5, 1, 0, 0.5, 0.5, 0, 0, 0.5, 1.5, -1, -2, 1.5])
    X = rng.random((400, len(FEATURE_NAMES)))
    p = 1 / (1 + np.exp(-(X @ true_weights - 3.2)))
    y = (rng.random(400) < p).astype(int)
    with tempfile.TemporaryDirectory() as folder:
        result = train(X, y, ["synthetic"] * len(y), Path(folder) / "weights.json", force=False)
    learned = np.array(result["struggle"]["weights"])
    strong = np.abs(true_weights) >= 1.5
    assert np.all(np.sign(learned[strong]) == np.sign(true_weights[strong])), "strong weights have the wrong sign"
    assert result["metrics"]["struggle"]["rocAuc"] > 0.75, "model should separate synthetic data well"
    assert len(result["page"]["weights"]) == len(PAGE_FEATURES)
    print("\nselftest passed")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("files", nargs="*", help="exported adaptlens-labels JSON files (globs allowed)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--include-adapted", action="store_true")
    parser.add_argument("--force", action="store_true", help="train even with very little data")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()

    if args.selftest:
        selftest()
        return
    # PowerShell does not expand globs, so do it here.
    paths = sorted({match for pattern in args.files for match in (glob.glob(pattern) or [pattern])})
    if not paths:
        parser.error("give at least one exported JSON file (or --selftest)")
    X, y, sites = load_samples(paths, args.include_adapted)
    if len(y) == 0:
        sys.exit("no usable samples")
    train(X, y, sites, args.out, args.force)


if __name__ == "__main__":
    main()
