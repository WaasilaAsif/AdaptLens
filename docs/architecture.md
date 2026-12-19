# Architecture

AdaptLens is a Chrome Manifest V3 extension. Everything runs in the browser
on the user's device: there is no server, no account and no network request
from the extension. This document describes the system as it stands at the
end of the baseline (M1–M7), plus migraine-friendly mode and M8 annotations.

---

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
