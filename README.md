# AdaptLens

**An intelligent browser extension that watches how you read, notices when a page is hard for you, and adapts it — then explains every change and lets you undo it.**

Everything runs on your device. No page content or behaviour data ever leaves the browser.

<sub>Chrome Extension · Manifest V3 · TypeScript + React · on-device ML</sub>
<br/>
<sub>CS-337 HCI & Graphics, NUST SEECS — Waasila Asif (502395) · Farida Mohammadi (543543)</sub>

---

<p align="center">
  <img src="docs/screenshots/themes/ink-teal-light-explain-card.png" width="48%" alt="Explain card: select any text for an instant definition" />
  <img src="docs/screenshots/themes/ink-teal-light-dashboard.png" width="48%" alt="Dashboard: see and control everything the model has learned" />
</p>

## What it does

AdaptLens is a mixed-initiative interface: it works *with* you rather than forcing changes on you. As you read, it senses signs of struggle, predicts difficulty, and chooses the lightest helpful response — do nothing, quietly suggest, or adapt the page — always within an automation cap you set, and always reversible.

- **Reads the signals.** Scroll-backs, dwell time, zoom, selections, tab switches — plus page density, line length, readability and clutter.
- **Adapts the page.** Reading profiles (font, spacing, contrast), focus mode, reading ruler, low-vision and migraine-friendly modes, reader view.
- **Explains itself.** Every change comes with a reason, an **Undo**, and a **"Don't do this again."**
- **Learns you.** A per-site model remembers what you keep and what you reject.

## Highlights

| | |
|---|---|
| **Hard-parts map** | Marks at the page edge show where reading gets hard; click to jump, hover for the reason, read sections fade to grey. |
| **Explain this** | Select text for an instant WordNet definition, with "Explain more" powered by on-device Gemini Nano at a depth it learns per site. |
| **Say it in your words** | `Alt+Shift+K` opens a command box — "this is too cluttered", "make the text bigger", "read this to me" — mapped to actions by an on-device intent classifier. |
| **Read aloud** | Sentence-by-sentence highlighting, on-device voices, speed/pitch/voice controls. |
| **Study sessions** | A to-do list with per-task timers and a focus coach that nudges you back when your attention drifts. |
| **Themes** | Ink & Teal, Reading Room, or Ink Blue — each in light, dark, or system, every colour contrast-checked. |

## A look around

<p align="center">
  <img src="docs/screenshots/themes/ink-teal-light-popup.png" width="32%" alt="Popup: quick toggles and automation level" />
  <img src="docs/screenshots/themes/ink-teal-light-command-box.png" width="32%" alt="Command box: ask in your own words" />
  <img src="docs/screenshots/themes/ink-teal-light-toast.png" width="32%" alt="Explanation toast with Undo" />
</p>
<p align="center">
  <img src="docs/screenshots/themes/ink-teal-light-rail.png" width="32%" alt="Hard-parts map rail" />
  <img src="docs/screenshots/themes/ink-teal-light-selection-toolbar.png" width="32%" alt="Selection toolbar" />
  <img src="docs/screenshots/themes/ink-teal-light-dashboard-appearance.png" width="32%" alt="Appearance settings" />
</p>

**Dark mode & other themes**

<p align="center">
  <img src="docs/screenshots/themes/ink-teal-dark-explain-card.png" width="32%" alt="Ink & Teal, dark" />
  <img src="docs/screenshots/themes/reading-room-light-explain-card.png" width="32%" alt="Reading Room, light" />
  <img src="docs/screenshots/themes/ink-blue-dark-explain-card.png" width="32%" alt="Ink Blue, dark" />
</p>

## How it works

```
Sensing → User model → Struggle prediction → Adaptation → Initiative controller → UI + explanation
   ↑                                                                                      │
   └───────────────── accept / undo feeds back into the user model ──────────────────────┘
```

| Stage | Technique |
|---|---|
| Sensing | Content script + DOM analysis |
| User model | Stated traits + learned preferences in `chrome.storage.local` |
| Struggle prediction | Logistic regression on labelled pilot sessions |
| Adaptation engine | Contextual bandit (Thompson sampling) |
| Initiative controller | Confidence × interruption-cost, capped by your automation setting |

## Getting started

```bash
npm install
npm run dev      # build to dist/ with hot reload
npm run build    # production build
npm test         # unit tests (Vitest)
npm run test:e2e # end-to-end (Playwright)
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/`.

Retrain the classifier from pilot data:

```bash
cd ml && pip install -r requirements.txt
python train.py data/*.json   # writes weights.json + prints accuracy
```

## Privacy

- All logs, model weights and profiles stay in `chrome.storage.local`. **No network requests, no accounts.**
- Minimal permissions: `storage`, `activeTab`, `scripting`. Content scripts run only after onboarding consent.
- View, reset, export or delete everything the model has learned, any time, from the dashboard.

## Tech

TypeScript · React · Vite + `@crxjs/vite-plugin` · Vitest · Playwright · `@mozilla/readability` · on-device Gemini Nano · Python (scikit-learn) for model training.

<sub>Built with Claude Code as a coding assistant, under the team's direction. All changes were reviewed, tested and committed by the team.</sub>
