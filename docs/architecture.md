# Architecture

AdaptLens is a Chrome Manifest V3 extension. Everything runs in the browser
on the user's device: there is no server, no account and no network request
from the extension.

- **Part A** answers the project questions: team, features and constraints,
  tech stack, the pipeline, the kind of intelligence, accessibility and HCI,
  ethics and privacy, how it evolves, and limitations.
- **Part B** is the technical reference: runtime contexts, messages, storage,
  "what happens when…", robustness, the file map and testing.

The maths behind each model, and why it was chosen, is in `docs/decisions.md`
(viva quick reference at the top).

---

# Part A: the project

## A1. Title and team

**AdaptLens: an adaptive, explainable reading assistant for cognitive
accessibility.** A browser extension that notices when a page is hard for
*this* reader, adapts it, says why, and learns from what the reader keeps or
undoes.

Course: CS-337 HCI & Graphics, NUST SEECS.

| Team member | Contribution |
|---|---|
| **Waasila Asif** (502395) | Project lead and owner of the brief: requirements, milestone plan and every design decision recorded as "owner's choice" in `docs/decisions.md` (placement, themes, privacy rules, scope of each feature); manual testing (the W column of `docs/testing.md`); Urdu training phrases for the command box; code review, merges and commits. |
| **Farida Mohammadi** (543543) | Interventions work (branch `farida/interventions`); manual testing (the F column of `docs/testing.md`); Farsi training phrases for the command box. |
| Both | The comparison and demo script (`docs/compare-present.md`), the planned user study (NASA-TLX, SUS, reading time, comprehension). |

Claude Code was used as a coding assistant under the team's direction; every
change was reviewed, tested and committed by the team. *(Adjust the rows
above to match how you split the work before submitting.)*

---

## A2. Features and constraints

### Features

| Group | Feature | What it does |
|---|---|---|
| **Sense and predict** | Reading signals | 14 measurements every 5 s: scrolling back to re-read, time per 100 words, paragraph dwell, zoom changes, selections, tab switches, time hidden or idle, plus the page's text density, line length, readability (Flesch) and clutter. |
| | Struggle prediction | Probability that the reader is struggling now, and how hard the page looks; smoothed into ok / maybe / struggling. |
| | Hard-parts map | Scores every paragraph; thin marks at the right edge show where the page gets hard, with the reason; click to jump. |
| **Adapt** (6 adaptations) | Reading profile | Clearer font (Atkinson Hyperlegible or OpenDyslexic), spacing, shorter lines, soft contrast; presets Comfortable / Spacious / Dyslexia-friendly. |
| | Focus mode | Hides adverts, sidebars and pop-ups, pauses autoplay video, unsticks headers; optional timed session. |
| | Reading ruler | Dims the page except a band that follows the mouse, keyboard focus or text cursor. |
| | Low-vision mode | High contrast (white or yellow on black, or black on white) and browser zoom up to 250 % (the text re-wraps). |
| | Migraine-friendly mode | Dim or soft colours, warm tint, dimmed images, all motion stopped. |
| | Reader view | Just the article (Mozilla Readability) in a full-screen reader. |
| **Explain and control** | Suggestion card / toast | Every change says what and why, with Undo and "Don't do this on sites like this". |
| | Automation level | Only when I ask / Suggest changes / Make changes for me. |
| | Pause per site, Restore this page (Alt+Shift+Z) | Leave a site completely alone; undo everything on a page at once. |
| | Dashboard | What AdaptLens did and why, what it learned (reset, unblock), highlights, flags, study tasks, export all data, delete everything. |
| **Help on demand** | Explain this | Select text → a WordNet definition at once, then Gemini Nano on the device explains it in context, at a depth it learns (Simple / Normal / Detailed). |
| | Command box (Alt+Shift+K) | Requests in your own words, in English, Urdu or Farsi ("this is too cluttered", "text bara karo", "timer laga do"); switches adaptations off too ("focus mode band karo"); asks "Did you mean…?" when unsure. |
| | Read aloud | Sentence by sentence with the sentence highlighted; on-device voices only; speed, pitch, voice remembered. |
| **Reading tools** | Highlights and notes | Four colours, notes, kept across reloads, the page text never changed. |
| | Flag a problem | Point at a barrier (low contrast, small text, missing alt text, keyboard, motion, layout) and save it per site. |
| | Study sessions | A to-do list with a timer per task, focus mode on, a focus coach that nudges you back when attention drifts, "continue where you left off". |
| **Personal** | Onboarding | Consent, permissions explained, optional reading needs (traits) that set the starting preferences, automation level. |
| | Themes | AdaptLens's own UI in Ink & Teal, Reading Room or Ink Blue; light, dark or match system. |

### Constraints (the rules the design had to follow)

| Constraint | How it is met |
|---|---|
| **Privacy: nothing leaves the device** | No server, no analytics, no remote models or CDN files. AI runs on the device (Gemini Nano); voices are local only; fonts and the dictionary are bundled. |
| **Least privilege** | Permissions `storage`, `activeTab`, `scripting`; content scripts on all sites only after consent. Every permission is explained in onboarding. No `tabs` or host permissions. |
| **Never break the host page** | All injected UI lives in shadow roots (`<adaptlens-ui>`); page text is never removed or rewritten; changes are styles and `data-adaptlens-*` attributes; Undo is checked to restore the page HTML exactly on every build. |
| **The user stays in charge** | Three automation levels; AdaptLens acts by itself only when the reader's own behaviour shows struggle *and* it has learned they keep that change; reader view is never applied automatically; pause, restore, undo, block. |
| **Accessible itself** | WCAG 2.2 AA for AdaptLens's own UI: keyboard for everything, ARIA roles and live regions, contrast-checked colours, reduced motion respected. |
| **Light on the page** | The loop runs every 5 s; page analysis is re-done at most every 30 s and backs off on huge pages; heavy parts (command box, Explain card) load only when first used. |
| **Manifest V3** | The service worker can stop at any time, so all state is in `chrome.storage`; content scripts notice when the extension is reloaded and restore the page. |
| **Hardware for on-device AI** | Gemini Nano needs Chrome 138+ and a capable laptop; without it, Explain still gives the definition. |

