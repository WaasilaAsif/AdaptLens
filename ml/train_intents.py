"""Train AdaptLens's intent classifier for typed requests (feature C).

Usage (from the repo root):
    python ml/train_intents.py                     # train on ml/intents/intents.csv, write ml/intents/model.json
    python ml/train_intents.py --data more.csv     # other phrases (same columns)
    python ml/train_intents.py --selftest          # check the exporter against scikit-learn
    python ml/train_intents.py --examiner my.csv   # another examiner test file

Examiner test: ml/intents/examiner.csv (same columns), phrases written by the
team that are NEVER used for training. The script refuses to run if one of
them is also in the training data, and reports their accuracy separately.

Input: a CSV with columns text,intent,language,author. One phrase per row, in
any language (en, ur for Urdu in Urdu script or Roman Urdu, fa for Farsi).

Model, in plain words:
  1. TF-IDF features from words and word pairs (so "too bright" counts as one
     clue) and from 2- to 4-letter pieces of each word (so "clutterd" and
     "cluttered" look alike, and Roman Urdu spellings that vary still match).
     Each block is scaled to length 1 (L2) and the two are put side by side.
  2. Multinomial logistic regression: one weight per feature and intent;
     softmax turns the scores into probabilities that add up to 1.

The export holds the vocabularies, the IDF weights and the coefficients, so
src/intelligence/intents.ts computes the same probabilities in the browser.
It also holds fixed check phrases with their probabilities, which a unit test
compares with the TypeScript result.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix
from sklearn.model_selection import StratifiedKFold, cross_val_predict, train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline

ROOT = Path(__file__).resolve().parent
DEFAULT_DATA = ROOT / "intents" / "intents.csv"
DEFAULT_OUT = ROOT / "intents" / "model.json"
DEFAULT_EXAMINER = ROOT / "intents" / "examiner.csv"
# The same names as COMMAND_ACTIONS in src/shared/types.ts.
KNOWN_INTENTS = {
    "declutter", "focus", "bigger-text", "more-contrast", "easier-reading",
    "too-bright", "read-aloud", "explain", "undo", "restore", "study",
}
FORMAT_VERSION = 1
SEED = 7
# Strong enough to fit ~150 short phrases, weak enough not to memorise them.
C = 10.0
DIGITS = 6
CHECK_PHRASES = [
    "this page is too cluttered",
    "i cant focus at all",
    "make the text bigger",
    "the text is too pale",
    "read this to me",
    "explain this",
    "undo",
    "its way too bright",
    "the letters keep jumbling",
    "reset the page",
    "hello",
]


def word_vectorizer() -> TfidfVectorizer:
    # Python's \w is alphanumeric (str.isalnum) or "_"; the TypeScript side uses
    # [\p{L}\p{N}_], which matches for Latin, Urdu and Farsi letters and digits.
    return TfidfVectorizer(analyzer="word", ngram_range=(1, 2), lowercase=True, token_pattern=r"(?u)\b\w\w+\b")


def char_vectorizer() -> TfidfVectorizer:
    return TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), lowercase=True)


def make_model() -> Pipeline:
    features = FeatureUnion([("words", word_vectorizer()), ("chars", char_vectorizer())])
    # scikit-learn 1.10 renamed C to alpha = 1 / C; older versions only know C.
    strength = {"alpha": 1 / C} if "alpha" in LogisticRegression().get_params() else {"C": C}
    classifier = LogisticRegression(max_iter=5000, class_weight="balanced", **strength)
    return Pipeline([("features", features), ("classifier", classifier)])


def same_text(text: str) -> str:
    """How phrases are compared for overlap: case, spacing and punctuation ignored."""
    return " ".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def per_intent_lines(labels: list[str], truth: list[str], predicted: list[str], languages: list[str]) -> None:
    """Accuracy per intent, overall and per language."""
    langs = sorted(set(languages))
    print("  per intent" + "".join(f"   {lang:>9}" for lang in ["all", *langs]))
    for label in labels:
        cells = []
        for lang in ["all", *langs]:
            picked = [k for k, t in enumerate(truth) if t == label and (lang == "all" or languages[k] == lang)]
            cells.append(f"{accuracy_score([truth[k] for k in picked], [predicted[k] for k in picked]):.2f} ({len(picked):>2})" if picked else "        -")
        print(f"  {label:>15} " + " ".join(f"{c:>11}" for c in cells))


def load(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as handle:
        rows = [row for row in csv.DictReader(handle)]
    if not rows:
        return []
    missing = {"text", "intent", "language", "author"} - set(rows[0].keys())
    if missing:
        sys.exit(f"{path}: missing columns {sorted(missing)}")
    rows = [row for row in rows if (row["text"] or "").strip() and (row["intent"] or "").strip()]
    # Hand-edited sheets pick up "Focus" or "ur " easily; each would become a
    # new intent or language. Tidy them, and stop on a name the extension
    # does not know (it would silently ignore that intent).
    for row in rows:
        row["text"] = row["text"].strip()
        row["intent"] = row["intent"].strip().lower()
        row["language"] = (row["language"] or "").strip().lower()
    unknown = sorted({row["intent"] for row in rows} - KNOWN_INTENTS)
    if unknown:
        sys.exit(f"{path}: unknown intent names {unknown}; the extension knows {sorted(KNOWN_INTENTS)}")
    return rows


def export(model: Pipeline) -> dict:
    union: FeatureUnion = model.named_steps["features"]
    classifier: LogisticRegression = model.named_steps["classifier"]
    blocks = []
    for name, vectorizer in union.transformer_list:
        vocabulary = sorted(vectorizer.vocabulary_.items(), key=lambda item: item[1])
        blocks.append({
            "name": name,
            "analyzer": vectorizer.analyzer,
            "ngram": list(vectorizer.ngram_range),
            "terms": [term for term, _ in vocabulary],
            "idf": [round(float(value), DIGITS) for value in vectorizer.idf_],
        })
    coef = classifier.coef_
    intercept = classifier.intercept_
    return {
        "format": FORMAT_VERSION,
        "intents": [str(label) for label in classifier.classes_],
        "blocks": blocks,
        # One row per intent, over the word block's features then the char block's.
        "coef": [[round(float(value), DIGITS) for value in row] for row in coef],
        "intercept": [round(float(value), DIGITS) for value in intercept],
    }


# --- the same maths as the browser, from the exported numbers -----------------------

def _char_wb(text: str, low: int, high: int) -> list[str]:
    grams: list[str] = []
    for word in text.split():
        word = f" {word} "
        length = len(word)
        for n in range(low, high + 1):
            offset = 0
            grams.append(word[offset:offset + n])
            while offset + n < length:
                offset += 1
                grams.append(word[offset:offset + n])
            if offset == 0:
                break
    return grams


def _word_grams(text: str, low: int, high: int) -> list[str]:
    import re
    tokens = re.findall(r"(?u)\b\w\w+\b", text)
    grams: list[str] = []
    for n in range(low, high + 1):
        grams.extend(" ".join(tokens[i:i + n]) for i in range(len(tokens) - n + 1))
    return grams


def exported_probabilities(exported: dict, text: str) -> list[float]:
    import re
    lowered = text.lower()
    features: list[float] = []
    for block in exported["blocks"]:
        index = {term: i for i, term in enumerate(block["terms"])}
        low, high = block["ngram"]
        if block["analyzer"] == "char_wb":
            grams = _char_wb(re.sub(r"\s\s+", " ", lowered), low, high)
        else:
            grams = _word_grams(lowered, low, high)
        vector = np.zeros(len(block["terms"]))
        for gram, count in Counter(grams).items():
            if gram in index:
                vector[index[gram]] = count * block["idf"][index[gram]]
        norm = np.linalg.norm(vector)
        features.extend((vector / norm if norm > 0 else vector).tolist())
    scores = np.array(exported["coef"]) @ np.array(features) + np.array(exported["intercept"])
    scores -= scores.max()
    probabilities = np.exp(scores) / np.exp(scores).sum()
    return [round(float(p), DIGITS) for p in probabilities]


# --- report -----------------------------------------------------------------------

def print_confusion(labels: list[str], truth: list[str], predicted: list[str]) -> None:
    matrix = confusion_matrix(truth, predicted, labels=labels)
    short = [label[:9] for label in labels]
    print("  confusion (rows: true, columns: predicted)")
    print("  " + " " * 15 + " ".join(f"{name:>9}" for name in short))
    for label, row in zip(labels, matrix):
        print(f"  {label:>15} " + " ".join(f"{value:>9}" for value in row))


def examine(model: Pipeline, rows: list[dict[str, str]], labels: list[str]) -> float:
    """Accuracy of the shipped model on the examiner phrases (never trained on)."""
    texts = [row["text"] for row in rows]
    truth = [row["intent"] for row in rows]
    languages = [row["language"] for row in rows]
    predicted = list(model.predict(texts))
    accuracy = float(accuracy_score(truth, predicted))
    print(f"\nExaminer test ({len(rows)} phrases, never trained on): accuracy {accuracy:.3f}")
    for language in sorted(set(languages)):
        picked = [k for k, l in enumerate(languages) if l == language]
        print(f"  {language}: {accuracy_score([truth[k] for k in picked], [predicted[k] for k in picked]):.3f} on {len(picked)} phrases")
    per_intent_lines(sorted(set(labels) | set(truth)), truth, predicted, languages)
    for text, want, got in zip(texts, truth, predicted):
        if want != got:
            print(f"  wrong: {text!r}: {want} -> {got}")
    return accuracy


def train(rows: list[dict[str, str]], out: Path, examiner: list[dict[str, str]] | None = None) -> dict:
    texts = [row["text"] for row in rows]
    intents = [row["intent"] for row in rows]
    languages = [row["language"] for row in rows]
    labels = sorted(set(intents))
    counts = Counter(intents)
    if examiner:
        unknown = sorted({row["intent"] for row in examiner} - set(labels))
        if unknown:
            sys.exit(f"examiner file has intents with no training phrases: {unknown}")
        seen = {same_text(t) for t in texts}
        overlap = [row["text"] for row in examiner if same_text(row["text"]) in seen]
        if overlap:
            sys.exit(f"examiner phrases must never be used in training; also in the training data: {overlap}")
    print(f"{len(rows)} phrases, {len(labels)} intents, languages: {dict(Counter(languages))}")

    # Held-out test set: a quarter of the phrases, stratified by intent (and
    # language, when every pair has enough phrases), never seen in training.
    strata = [f"{i}|{l}" for i, l in zip(intents, languages)]
    if min(Counter(strata).values()) < 2:
        strata = intents
    train_idx, test_idx = train_test_split(range(len(rows)), test_size=0.25, random_state=SEED, stratify=strata)
    model = make_model().fit([texts[i] for i in train_idx], [intents[i] for i in train_idx])
    predicted = model.predict([texts[i] for i in test_idx])
    truth = [intents[i] for i in test_idx]
    print(f"\nHeld-out test ({len(test_idx)} phrases): accuracy {accuracy_score(truth, predicted):.3f}")
    for language in sorted(set(languages)):
        picked = [k for k, i in enumerate(test_idx) if languages[i] == language]
        if picked:
            acc = accuracy_score([truth[k] for k in picked], [predicted[k] for k in picked])
            print(f"  {language}: {acc:.3f} on {len(picked)} phrases")
    per_intent_lines(labels, truth, list(predicted), [languages[i] for i in test_idx])
    print_confusion(labels, truth, list(predicted))
    wrong = [(texts[i], intents[i], p) for i, p in zip(test_idx, predicted) if p != intents[i]]
    for text, want, got in wrong:
        print(f"  wrong: {text!r}: {want} -> {got}")

    # Small data: 5-fold cross-validation gives a steadier number than one split.
    folds = min(5, min(counts.values()))
    cv = cross_val_predict(make_model(), texts, intents, cv=StratifiedKFold(folds, shuffle=True, random_state=SEED))
    print(f"\n{folds}-fold cross-validation: accuracy {accuracy_score(intents, cv):.3f}")
    per_intent = {label: accuracy_score([t for t in intents if t == label], [c for t, c in zip(intents, cv) if t == label]) for label in labels}
    for language in sorted(set(languages)):
        picked = [k for k, l in enumerate(languages) if l == language]
        print(f"  {language}: {accuracy_score([intents[k] for k in picked], [cv[k] for k in picked]):.3f} on {len(picked)} phrases")
    needs_more = [label for label, acc in per_intent.items() if acc < 0.9 or counts[label] < 15]
    per_intent_lines(labels, intents, list(cv), languages)
    print_confusion(labels, intents, list(cv))
    print(f"  intents that need more phrases: {', '.join(needs_more) or 'none'}")
    for language in sorted(set(languages)):
        thin = [label for label in labels if sum(1 for i, l in zip(intents, languages) if i == label and l == language) < 15]
        if thin:
            print(f"  {language}: fewer than 15 phrases for {', '.join(thin)}")

    # The shipped model learns from every phrase.
    final = make_model().fit(texts, intents)
    exported = export(final)
    reference = final.predict_proba(CHECK_PHRASES)
    checks = []
    for text, sk in zip(CHECK_PHRASES, reference):
        mine = exported_probabilities(exported, text)
        if max(abs(a - b) for a, b in zip(mine, sk)) > 1e-3:
            sys.exit(f"export does not reproduce scikit-learn on {text!r}")
        checks.append({"text": text, "probabilities": mine})
    exported["checks"] = checks
    examiner_accuracy = examine(final, examiner, labels) if examiner else None
    exported["trained"] = {
        "phrases": len(rows),
        "languages": dict(Counter(languages)),
        "heldOutAccuracy": round(float(accuracy_score(truth, predicted)), 3),
        "cvAccuracy": round(float(accuracy_score(intents, cv)), 3),
    }
    if examiner_accuracy is not None:
        exported["trained"]["examinerAccuracy"] = round(examiner_accuracy, 3)
    out.write_text(json.dumps(exported, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    features = sum(len(block["terms"]) for block in exported["blocks"])
    print(f"\nWrote {out} ({out.stat().st_size / 1024:.0f} kB, {features} features)")
    return exported


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--examiner", type=Path, default=DEFAULT_EXAMINER)
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()
    examiner = load(args.examiner) if args.examiner.exists() else []
    if not examiner:
        print(f"(no examiner phrases yet in {args.examiner})")
    if args.selftest:
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            train(load(args.data), Path(folder) / "model.json", examiner)
        print("selftest ok")
        return
    train(load(args.data), args.out, examiner)


if __name__ == "__main__":
    main()
