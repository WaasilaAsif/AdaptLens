# AdaptLens

**A mixed-initiative intelligent user interface for adaptive cognitive accessibility on the web.**

AdaptLens is a Chrome extension (Manifest V3) that watches how you read, predicts when a page or section is hard for you, and adapts the page (spacing, focus mode, reading ruler, contrast, reader view), while explaining every change and letting you undo it. Everything runs on your device. No page content or behaviour data leaves the browser.

CS-337 HCI and Graphics, NUST SEECS — Waasila Asif (502395), Farida Mohammadi (543543)

---

## How it works

```
Sensing  →  User model  →  Struggle prediction  →  Adaptation engine  →  Initiative controller  →  UI + explanation
   ↑                                                                                                  │
   └──────────────────────── accept / undo feeds back into the user model ─────────────────────────────┘
```

| Component | What it does | Technique |
|---|---|---|
| Sensing | Logs scroll-backs, dwell time, zoom changes, selections, tab switches; scores page text density, line length, readability, clutter | Content script + DOM analysis |
| User model | Stated traits, learned preferences per site category, current struggle state | `chrome.storage.local` |
| Struggle prediction | Predicts whether the user is struggling right now, and how hard a page will be on load | Logistic regression trained on labelled pilot sessions |
| Adaptation engine | Picks which intervention to apply for this user, page type and state | Contextual bandit (Thompson sampling) |
| Initiative controller | Decides: do nothing, suggest, or adapt automatically | Confidence × interruption-cost thresholds + user's automation cap |
| Explanation layer | Says why each change happened; Undo and "Don't do this again" | Toast UI in a shadow root |

---

## Project structure

```
adaptlens/
├── manifest.json                # MV3 manifest (minimal permissions)
├── package.json
├── vite.config.ts               # Vite + @crxjs/vite-plugin
├── tsconfig.json
├── README.md
├── docs/
│   ├── architecture.md          # component diagram + data flow
│   ├── decisions.md             # why each technique was chosen (viva prep)
│   └── milestones.md            # progress log per milestone
├── src/
│   ├── background/
│   │   └── service-worker.ts    # message routing, model persistence, tab-category lookup
│   ├── content/
│   │   ├── index.ts             # entry: wires sensing → engine → interventions
│   │   ├── sensing/
│   │   │   ├── interaction.ts   # scroll-backs, dwell, zoom, selection, visibility
│   │   │   ├── page-analysis.ts # density, line length, Flesch score, clutter count
│   │   │   └── features.ts      # builds the feature vector every N seconds
│   │   ├── interventions/
│   │   │   ├── profiles.ts      # font, spacing, line height, contrast
│   │   │   ├── focus-mode.ts    # hide clutter, timed work sessions
│   │   │   ├── reading-ruler.ts
│   │   │   ├── low-vision.ts    # contrast + magnification
│   │   │   ├── reader-view.ts   # Mozilla Readability fallback
│   │   │   └── observer.ts      # MutationObserver re-applies changes on SPAs
│   │   └── ui/
│   │       ├── toast.ts         # explanation + Undo + "Don't do this again"
│   │       ├── suggestion-chip.ts
│   │       └── badge.ts         # active-adaptations indicator
│   ├── intelligence/
│   │   ├── user-model.ts        # traits, learned weights, current state
│   │   ├── classifier.ts        # logistic regression inference (weights from JSON)
│   │   ├── bandit.ts            # Thompson sampling per (site category, state)
│   │   ├── controller.ts        # wait / suggest / auto decision
│   │   ├── rules.ts             # cold-start defaults
│   │   └── site-category.ts     # news / docs / forum / other heuristic
│   ├── features/
│   │   ├── annotations/         # M8: highlights, notes, flag-an-element
│   │   ├── read-aloud/          # M8.5: read selected text aloud (on-device voices)
│   │   ├── hard-parts/          # A: hard-parts map (paragraph scoring, rail, early suggestions)
│   │   ├── explain/             # B: Explain card (WordNet definitions, Gemini Nano on-device, adaptive depth)
│   │   ├── audit/               # M9: axe-core runner + scoring
│   │   ├── ai/                  # M10: simplification, alt text
│   │   ├── captions/            # M11
│   │   ├── tabs/                # M12
│   │   └── sync/                # M13: WebCrypto encryption + sync client
│   ├── popup/                   # quick toggles, automation level, pause on site
│   ├── dashboard/               # model view, reset/export/delete, session logs
│   ├── onboarding/              # stated needs + why each permission
│   └── shared/
│       ├── types.ts
│       ├── storage.ts
│       └── messages.ts
├── ml/
│   ├── collect/                 # labelling mode: pilot sessions export JSON
│   ├── train.py                 # trains logistic regression, exports weights.json
│   ├── data/                    # pilot data (gitignored if it has personal info)
│   └── weights.json             # shipped model weights
├── tests/
│   ├── unit/                    # Vitest: bandit, classifier, controller, features
│   └── e2e/                     # Playwright: load extension, run on sample pages
└── sample-pages/                # local test pages (dense article, SPA, cluttered page)
```