---

## A3. Tech stack, APIs and libraries

| Layer | Used | For |
|---|---|---|
| Language | **TypeScript 7** (strict) | All extension code. |
| UI | **React 19**, React DOM | Popup, dashboard, onboarding. On-page cards are plain DOM in shadow roots (no React on host pages). |
| Build | **Vite 8** + **@crxjs/vite-plugin 3** | Bundles the MV3 extension; dynamic `import()` for lazy parts. |
| Page extraction | **@mozilla/readability** | Reader view: finds the article; `isProbablyReaderable` declines non-articles. |
| Fonts (bundled) | **@fontsource/atkinson-hyperlegible-next**, **@fontsource/opendyslexic** | AdaptLens's UI font and the reading-profile fonts. |
| Dictionary (bundled) | **WordNet 3.1** (Princeton, licence in the dashboard's About) | 82,000 word definitions, one sorted file per letter, binary search. |
| Chrome extension APIs | `chrome.storage.local` / `.session`, `chrome.runtime` messaging, `chrome.tabs` (`sendMessage`, `create`, `setZoom`, `getZoom`), `chrome.action` (badge), `chrome.commands` (Alt+Shift+E, Alt+Shift+K) | State, messages between parts, low-vision browser zoom, the toolbar badge, keyboard commands. |
| On-device AI | **Chrome Prompt API** (`LanguageModel`, **Gemini Nano**) | "Explain more", run in the service worker, streamed to the page. |
| Web platform APIs | **Shadow DOM**, **CSS Custom Highlight API** (`CSS.highlights`), **Web Speech API** (`speechSynthesis`), MutationObserver, IntersectionObserver, ResizeObserver, Page Visibility, `matchMedia` (dark mode, reduced motion), `caretRangeFromPoint`, FontFace, `requestIdleCallback`, Clipboard, `crypto.randomUUID` | Isolated UI; highlights and the read-aloud sentence without touching the DOM; speech; reacting to page changes and visibility; themes and motion. |
| Machine learning (offline, Python) | **scikit-learn** (logistic regression, TF-IDF), **numpy** | `ml/train.py` (struggle classifier, page difficulty), `ml/train_intents.py` (command-box intent classifier), exported to JSON and re-implemented in TypeScript so the browser gives the same probabilities. |
| Testing | **Vitest** + **jsdom** (365 unit tests), **Playwright** (91 end-to-end tests with the real extension in Chromium), an undo-exactness check and a real-site breakage check | Correctness, accessibility behaviour, "the page is restored exactly". |

---

## A4. Project pipeline

### The runtime loop (every 5 seconds, in each tab)

```
  SENSE  ──▶  MODEL  ──▶  DECIDE  ──▶  ACT + EXPLAIN  ──▶  LEARN
    ▲                                                        │
    └────────────── kept / undone / blocked feed back ────────┘
```

| Stage | Module | Technique | Output |
|---|---|---|---|
| **1. Sense** | `content/sensing/` | DOM analysis and interaction events | 14 features, each scaled 0–1 |
| **2. Model** | `classifier.ts`, `user-model.ts`, `site-category.ts` | Logistic regression → P(struggling) and page difficulty; exponential moving average (0.3) with hysteresis (0.15) → ok / maybe / struggling; site kind: news / docs / forum / other | The reader's state now, and the context |
| **3. Decide (what)** | `bandit.ts` | Thompson sampling: draw from Beta(kept, undone) for each adaptation in this context (site kind × state), highest draw wins; cold-start pseudo-counts from the reader's stated needs | The adaptation most likely to help *this* person here |
| **4. Decide (whether)** | `controller.ts` | benefit = P(struggling) × P(kept); suggest if benefit ≥ 0.35 + 0.4 × interruption cost, apply if ≥ 0.55 + 0.4 × cost; capped by the automation level; cooldowns and a per-page limit | wait / suggest / apply, with a reason |
| **5. Act + explain** | `interventions/`, `ui/`, `explain.ts` | The adaptation is applied (styles in a shadow-safe way); a card or toast says what and why | A changed page the reader can undo |
| **6. Learn** | `user-model.ts`, storage | Kept for 60 s → +1 kept; Undo / Not now → +1 undone; "Don't do this" → blocked for that kind of site | Updated counts, shared by every tab |

Typed requests (Alt+Shift+K) join the same loop at step 3: the intent
classifier turns the words into a request, the bandit picks among that
request's adaptations (learned per request), the controller applies it (the
user asked, so it doesn't wait), and Undo is learned the same way. The study
coach (drift score → `decideNudge`) and Explain's depth (a bandit over
Simple / Normal / Detailed) use the same "sense → decide → explain → learn"
pattern.

The full diagram with file names is in Part B, section 1.

### The development pipeline

