# Commands: build, test and train AdaptLens

Every command runs in PowerShell from the project folder (`D:\AdaptLens`).
After **any** build: `chrome://extensions` → AdaptLens → reload (↻), then
reload the pages you have open.

## 1. Once per laptop

```powershell
npm install
```

```powershell
python -m pip install -r ml/requirements.txt
```

The second one is only needed for training (numpy, scikit-learn). Check it
worked: `python -c "import sklearn; print(sklearn.__version__)"`.

Load the extension once: `chrome://extensions` → Developer mode on → **Load
unpacked** → choose the `dist` folder.

## 2. Get the latest code

```powershell
git switch main
```

```powershell
git pull --ff-only origin main
```

```powershell
npm install
```

(`npm install` again only matters if `package.json` changed; it is safe to run
every time.)

## 3. Builds

| Scenario | Command | What you get |
|---|---|---|
| **The demo / presentation** | `npm run build` | Release build in `dist/`. No "(dev build)" tag; focus sessions 15/25/45 min. |
| Testing by hand, short timers | `npm run build:dev` | Dev build: "(dev build)" in the popup title, a 1-minute focus session, labelling every 10 s, timing lines in the page console. |
| Working on the code | `npm run dev` | Rebuilds on every save (leave it running). Reload the extension after changes to the background or manifest. |
| Sample pages for the demo and tests | `npm run samples` | Serves `sample-pages/` at http://localhost:5500. Leave the terminal open. |

**Always finish with `npm run build`** before presenting: `npm run check:sites`
and `npm run build:dev` leave a dev build in `dist/`.

## 4. Tests

| Scenario | Command | Time |
|---|---|---|
| Types are right | `npm run typecheck` | 20 s |
| Unit tests | `npm test` | 10 s |
| Everything end to end (builds the release first) | `npm run test:e2e` | 10–15 min |
| One E2E file | `npm run build`, then `npx playwright test tests/e2e/study.spec.ts` | 1–2 min |
| Undo leaves every page exactly as it was | `npm run check:undo` | 1 min |
| Real websites (needs internet; leaves a dev build) | `npm run check:sites`, then `npm run build` | 4 min |
| Demo story rehearsal (`docs/compare-present-dramatic.md`; must say 9 passed) | `npm run build`, then `npx playwright test -c playwright.demo.config.ts` | 1.5 min |
| Demo story on real sites (Wikipedia, the Guardian; needs internet; must say 4 passed) | `npm run build`, then `npx playwright test -c playwright.demo-sites.config.ts` | 2 min |

Before committing: `npm run typecheck`, `npm test`, `npm run test:e2e`.

## 5. Training the command box (typed requests)

The phrases are in `ml/intents/intents.csv` (columns `text,intent,language,author`).
Intents: `declutter`, `focus`, `bigger-text`, `more-contrast`, `easier-reading`,
`too-bright`, `read-aloud`, `explain`, `undo`, `restore`, `study`. Languages:
`en`, `ur`, `fa`. The script tidies capital letters and spaces itself and
stops with a clear message on an intent name the extension doesn't know.

| Scenario | Command |
|---|---|
| **Retrain after adding phrases** (writes `ml/intents/model.json` and prints accuracy per intent and language) | `$env:PYTHONIOENCODING = 'utf-8'; python ml/train_intents.py` |
| Check phrases before saying them on stage | `python ml/check_phrases.py "set a timer" "timer laga do" "ads hatao please"` |
| Try new phrases without touching the shipped model | `$env:PYTHONIOENCODING = 'utf-8'; python ml/train_intents.py --out $env:TEMP\trial-model.json` |
| Check that the exported model matches scikit-learn | `python ml/train_intents.py --selftest` |
| Examiner test (phrases never trained on, in `ml/intents/examiner.csv`) | runs automatically with the retrain once that file has rows |

Then **rebuild** (`npm run build`) and reload the extension: the model is
bundled into the extension at build time. After retraining, run `npm test`
(it checks the demo phrases, including the study ones).

Go back to the previous model: `git restore ml/intents/model.json`, then
`npm run build`.

`ACT` in `check_phrases.py` means the extension acts straight away (50 % or
more); `ASK` means it shows "Did you mean…?".

## 6. Training the struggle classifier (labelled reading data)

1. Build with `npm run build:dev` (labelling every 10 s is dev-only) or use the
   release build (every 60 s).
2. Popup → Research tools → **Labelling mode**. Read; answer "Is this section
   hard to read?". At least 50 answers per person, both Yes and No.
3. Dashboard → **Export JSON** (labels) → put the files in `ml/data/pilot/`
   (git-ignored, personal data).
4. Train:

| Scenario | Command |
|---|---|
| Train and write `ml/weights.json` | `python ml/train.py ml/data/pilot/*.json` |
| Keep answers given while adaptations were on | `python ml/train.py ml/data/pilot/*.json --include-adapted` |
| Write somewhere else to compare first | `python ml/train.py ml/data/pilot/*.json --out $env:TEMP\weights-trial.json` |
| Check the script on made-up data | `python ml/train.py --selftest` |

The script expands `*.json` itself, so this works in PowerShell too.
Then `npm run build` and reload the extension.

## 7. Quick scenarios

| I want to… | Run |
|---|---|
| Present tomorrow | `git pull --ff-only origin main`, `npm install`, `npm run build`, reload the extension, `npm run samples`. Then the checklist in `docs/compare-present.md`. |
| Add phrases and see them work in Chrome | Edit `intents.csv` → retrain (section 5) → `python ml/check_phrases.py "…"` → `npm run build` → reload → Alt+Shift+K. |
| Check nothing broke | `npm run typecheck`; `npm test`; `npm run test:e2e`. |
| Go back to a build that worked | `chrome://extensions` → Load unpacked → `release\stable-final` (or another folder in `release\`). Remove the other AdaptLens first so only one is loaded. |
| See which shortcuts exist | `cheat.md` |