---

## Setup

```bash
npm install
npm run dev        # builds to dist/ with hot reload
npm run build      # production build
npm test           # unit tests
npm run test:e2e   # Playwright end-to-end
```

Load in Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/`.

Train the classifier after collecting pilot data:

```bash
cd ml
pip install -r requirements.txt
python train.py data/*.json   # writes weights.json + prints accuracy
```

---

## Milestones and features

**Baseline = M1–M7, due Fri 12 Dec.** This is the working IUI: every part of the intelligence loop running end to end. M8–M13 build on it, in order.

| Milestone | Tier | Features |
|---|---|---|
| **M1 Scaffold** | Baseline | Repo, MV3 manifest, message passing, storage, sample pages, test setup |
| **M2 Interventions** | Baseline | Reading profiles (font, spacing, line height, contrast), focus mode + timed sessions, reading ruler, low-vision mode (contrast, magnification, focus indicators), migraine-friendly mode (calm colours, no motion, warm tint; added after M7), reader view fallback, SPA re-apply |
| **M3 Sensing** | Baseline | Interaction signals (scroll-backs, dwell, zoom, selection, tab switches, cursor idle), page analysis (density, line length, readability, clutter), feature vector, labelling mode for pilot data |
| **M4 User model + prediction** | Baseline | User model (traits, learned preferences, current state), cold-start rules, site category, struggle classifier, page-difficulty prediction on load |
| **M5 Adaptation + initiative** | Baseline | Contextual bandit, mixed-initiative controller, automation levels + user cap, pause on site |
| **M6 Interface** | Baseline | Explanation toast with Undo / "Don't do this again", suggestion chip, status badge, popup, onboarding with permission explanations, dashboard model controls (view, reset, export, delete) |
| **M7 Tests + hardening** | Baseline | Unit + E2E tests, real-site breakage check, architecture and decisions docs |
| **M8 Annotations** | Planned | Highlights and notes saved per page, flag-an-element tool for accessibility issues |
| **M8.5 Read aloud** | Done | Select text → "Read aloud" button (or Alt+Shift+R); on-device voices only, with speed, pitch, voice (grouped by language, Try voice) and pause/stop; each sentence is highlighted while it is read; also works in reader view and from the keyboard |
| **A Hard-parts map** | Done (19 Dec) | Marks at the right edge where the page gets hard (sentence length, word length, packing, page difficulty); click or Enter jumps there; the reason on hover; read parts turn grey; listed in the feature panel; a hard part just ahead can lead to a suggestion (never an automatic change). Known issues: English-only scoring; on edge-to-edge text the marks cover a few pixels. |
| **B Explain this** | Done (19 Dec) | Select text → **Explain** (or Alt+Shift+E, also in reader view): a card next to it with a WordNet 3.1 definition at once, and "Explain more" from Gemini Nano running on this device, streamed, at a depth (Simple / Normal / Detailed) learned per kind of site. Read aloud, Copy, follow-up questions, Save as note. Credits and licence in the dashboard's About. Known issues: English only; brand-new words and names are not in the 82,000-word list; a cold model takes about 10 s. |
| **C Requests in your own words** | Done (19 Dec) | **Alt+Shift+K** opens a command box: type what you need ("this is too cluttered", "make the text bigger", "read this to me") or an action's name. An on-device intent classifier (TF-IDF + logistic regression, trained in `ml/train_intents.py`) maps the words to one of 9 requests; adaptations go through the same bandit and controller as everything else, and the bandit learns per request which adaptation this reader keeps (for "too cluttered": focus mode or reader view). When unsure it asks "Did you mean…?" and keeps the reader's pick as a new labelled example on the device. Known issues: English only so far (153 seed phrases, cross-validated accuracy 0.68); Urdu and Farsi phrases to be added by the team. |
| **Themes** | Done (19 Dec) | AdaptLens's own look is the reader's choice: Ink & Teal (default), Reading Room or Ink Blue, each light (default), dark or matching the system. Dashboard → Appearance, or onboarding. Every colour is derived from three base colours per theme and contrast-checked in a unit test. |
| **E Study sessions** | Done (19 Dec) | "Start studying" (toolbar button or command box) opens a short to-do list bottom-right: one task per line, with an optional time ("Read chapter 3, 25 min"). Start a task and its timer runs in the focus timer card with focus mode on; Done checks it off and offers the next task. A focus coach turns signals AdaptLens already measures (coming back after being away, tab switches, idle time, no progress down the page) into a drift score; when the reader drifts, the initiative controller decides whether to nudge ("Lost the thread? You were on 'Read chapter 3'.", with Back to it); "Not now" counts as undo and the coach backs off. Long pages offer "Continue where you left off", with or without a session. Known issues: the drift weights are reasoned, not fitted. Session summary, notes export and an insights page are future work. |
| **M9 Audit dashboard** | Planned | axe-core WCAG audit per site, accessibility score, flagged issues grouped per site, exportable report |
| **M10 On-device AI** | Planned | Text simplification shown beside the original, generated alt text for unlabelled images (marked auto-generated) |
| **M11 Captions** | Stretch | Live captions for uncaptioned video |
| **M12 Tab management** | Stretch | Group open tabs by topic, suggest saving idle tabs as a session |
| **M13 Sync + sharing** | Stretch | End-to-end encrypted profile sync, opt-in anonymised per-site settings for cold start |

---

## Task distribution (Dec 6 – Dec 12)

| Day | Waasila (intelligence + integration) | Farida (interventions + UI) |
|---|---|---|
| **Sat 6** | Repo, scaffold, manifest, message types; Figma screens for popup, toast, dashboard | Reading profiles, focus mode, MutationObserver for SPAs |
| **Sun 7** | Sensing layer + feature vector; labelling mode for pilot | Reading ruler, low-vision mode, reader view |
| **Mon 8** | Run pilot sessions (5–8 people, 15 min each); user model + cold-start rules | Popup UI, badge, onboarding with permission explanations |
| **Tue 9** | Train classifier, ship weights, page-difficulty prediction | Toast + suggestion chip UI; wire Undo / "Don't do this again" |
| **Wed 10** | Bandit + initiative controller + automation levels | Dashboard: model view, reset, export, delete |
| **Thu 11** | Integration: full loop end to end; unit tests | E2E tests on sample pages; fix site-breakage bugs |
| **Fri 12** | Demo script, `docs/decisions.md`, bug fixes | Demo recording, screenshots, bug fixes |

**Both, every evening:** review Claude Code's changes, test in Chrome, commit.

### After the baseline

| Milestone | Owner | Target |
|---|---|---|
| M8 Annotations | Farida | Week 2 |
| M8.5 Read aloud | Either | Week 2 |
| M9 Audit dashboard | Farida | Week 2 |
| M10 On-device AI | Waasila | Week 3 |
| M11 Captions | Either | If time |
| M12 Tab management | Waasila | If time |
| M13 Sync + sharing | Waasila | If time (needs a small server) |

The user study (no extension vs static settings vs AdaptLens; reading time, comprehension, NASA-TLX, SUS) runs once M10 is done, or on the baseline if the deadline comes first.

---

## Privacy

- All logs, model weights and profiles live in `chrome.storage.local`.
- No network requests from the extension. No accounts.
- Permissions: `storage`, `activeTab`, `scripting`. Content scripts run on `<all_urls>` only after onboarding consent.
- Users can view, reset, export and delete everything the model has learned from the dashboard.
- Highlights and notes (M8) are the one place a page address and page words are stored: that is needed to show a highlight again. They stay on the device and can be deleted one by one or all at once.
- Study sessions (E) keep the to-do list (task text, time, done) and the reader's place on long pages under a hash of the address (not the address) plus the first words of the paragraph, for 30 days; the dashboard can forget them all.

---

## Use of AI tools

Claude Code was used as a coding assistant under the team's direction. All changes were reviewed, tested and committed by the team.

---

## Future work

- **Study sessions (E):** a summary card at the end of a session (time focused, drift moments, highlights
  made) with "Export highlights as notes" as Markdown; an insights page with charts over sessions; session
  and break lengths learned from when this reader's focus drops. Dropped from the demo scope on 19 Dec.