```
 requirements (README, owner's brief)
   → milestone plan (M1–M8.5, features A–E)        docs/milestones.md
   → design decision + maths written first          docs/decisions.md
   → code (TypeScript strict, small functions)      src/
   → unit tests (Vitest) + E2E (Playwright)          tests/
   → manual test script, W/F checkboxes              docs/testing.md
   → owner review → commit (by the team)
   → demo script and comparison                      docs/compare-present.md
```

### The model-training pipeline

```
 Struggle classifier                         Command-box intents
 labelling mode in the extension             phrases in ml/intents/intents.csv
   → export JSON from the dashboard            (English, Urdu, Farsi; team + seed)
   → python ml/train.py                       → python ml/train_intents.py
   → ml/weights.json                          → ml/intents/model.json
   → bundled at the next build                → bundled at the next build
```

Both are trained in Python and run in the browser with the same arithmetic
(a unit test checks fixed phrases give the same probabilities). Commands for
every scenario are in `docs/commands.md`.

---

## A5. What kind of intelligence, and how far it goes

AdaptLens is **predictive and adaptive**. It is **not emotional**: it does not
read faces, voices or sentiment. It infers *effort* from behaviour only.

| Kind | Where | How far |
|---|---|---|
| **Predictive** | Struggle prediction (logistic regression over 14 signals); page difficulty; the hard-parts map predicts *where* reading will get hard before the reader gets there; the focus coach predicts drift; the command box predicts what a typed request means. | Real-time, on the device, every 5 s. Each prediction comes with its reason (the features that weighed most). The struggle weights are still a hand-set prior based on reading research until the pilot data is trained (limitation A9). |
| **Adaptive** | The bandit learns, per person and per kind of site, which adaptation they keep; the controller chooses between waiting, suggesting and acting; Explain learns the depth each person prefers; the command box learns which adaptation answers "too cluttered" for this person; the coach learns whether nudges are welcome. | It adapts *what* it offers, *when* it interrupts and *how much* it does by itself, within a ceiling the user sets. Every Undo changes future behaviour. |
| **Mixed-initiative** | Three automation levels; acting alone needs both evidence of struggle and a learned preference; reader view is only ever suggested. | The user can always see why, undo, block, pause or reset. |
| **Generative (assistive)** | Gemini Nano explains selected text in context, labelled as AI-generated and possibly wrong. | Used only on request, never to change the page by itself. |

In short: it predicts struggle, chooses an adaptation by learning from this
person's own keeps and undos, decides how intrusive to be, and explains every
step. It stops short of emotion sensing and of fully autonomous behaviour, on
purpose.

---

## A6. Accessibility, inclusivity and HCI principles

### Accessibility

| How | Where |
|---|---|
| Everything works from the keyboard, with shortcuts that avoid Chrome's own (Alt+Shift+Z / A / K / E / H / R, Esc) | `cheat.md`; command box is an ARIA combobox; cards reachable with Alt+Shift+A |
| Screen readers: correct roles (dialog, region, status, timer, toolbar, combobox), polite live regions, nothing steals focus unexpectedly | All on-page cards; the suggestion card never takes focus |
| Contrast: every colour pair in every theme passes WCAG (≥ 4.5:1 text, ≥ 3:1 borders), checked by a unit test | `src/shared/theme.ts` |
| Reduced motion respected; no flashing; migraine mode stops page motion | Cards, loaders, migraine mode |
| Enough time (WCAG 2.2.1): cards pause their countdown while the mouse is over them or focus is inside | `autoHide` in `ui-kit.ts` |
| Readable UI font (Atkinson Hyperlegible, designed for low vision) | Popup, dashboard, cards |

### Inclusivity

- Built for **different needs, not one**: dyslexia (reading profile, ruler),
  ADHD and attention (focus mode, study coach), low vision (contrast, zoom),
  light sensitivity and migraine, cognitive load (reader view, Explain).
- **Languages**: the command box understands English, Urdu (Roman and script)
  and Farsi (Roman and script).
- **No account and no cost**; works offline; the AI part degrades gracefully
  on laptops that can't run Gemini Nano.
- Reading needs are optional and never required to use it.

### HCI principles it applies

| Principle | In AdaptLens |
|---|---|
| **Mixed-initiative interaction** (Horvitz) | Acts only when expected benefit outweighs interruption cost; the user sets the ceiling. |
| **Visibility of system status** (Nielsen) | Badge, feature panel, "Last change by AdaptLens", the activity log. |
| **User control and freedom** | Undo on every change, Restore this page, pause per site, block, reset. |
| **Explainability / recognition over recall** | Every change says why in plain words; the command box lists actions; "Did you mean…?" instead of failing. |
| **Error prevention and recovery** | Exact undo checked on every build; calm failure messages; fail-safe stops measuring on odd pages. |
| **Consistency** | One look, one card style, the same "what + why + Undo" pattern everywhere. |
| **Minimise interruption** | Suggestions don't take focus; never while the reader is typing; a playing video raises the bar; 2–5 min cooldowns; at most 3 per page. |
| **Personalisation through learning** | Thompson-sampling bandit per person and per kind of site. |

---

## A7. Ethical and privacy concerns

