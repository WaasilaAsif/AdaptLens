"""Check typed phrases against the trained command-box model, as the extension would.

Usage (from the repo root):
    python ml/check_phrases.py "set a timer" "timer laga do" "ads hatao please"

For each phrase: ACT (the extension acts straight away, probability >= 0.50)
or ASK ("Did you mean...?"), with the top three intents. Reads
ml/intents/model.json, so run it after training.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_intents import exported_probabilities  # noqa: E402  (same arithmetic as the browser)

ACT_AT = 0.5  # the same as ACT_AT in src/intelligence/intents.ts


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Urdu and Farsi letters on a Windows console
    phrases = sys.argv[1:]
    if not phrases:
        sys.exit(__doc__)
    model_path = Path(__file__).resolve().parent / "intents" / "model.json"
    model = json.loads(model_path.read_text(encoding="utf-8"))
    for phrase in phrases:
        ranked = sorted(zip(exported_probabilities(model, phrase), model["intents"]), reverse=True)[:3]
        verdict = "ACT" if ranked[0][0] >= ACT_AT else "ASK"
        others = ", ".join(f"{name} {p:.2f}" for p, name in ranked[1:])
        print(f"{verdict} {ranked[0][0]:.2f} {ranked[0][1]:<15} | {phrase}   (next: {others})")


if __name__ == "__main__":
    main()