| Concern | Risk | What AdaptLens does | What remains |
|---|---|---|---|
| **Behavioural data** | Scrolling, dwell time and tab switches reveal how someone reads, and can hint at a disability. | Kept only on the device; never sent; activity log stores hostnames, not addresses; the user can view, export and delete everything. | Someone with access to the laptop's Chrome profile could read it. |
| **Highlights and reading positions** | Highlights store the page address and the highlighted words. | Only on the device; reading positions store a hash of the address, not the address. | Highlights are a readable record of pages the user chose to mark. |
| **Reading every page** | Content scripts run on all sites. | Only after consent, explained in onboarding; pause per site; no page text is stored by sensing. | Users must trust the extension's code; the `scripting` permission is declared but not used by any code today and should be removed (least privilege). |
| **Labelling a person as "struggling"** | Stigma or a wrong label. | The word is never shown as a judgement of the person; it's a reason for a change ("you scrolled back several times"); the user can turn it off. | The classifier can be wrong; it isn't validated yet (user study pending). |
| **Autonomy and manipulation** | A system that changes pages by itself can feel controlling. | Default is "Suggest"; acting alone needs learned consent-like evidence; every change has Undo and "Don't do this again". | Defaults shape behaviour; the thresholds are reasoned, not tested with users. |
| **AI-generated explanations** | Wrong or biased explanations. | Labelled "AI-generated, may be wrong"; the dictionary definition is shown first; on-device, so nothing is sent. | Gemini Nano can still be wrong, and only works well in English. |
| **Accessibility claims** | Overpromising (e.g. "fixes accessibility"). | Comparison presented as capabilities, not measured results; flagged problems are collected, not fixed. | Benefits must be shown in the user study. |
| **Shared or managed computers** | Another person, or an administrator, sees the data. | Delete everything; export is explicit. | No passcode or encryption of local data. |

---

## A8. How the interface evolves as it learns

| Over time | What changes | Mechanism |
|---|---|---|
| First visit | Offers based on the reader's stated needs and the page's difficulty only. | Cold-start priors from traits (`rules.ts`). |
| After a few keeps and undos | Offers the adaptations this person keeps, on this kind of site, and stops offering ones they undo or block. | Beta(kept, undone) counts per (site kind × state). |
| Once confident | On "Make changes for me", applies the favourite by itself when the reader is struggling, with a reason and Undo. | Controller: benefit ≥ 0.55 + cost. |
| Per request | "Too cluttered" leads to focus mode or reader view, whichever this person keeps. | Per-intent bandit. |
| Per site kind | Explain starts at the depth this person picks (Simple / Normal / Detailed). | Depth bandit. |
| Study sessions | Fewer nudges for someone who says "Not now". | P(welcome) from Back to it / Not now. |
| Command box | Phrases confirmed with "Did you mean…?" are stored as labelled examples. | Exported and added to training. |
| Options | Remembers the font, preset, contrast and zoom the person chose and reuses them. | Remembered options. |

**Next steps:** train the struggle classifier on the pilot data and then per
person (fine-tune the weights from each user's own labels); learn thresholds
and session lengths from the user study; more context than four site kinds
(time of day, page language); optional end-to-end encrypted sync between the
user's own devices (M13).

---

## A9. Limitations

| Limitation | Why it matters |
|---|---|
| **The struggle classifier uses hand-set weights.** No pilot data has been trained yet (`ml/weights.json` says "hand-set prior"). | Predictions follow reading research, not measured data from our users. |
| **No user study yet.** Reading speed, comprehension, NASA-TLX and SUS are planned, not measured. | Benefits are capabilities, not proven outcomes. |
| **Controller thresholds are reasoned, not fitted.** | They may interrupt too much or too little for some people. |
| **"Kept" means "not undone within 60 s".** | A noisy signal: a user may just not notice a change. |
| **Coarse context**: 4 site kinds × 2 states. | The same person may want different help on different sites of one kind. |
| **Command box accuracy about 64 %** on unseen phrases (476 phrases, 3 languages); the examiner test file is still empty. | It asks "Did you mean…?" often for new wordings; labelled Beta. |
| **English-only readability and Explain.** Flesch scores, hard-parts scoring and Gemini Nano explanations are English-centred. | Urdu and Farsi pages are not scored well. |
| **Gemini Nano hardware needs.** | "Explain more" doesn't work on weaker laptops. |
| **Iframes are not adapted or annotated.** | Embedded content (some articles, comments) stays unchanged. |
| **Some sites rewrite their own HTML** (e.g. Wikipedia when zoomed); migraine mode cannot stop GIFs. | Small visual differences on some sites. |
| **Data is per device**; no sync. | Learning doesn't follow the user to another laptop. |
| **Chrome only.** | Not Firefox or Safari. |

---

# Part B: technical reference

The system as it stands after M1–M8.5 and features A–E.

## 1. The intelligence loop in one picture

```
                    ┌──────────────────────────── one browser tab ─────────────────────────────┐
                    │                                                                            │
 the page ─────────▶│ SENSE            content/sensing/                                          │
 (DOM, scrolling,   │   interaction.ts  scroll-backs, dwell, zoom, selections, tab switches, idle │
  zoom, typing)     │   page-analysis.ts line length, density, readability, clutter              │
                    │   features.ts     14 features, normalised 0–1, every 5 s                    │
                    │        │                                                                   │
                    │        ▼                                                                   │
                    │ MODEL            content/prediction.ts                                     │
                    │   classifier.ts   P(struggling) and page difficulty (logistic regression)  │
                    │   site-category.ts news / docs / forum / other                             │
                    │   user-model.ts   smoothed state + bucket (ok / maybe / struggling)         │
                    │        │                                                                   │
                    │        ▼                                                                   │
                    │ DECIDE           content/engine.ts                                         │
                    │   bandit.ts       which adaptation (Thompson sampling on kept/undone)       │
                    │   controller.ts   wait / suggest / apply (benefit vs interruption cost,     │
                    │                   capped by the user's automation level)                    │
                    │        │                                                                   │
                    │        ▼                                                                   │
                    │ ACT + EXPLAIN    interventions/registry.ts → profiles | focus-mode |        │
                    │                    reading-ruler | low-vision | migraine | reader-view      │
                    │                  ui/suggestion-chip.ts, ui/toast.ts (+ explain.ts "why")    │
                    │        │                                                                   │
                    │        ▼                                                                   │
                    │ LEARN            kept (60 s) / undone / blocked → storage.userModel ───────┼──▶ every tab's bandit
                    └────────────────────────────────────────────────────────────────────────────┘
```

The user stays in charge at every step: they choose the automation level
(only when I ask / suggest / make changes for me), can pause any site, see
why every change was made, undo it, block it, and view, reset, export or
delete everything learned on the dashboard.

---

## 2. Runtime contexts

| Context | Entry | Does | Cannot / must not |
|---|---|---|---|
| **Content script** (one per tab, top frame only) | `src/content/index.ts` | Senses, predicts, decides, changes the page, shows the chip/toast/panel | Call `chrome.action` or `chrome.tabs`; rely on anything outside its tab |
| **Service worker** | `src/background/service-worker.ts` | Badge, browser zoom for low vision, opens onboarding | Touch the DOM; keep state in variables (MV3 stops it when idle). Zoom records live in `chrome.storage.session` |
| **Extension pages** | `src/popup`, `src/dashboard`, `src/onboarding` (React) | Settings, adaptations, the learned model, export/delete | — |

They share state through `chrome.storage.local` (`src/shared/storage.ts`)
and talk with the typed messages in `src/shared/messages.ts`. Every content
script listens to storage changes, so a change made in the popup or dashboard
reaches every open tab at once.

### Messages

| Message | From → to | Purpose |
|---|---|---|
| `PING` | page → worker | "Is the background running?" (popup status) |
| `CONTENT_READY` | content → worker | New page: reset the badge |
| `SET_BADGE` {count, byAdaptLens, paused} | content → worker | Toolbar badge text, colour and tooltip |
| `SET_PAGE_ZOOM` {percent \| null} | content → worker | Low-vision magnification as browser zoom for this tab; null gives it back |
| `PING_CONTENT` | popup → content | "Is AdaptLens running on this tab?" |
| `GET_INTERVENTIONS` | popup → content | Active adaptations, options, tab-only ones, hostname, paused, last change |
| `TOGGLE_INTERVENTION` {id, on, options?} | popup → content | Reader view, and adaptations AdaptLens applied on this tab only |
| `START_FLAGGING` | popup → content | Starts "Flag a problem" on the page (M8) |

Every receiver checks the shape (`isMessage`, `isTabMessage`) and every
option is clamped or checked against its allowed values before use, because
messages are untrusted input.

### Storage (`chrome.storage.local`, device only)

| Key | Holds | Written by |
|---|---|---|
| `settings` | consent, automation level, paused sites, research tools, AdaptLens's own theme and colour mode (`theme`, `colourMode`) | onboarding, popup, dashboard |
| `adaptations` | adaptations the user switched on for all tabs, with options | popup, content (when one ends itself) |
| `userModel` | traits, kept/undone counts per context, blocks, remembered options | onboarding/dashboard (traits), content engine (learning), popup (options) |
| `activity` | last 200 things AdaptLens did, hostname only | content engine |
| `labels` | labelling-mode answers (features only, no text) | content label prompt |
| `annotations` | highlights + notes (page address, words, context) and flagged problems (M8) | content (features/annotations), dashboard (delete) |
| `study` | study sessions: the running session (task whose timer runs, when it ends, drift moments, nudges), the to-do list (unfinished tasks kept), reading positions on long pages (hash of the address + text quote, 30 days, at most 100), nudge kept/undone counts (feature E) | content (features/study), popup (end session), dashboard (tasks, forget positions) |
| `commands` | command box: the last 5 actions used, and phrases confirmed with "Did you mean…?" (text, request, time; at most 300) (feature C) | content (features/commands) |

Everything read back is sanitised (`sanitiseSettings`, `migrateUserModel`,
`sanitiseAdaptations`, `sanitiseCommands`, activity filter), so a corrupted or hand-edited value
can never crash or freeze a tab.

---

## 3. What happens when…

**A page loads.** `index.ts` checks it is an HTML document and that the user
has consented and not paused the site. It applies the all-tab adaptations,
starts sensing, predicts page difficulty from the page's look, and starts the
engine. The badge is updated.

**Every 5 seconds.** `features.ts` builds a vector (page analysis is redone
at most every 30 s, less often on huge pages). `prediction.ts` turns it into a
smoothed struggle state; `engine.ts` asks the bandit for the best adaptation
and the controller whether to act. The feature panel (if on) shows the
decision and its reason.

**AdaptLens suggests.** The chip appears without taking focus (polite live
region; Alt+Shift+A to reach it). Turn on → applied on this tab only, toast
with Undo, a 60-second keep timer starts. Not now / Escape → learned as
"undone", 5-minute cooldown. Don't suggest → also blocked for that kind of site.

**AdaptLens applies by itself** (only on "Make changes for me", only when the
reader's own behaviour says "struggling", only for an adaptation this user
has kept before, never reader view). Same toast, same learning.

**The user types a request** (feature C, Alt+Shift+K). The command box
loads (first time on a page) with the intent model. An action's exact name
runs it; other text is classified on the device. Sure enough (≥ 0.5) → one
`Intent` goes to `runIntent`; an adaptation request goes through the engine
like a prediction does: the bandit picks among that request's adaptations
(learned per request), the controller applies it (the user asked, so the
automation level and cooldowns do not hold it back; a paused site does), and
the same toast offers Undo, which is learned for that request. Unsure → "Did
you mean…?" with the three likeliest requests; the pick runs and is stored as
a labelled example.

**The user pauses a site.** Every tab of that site undoes everything and
stops sensing; the badge shows a grey "II".

**The user deletes everything.** Storage is cleared, including consent;
every tab undoes its changes and goes quiet until onboarding is done again.

**AdaptLens is updated, reloaded or removed while tabs are open.** The old
content scripts can no longer reach the extension. Within 5 seconds each
notices (`extensionAlive()`), restores its page and stops, logging one info
line. Browser zoom it set is released by the new service worker as soon as it
starts.

---

## 4. Robustness (M7)

| Risk | Guard |
|---|---|
| SVG / XML documents (content scripts run on `<all_urls>`) | `isAdaptableDocument`: only HTML documents with a body |
| Extension reloaded while a page is open | `extensionAlive()` every 5 s → restore page, stop; errors after that are not logged |
| A measurement that keeps throwing on an odd page | `failSafe`: 3 failures in a row → measuring stops on that page, adaptations keep working |
| Huge pages | Page analysis interval grows with its cost (≤ ~0.2 % of time, at most every 5 min) |
| Corrupted storage | Sanitised on every read; Gamma sampler refuses bad shapes (would loop forever) |
| Bad message fields | Shape checks, clamped numbers, own-property checks for enum-like options |
| Magnification breaking layouts | Browser zoom (responsive layouts kick in) instead of CSS zoom; CSS zoom only as fallback |
| AdaptLens's own zoom counted as "the reader zoomed" | `ignoreOwnZoomChange()` resets the zoom baseline |
| Page changes it did not ask for | All changes are styles, `data-adaptlens-*` attributes and `<adaptlens-ui>` shadow hosts; undo is checked to be exact (`check:undo`) |

---

## 5. File map

### Content script (`src/content/`)

| File | Role |
|---|---|
| `index.ts` | Entry: consent, pause, start/stop, messages, badge, orphan shutdown |
| `guard.ts` | HTML-only check, extension-alive check, fail-safe wrapper, quiet error reporting |
| `engine.ts` | The adaptation loop: bandit → controller → chip/toast → learning, activity log |
| `prediction.ts` | Runs classifier, site category and user-model state on a tab |
| `page-zoom.ts` | Low-vision magnification via the service worker, CSS fallback |
| `sensing/interaction.ts` | Interaction events and 1 s samples over the last 60 s |
| `sensing/page-analysis.ts` | Line length, density, readability (Flesch), distractions |
| `sensing/features.ts` | The 14-feature vector every 5 s; adaptive analysis interval |
| `interventions/contract.ts` | The Intervention interface, option merging, change notifications |
| `interventions/registry.ts` | All interventions by id; toggle, tab-only (local) ones, sync with saved |
| `interventions/profiles.ts` | Reading profile (font, spacing, line length, soft contrast) |
| `interventions/focus-mode.ts` | Hides clutter, unsticks headers, timed sessions |
| `interventions/reading-ruler.ts` | Dimming band following mouse, focus or caret |
| `interventions/low-vision.ts` | High-contrast palettes, focus outlines, magnification |
| `interventions/migraine.ts` | Calm colours, warm tint, dimmed images, no motion |
| `interventions/reader-view.ts` | Readability-based reader dialog |
| `interventions/observer.ts` | MutationObserver: re-applies after SPA re-renders |
| `interventions/dom.ts` | Style elements, root flags, shadow hosts |
| `interventions/fonts.ts` | Bundled fonts (no downloads) |
| `ui/ui-kit.ts` | Shared chip/toast pieces (buttons, auto-hide that pauses on hover/focus) |
| `ui/suggestion-chip.ts`, `ui/toast.ts` | Suggestion and explanation UI |
| `ui/debug-panel.ts` | Feature panel (research tool) |
| `ui/label-prompt.ts` | Labelling mode question |
| `ui/badge.ts` | Sends the badge state to the service worker |

### Intelligence (`src/intelligence/`) — pure functions, unit-tested

| File | Role (details and maths in `decisions.md`) |
|---|---|
| `classifier.ts` | Logistic regression: struggle and page difficulty; top contributing features |
| `rules.ts` | Cold-start priors from traits; default profile; struggle threshold |
| `user-model.ts` | Learned counts, blocks, options; smoothing and hysteresis of the state |
| `site-category.ts` | news / docs / forum / other |
| `bandit.ts` | Thompson sampling over Beta(kept, undone); for typed requests, per request (`chooseForIntent`) |
| `intents.ts` | Feature C: the intent classifier's inference (TF-IDF word + character n-grams, logistic regression), same numbers as `ml/train_intents.py` |
| `controller.ts` | Mixed-initiative decision with reasons |
| `explain.ts` | Plain-language "why" texts |

### Service worker (`src/background/`)

| File | Role |
|---|---|
| `service-worker.ts` | Message routing, badge, onboarding on install |
| `zoom.ts` | Per-tab browser zoom, remembering and restoring the tab's own zoom, releasing zoom left by an earlier copy |

### Shared (`src/shared/`)

| File | Role |
|---|---|
| `types.ts` | All shared types |
| `storage.ts` | Typed storage, sanitising, export, reset, delete, activity log |
| `messages.ts` | Typed, validated messages |
| `defaults.ts` | Default options, presets, labels |
| `feature-schema.ts` | Feature names, ranges, version |
| `labels.ts` | Label export format |
| `badge.ts` | Badge text/colour/tooltip (pure); colours come from the theme |
| `theme.ts` | AdaptLens's own themes: the bases, derived tokens, contrast maths, the CSS for pages (`pageThemeCss`) and shadow roots (`hostThemeCss`) |
| `page-theme.ts` | Puts `data-theme`/`data-mode` on an extension page's `<html>` and follows changes |
| `page.css` | Extension-page styles; the theme block is generated by `scripts/build-themes.mjs` |
| `page-access.ts` | Which pages can be adapted (popup messages) |
| `env.ts` | Dev-build flag |

### Extension pages

| File | Role |
|---|---|
| `popup/Popup.tsx` | Adaptations, last change + Undo, pause, automation level, research tools |
| `popup/AutomationControl.tsx` | Automation level radio group (popup, onboarding, dashboard) |
| `onboarding/Onboarding.tsx` | 4 steps: consent with permissions, needs, level, where things are |
| `onboarding/TraitsForm.tsx` | Stated reading needs (onboarding and dashboard) |
| `onboarding/AppearancePicker.tsx` | Theme and light/dark/system picker with live swatches (onboarding and dashboard) |
| `dashboard/Dashboard.tsx` | Learned model, blocks, choices, paused sites, activity, labels, export/reset/delete |

### Outside `src/`

| Path | Role |
|---|---|
| `ml/train.py`, `ml/weights.json` | Training script and the shipped weights |
| `ml/train_intents.py`, `ml/intents/` | Feature C: phrases (`intents.csv`), training script, shipped intent model (`model.json`) |
| `sample-pages/` | Local test pages (dense, cluttered, SPA, text, SVG) |
| `scripts/serve-samples.mjs` | Serves the samples on localhost:5500 |
| `scripts/build-themes.mjs` | Regenerates the theme block in `src/shared/page.css` from `theme.ts` |
| `tests/unit/` | Vitest (jsdom) |
| `tests/e2e/` | Playwright with the real extension, sample pages only |
| `tests/sites/` | Real-site breakage check (`npm run check:sites`), writes `docs/breakage-report.md` |
| `src/features/annotations/` | M8: anchoring, highlights (CSS Custom Highlight API), selection toolbar, note card, flag picker |
| `src/features/hard-parts/` | Feature A: `score.ts` (paragraph difficulty, pure), `map.ts` (the rail), `index.ts` (idle-time scoring, read state, `hardPartAhead()` for the engine) |
| `src/features/explain/` + `src/background/explain.ts` | Feature B: `index.ts` (shortcut, toolbar hook, idle warm-up; loads the card with `import()`), `card.ts` (the dialog), `text.ts` (English check, word forms, prompt, pure), `dictionary.ts` (WordNet lookup), `protocol.ts` (port messages). The service worker reads `wordnet/<letter>.json` and runs Gemini Nano, streaming answers over a port; `src/intelligence/explain-depth.ts` learns the depth. |
| `src/features/commands/` | Feature C: `index.ts` (Alt+Shift+K, loads the box with `import()`), `box.ts` (the combobox, "Did you mean…?"; brings the intent model with it), `actions.ts` (action names, recent-first list, pure). Requests run in `content/index.ts` `runIntent`: adaptations via `engine.onEngineRequest` (bandit → controller → toast), the rest call Read aloud, Explain, Undo or Restore. |
| `src/features/study/` | Feature E: `index.ts` (the to-do list card, task timers through focus mode, next-task and time-up cards, the focus coach's 1 s loop and nudge, reading positions and "Continue where you left off"), `notes.ts` (pure: task line parsing, next task, timer announcements, page hash). The drift score is `src/intelligence/drift.ts`, the nudge decision `decideNudge` in `controller.ts`; the popup's box is `src/popup/StudyControl.tsx`; the task and Done button on the countdown card are `setSessionTask` in `focus-mode.ts`. |
| `src/features/read-aloud/` | M8.5: sentences + Ranges, on-device voices, player, sentence highlight, controls card (see its README) |
| `src/features/*/README.md` | Placeholders for M9–M13 |

---

## 6. Testing layers

| Layer | Command | What it proves |
|---|---|---|
| Types | `npm run typecheck` | Strict TypeScript across src and tests |
| Unit | `npm test` | Every pure function: maths, rules, sanitising, interventions on sample DOMs |
| End to end | `npm run test:e2e` | The real extension in Chromium: popup, onboarding, engine loop, dashboard, hardening, undo exactness |
| Undo check | `npm run check:undo` | Off restores the page's HTML exactly, for every adaptation and option variant |
| Real sites | `npm run check:sites` | 13 real sites: applies, keeps article text, no sideways scroll, clean undo, timings |
| Manual | `docs/testing.md` | Everything a person must judge: looks, screen readers, keyboard, real use |

---

## 7. Milestone diagrams (kept for reference)

### Annotations (M8)

```
mouseup / Shift+arrows ─▶ toolbar.ts (Highlight | Add note)      Alt+Shift+H ─┐
                               │                                              ▼
                               └──▶ features/annotations/index.ts ── anchor.ts (quote + 32 chars context)
                                         │  ▲                         │
                     storage.annotations ┘  └ onAnnotationsChanged    ▼
                                         │                  highlights.ts → CSS.highlights (no DOM change)
popup "Flag a problem" ─START_FLAGGING─▶ flagger.ts (pick → issue + comment) ─▶ storage.annotations.flags
dashboard: Highlights and notes (per page) · Flagged problems (per site) ─ delete ─▶ storage ─▶ every tab
```

### Interventions (M2)

```
popup ──TOGGLE_INTERVENTION──▶ content/index.ts ──▶ interventions/registry.ts ──▶ profiles | focus-mode | reading-ruler | low-vision | reader-view
  ▲                               │   │                                           (each: apply / undo / refresh)
  └──── state (active, options) ──┘   ├──SET_BADGE──▶ service worker (badge)
                                      └──starts/stops──▶ interventions/observer.ts (MutationObserver → refresh)
```

### Sensing and prediction (M3–M4)

```
interaction.ts (events + 1 s samples, last 60 s) ─┐
page-analysis.ts (density, line length, Flesch,   ├─▶ features.ts (14 features, every 5 s, 0–1)
                  distractions; adaptive interval)─┘        │
                                                           ├─▶ ui/debug-panel.ts   (research tool)
                                                           ├─▶ ui/label-prompt.ts  (labelling mode → storage.labels → dashboard export)
                                                           └─▶ content/prediction.ts
                                                                 ├─ intelligence/site-category.ts
                                                                 ├─ intelligence/classifier.ts
                                                                 └─ intelligence/user-model.ts
```

### Adaptation loop (M5)

```
content/prediction.ts ──every 5 s──▶ content/engine.ts
                                       ├─ intelligence/bandit.ts      Thompson sampling → which adaptation
                                       ├─ intelligence/controller.ts  wait / suggest / apply (+ reason)
                                       ├─ intelligence/explain.ts     "why" from classifier contributions
                                       ├─ ui/suggestion-chip.ts       Turn on / Not now / Don't suggest
                                       ├─ ui/toast.ts                 what changed + why, Undo / Don't do this
                                       ├─ interventions/registry.ts   applyLocally (this tab only)
                                       └─ storage.userModel           kept / undone / blocked / options (all tabs)
popup ── automationLevel, pausedSites ──▶ storage.settings ──▶ content/index.ts (pause = undo all, stop sensing + engine)
```

### Interface (M6)

```
engine.ts ── addActivity ──▶ storage.activity ──▶ dashboard "What AdaptLens did and why"
content/index.ts ── reportBadge (ui/badge.ts) ──▶ service worker ── badgeLook (shared/badge.ts) ──▶ chrome.action
popup ◀── GET_INTERVENTIONS (incl. lastChange) ── content/index.ts
dashboard ── resetLearning / exportAllData / clearAll / unblock / forget ──▶ storage ──▶ every tab
```

---

## 8. How to open the code and change something

### Set up once

```sh
npm install            # dependencies (Node 20+)
npm run dev            # Vite watch build → the dist/ folder updates as you edit
```

Load the extension once: Chrome → `chrome://extensions` → Developer mode on →
**Load unpacked** → pick the `dist/` folder. While `npm run dev` runs, saving a
file rebuilds `dist/`; click the extension's **reload** button on that page to
pick up the change (and reload any open tab, so its content script restarts).

### Find the file to change

The file map (section 5) is the index. Common changes and where they live:

| To change… | Open |
|---|---|
| What a signal measures, or add one | `content/sensing/` + `shared/feature-schema.ts` |
| When AdaptLens suggests vs acts | `intelligence/controller.ts` |
| Which adaptation is chosen | `intelligence/bandit.ts` |
| A single adaptation's effect on the page | `content/interventions/<name>.ts` |
| The "why" wording | `intelligence/explain.ts` |
| A card, chip or toast's look/behaviour | `content/ui/` |
| Popup, dashboard or onboarding (React) | `src/popup`, `src/dashboard`, `src/onboarding` |
| A stored value's shape or default | `shared/storage.ts`, `shared/types.ts`, `shared/defaults.ts` |
| Colours or themes | `shared/theme.ts`, then `node scripts/build-themes.mjs` |
| A whole feature (A–F) | `src/features/<feature>/` + its flag in `shared/flags.ts` |

The `intelligence/` files are pure functions (no DOM, no `chrome.*`), so they
are the easiest to change and test in isolation.

### After the change — verify, in this order

```sh
npm run typecheck      # strict TypeScript must pass
npm test               # unit tests (add one for new pure logic)
npm run build          # the extension actually builds
npm run test:e2e       # the real extension in Chromium (if runtime behaviour changed)
npm run check:undo     # if you touched any adaptation: the page must restore exactly
```

If you added or changed an adaptation, the undo-exactness check is not optional:
every change is styles, `data-adaptlens-*` attributes and `<adaptlens-ui>`
shadow hosts only, and Restore this page must put the page back exactly.

### Keep the change small and reversible

One logical change = one incremental patch under `patches/`
(`node patches/mkpatch.mjs patches/<file>`), so it can be undone without git.
A new feature gets its own flag in `src/shared/flags.ts` (`FEATURE_STATUS`,
mirrored in `docs/demo-readiness.md`), its guards and timeouts, and must be
cleared by Restore this page. Once it passes the checks above, copy `dist/` to
`release/stable-<feature>/`.

The reasoning and maths for a change go in `docs/decisions.md` (with a viva
table row); this file and the other living docs are then brought into step.
