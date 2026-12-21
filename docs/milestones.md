# Milestones log

## M1 — Scaffold (2026-12-06)

**Built**
- Vite 8 + CRXJS 3 + TypeScript (strict) + React 19 project; folder structure as in README.
- MV3 manifest with `storage`, `activeTab`, `scripting` and a content script on `<all_urls>`.
- Typed messages (`PING`, `CONTENT_READY`, `SET_BADGE`) with runtime validation; service worker routing.
- Typed `chrome.storage.local` helpers with defaults and change listener.
- Content script gated on onboarding consent; logs `AdaptLens active`.
- Popup (status + background check), dashboard placeholder, minimal onboarding with consent.
- Sample pages (dense article, cluttered page, SPA) and a no-dependency local server.
- Vitest unit tests (messages, storage) and a Playwright E2E test that loads the unpacked build.

**Known issues**
- Placeholders only for sensing, interventions, intelligence and in-page UI.
- Onboarding is minimal; stated needs and full permission explanations come in M6.
- E2E tests cannot launch Chromium from the sandboxed assistant shell; run `npm run test:e2e` in a normal terminal.

## M2 — Interventions (2026-12-06)

**Built**
- Intervention contract and registry; shared DOM helpers (stylesheets, root flags, shadow hosts, markers).
- Reading profile: font (bundled Atkinson Hyperlegible Next / OpenDyslexic, or system fonts), letter/word
  spacing, line height, max line width, soft contrast; presets Comfortable / Spacious / Dyslexia-friendly.
- Focus mode: hides sidebars, ads, floating overlays; unsticks sticky headers (option: hide); pauses
  autoplay; optional 15/25/45-minute timed session with a Stop button.
- Reading ruler following mouse, keyboard focus and caret. Low-vision mode: 3 high-contrast themes,
  100–250 % magnification, strong focus outlines.
- Reader view (Readability) in a modal shadow-root dialog; clear message when no article is found.
- MutationObserver re-applies interventions after SPA re-renders.
- Popup: on/off per intervention with options; badge shows the number of active adaptations.
- Tests: 50 unit tests (jsdom) incl. exact-undo on every sample; 12 E2E tests driving the real popup.

**Known issues**
- Focus-mode heuristics are rule-based; obfuscated ad markup will be missed (real-site check in M7).
- jsdom does not support `position: sticky`; sticky headers are tested in Chromium (E2E) only.
- Extension resources are web-accessible, so sites could detect the extension (see decisions.md).

### M2 follow-up (2026-12-06)
- Adaptations (all but reader view) are saved and stay on in every tab, including new ones; changes apply live.
- Focus timer uses a shared end time; Stop / timeout ends focus mode in all tabs.
- Placeholder toolbar icon (16/32/48/128 px) from `scripts/make-icons.mjs`.
- `docs/testing.md`: full manual test plan.
- Tests: 56 unit tests, 14 E2E tests.

### Hardening after owner testing (2026-12-06)
- Fixed: pages failed with "Failed to fetch dynamically imported module" after a rebuild (stable build file names; see decisions.md).
- E2E fails on any extension error and positively checks the content script loaded (also before consent).
- Popup pings the page: "This page: running", or explains why not, with a Reload tab button when the script is missing.
- `npm run build:dev`: adds a 1-minute focus session for testing; absent from `npm run build`.
- `npm run check:undo`: automated undo-exactness report on samples and optional real URLs.
- Tests: 58 unit, 19 E2E.

## M3 — Sensing and labelling mode (2026-12-07)

**Done**
- Interaction signals over a 60 s sliding window: scroll-backs, dwell per visible paragraph
  (IntersectionObserver), zoom changes and level, text selections (length only), tab switches and
  hidden time, cursor/keyboard idle time.
- Page analysis: text density, average line length, Flesch Reading Ease (page and on-screen
  section), distracting-element count.
- `features.ts`: 14-feature vector every 5 s, normalised to 0–1 with fixed ranges
  (`shared/feature-schema.ts`, `FEATURE_VERSION` 1).
- Debug panel (shadow root, popup → Research tools) showing raw and normalised values live.
- Labelling mode: after 60 s of active reading asks "Is this section hard to read?" (Yes / No /
  Not now, Esc, auto-hide 30 s), stores (features, label) locally; dashboard shows counts,
  exports JSON (`ml/collect/README.md`) and deletes with confirmation.
- Tests: unit 94 (36 new); E2E 22 (3 new: debug panel + scroll-back, labelling → export → delete,
  Escape stores nothing).
- Docs: testing.md sections 11a/11b, decisions.md M3, ml/collect/README.md export format.

**Known issues**
- Flesch is English-only; zoom detection also fires on moving between monitors with different
  scaling; scroll-back thresholds need tuning from pilot data (see decisions.md M3 limits).
- Pause-on-site (`pausedSites`) does not stop sensing yet: that setting has no UI until M6.

## M4 — User model and prediction (2026-12-08)

**Done**
- Struggle classifier (logistic regression, `src/intelligence/classifier.ts`) with weights bundled
  from `ml/weights.json`; validated on load and in tests.
- Page-difficulty prediction on load from the 4 page measures.
- Shipped weights are a documented **hand-set prior** (no pilot data yet). `ml/train.py`
  (numpy + scikit-learn) trains both models from dashboard exports, prints cross-validated
  accuracy / F1 / ROC AUC / confusion matrix, and refuses tiny datasets; `--selftest` checks it on
  synthetic data.
- User model: optional traits (onboarding + dashboard, clearable), learned keep/undo counts per
  site category and adaptation, current struggle state per tab (smoothed, with hysteresis).
- Cold-start rules from traits and site category (`rules.ts`).
- Site category heuristic: news / docs / forum / other with reasons.
- Feature panel shows struggle %, bucket, page difficulty, site category and model source.
- Tests: unit 122 (28 new); E2E 22 (onboarding traits and panel prediction added to existing tests).

**To do with the team**
- Run the pilot (labelling mode), export, `python ml/train.py ml/data/pilot/*.json`, rebuild.

**Known issues**
- Hand-set weights are a guess until trained; thresholds and prior sizes are reasoned, not fitted.
- Site categories are rule-based; misfiled sites can be fixed by extending the host list.

## M5 — Adaptation engine and initiative (2026-12-10)

**Done**
- Contextual bandit (Thompson sampling, Beta per adaptation per site category × struggle bucket),
  seeded randomness for tests.
- Mixed-initiative controller: benefit = P(struggle) × P(kept) against interruption-cost-raised
  bars; automation level as a hard cap; typing / media / own-UI / cooldown / per-page limits; reader
  view never automatic; page-look evidence only for suggestions.
- Engine on every tab; learning from accept / keep 60 s / undo / "Not now" / "Don't do this again".
- Suggestion chip and explanation toast built now (owner: "do it all"): shadow root, no focus
  stealing, live region, Alt+Shift+A, Escape, hover/focus pauses auto-hide, plain "why".
- AdaptLens's own changes apply to this tab only; learned counts, blocks and chosen options are
  global (owner decision). Popup shows tab-only adaptations with "Keep on in all tabs".
- Popup: automation level (Only when I ask / Suggest / Make changes for me) and Pause/Resume on
  this site (removes everything there, stops sensing).
- User model v2 (contexts, blocks, learned options) with migration from v1.
- Feature panel shows the latest decision and its reason.
- Tests: unit 151 (29 new); E2E 27 (5 new in engine.spec.ts). Older specs switch the engine to
  "manual" so suggestions cannot interfere.

**Bug found and fixed**
- Page-look evidence overrode reading evidence, so a truly struggling reader only got suggestions
  (see decisions.md M5).

**Known issues**
- Thresholds and cooldowns are reasoned, not fitted. Counts never decay. Dashboard view/reset of what
  was learned is M6.

## M6 — Interface (2026-12-10)

**Done**
- Toast and suggestion chip (built in M5) now also feed an activity log and the popup's "Last change" line with Undo.
- Status badge: count, blue/purple (yours / by AdaptLens), grey "II" when paused, tooltip in words.
- Onboarding in 4 steps with plain-language permission explanations, focus management, automation level choice.
- Dashboard: learned counts and estimates per context, blocks (Unblock), remembered choices (Forget), paused sites
  (Resume), "What AdaptLens did and why", labelled data (M3), Export all / Reset learned / Delete everything.
- Delete everything also removes consent; all tabs undo their changes at once (owner decision).
- Tests: unit 160 (9 new); E2E 34 (6 new in dashboard.spec.ts, 1 new + extra checks in engine.spec.ts).

**Known issues**
- Export cannot be imported back yet. No per-site breakdown in the dashboard (contexts are per kind of site).

## M7 — Tests and hardening (2026-12-11)

**Done**
- Real-site breakage check (`npm run check:sites`, `tests/sites/`): 13 real sites × 5 adaptations;
  applies, article text kept, no new sideways scrolling, clean undo, no errors, timings → `docs/breakage-report.md`.
- Found and fixed with it: low-vision magnification used CSS zoom, which added sideways scrolling on GOV.UK, NHS,
  MDN, GitHub and the Guardian. Now real per-tab browser zoom (`chrome.tabs.setZoom`, no new permission), the
  user's own zoom restored on Off, AdaptLens's zoom not counted as a struggle signal, CSS zoom only as fallback.
- Hardening: everything read from storage is sanitised (a NaN count could freeze a tab in the sampler);
  own-property checks for option enums; HTML-only guard (SVG/XML left alone); pages restored and scripts stopped
  quietly when AdaptLens is reloaded/updated; per-tab zoom released after a reload; repeated measurement failures
  stop measuring after 3; page analysis backs off on huge pages.
- Tests: unit 181 (21 new: hardening, background zoom); E2E 39 (5 new in hardening.spec.ts); real-site check 13 sites.
- Docs: architecture.md rewritten for the whole system (loop, contexts, messages, storage, scenarios, robustness,
  file map, testing layers); decisions.md viva quick reference + M7; testing.md phase 14 (hardening) and 15.

**Known issues**
- Stack Overflow shows a bot check to the automated browser, so the real-site check cannot test it (manual only).
- In Playwright's browser an extension does not come back after `chrome.runtime.reload()`, so zoom release after a
  reload is unit-tested and checked by hand (testing.md 14.3), not end to end.
- Iframes are not adapted (top frame only).

## Owner feedback after M7 (2026-12-17)

- Focus mode: the article now fills and centres in the space the sidebars left.
- Focus timer: bottom-right, redesigned (progress ring, time, Stop).
- All on-page cards moved to the right: feature panel top-right; suggestion, toast, labelling, timer bottom-right.
- New adaptation: **Migraine-friendly mode** (dim or soft-light colours, warm tint, dimmed images, no motion) + a
  matching stated need. Included in the bandit, undo check and real-site check.
- Reader view now declines pages that are not articles (the sample index), so 3.36 shows "No article found".
- Redesign of popup, dashboard and onboarding (Atkinson Hyperlegible Next, violet = AdaptLens, light and dark mode);
  settings show under an adaptation only when it is on; dashboard has a section menu.
- testing.md: a "Words used" table (browser tab vs Tab key, Esc, what "announced" means), rewritten keyboard and
  screen-reader steps, new migraine steps 3.29a–g.

## M8 — Annotations (2026-12-17)

**Done**
- Highlights and notes: selection toolbar (Highlight / Add note, Alt+Shift+H), note card (note, 4 colours, delete),
  drawn with the CSS Custom Highlight API (page HTML unchanged), re-found by text quote + context after reloads and
  SPA re-renders. Setting to hide the toolbar.
- Flag a problem: element picker (mouse or Tab + Enter, Esc cancels), 7 issue kinds + comment, saved per site.
- Popup: "Notes and problems" (counts on this page, toolbar setting, Flag a problem). Dashboard: "Highlights and
  notes" (per page, delete) and "Flagged problems" (per site, delete). Export includes them; Delete everything removes them.
- Tests: unit 202 (anchoring, selectors, sanitising, migraine, focus widening, reader-view decline); E2E 4 new in
  annotations.spec.ts.

**Known issues**
- No highlights inside iframes; GIF animations are not stopped by migraine mode.

## M8.5 — Read aloud (2026-12-17)

**Done**
- `src/features/read-aloud/`: select text and click **Read aloud** on the M8 selection toolbar, press Alt+Shift+R, or
  click **Read aloud** in reader view's top bar.
  Reads sentence by sentence with the browser's speech, on-device voices only (online "Google" voices are never
  offered or used); a plain-words card when the computer has no local voice.
- Sentence highlight with the CSS Custom Highlight API (page text never changed), also inside reader view's shadow root.
- Controls card bottom-right: Back / Pause-Play / Next / Stop, speed (0.5–2×), pitch (0.5–1.5), voice grouped by
  language and accent, and **Try voice** (plays a sample); speed, pitch and voice saved in `readAloud` (sanitised). Esc stops; Alt+Shift+R reaches the card; no new permission.
- Stops on pause-on-site, leaving the page, closing reader view, AdaptLens reload.
- Selection toolbar: third button **Read aloud**; clicking a toolbar button no longer brings the bar back.
- Tests: unit 224 (22 new in `read-aloud.test.ts`); E2E 50 (7 new in `read-aloud.spec.ts`, speech faked inside the
  content-script world). Docs: decisions.md M8.5, testing.md phase 14c.

**Known issues**
- Sentence-level highlight only; pause restarts the sentence; abbreviation list is English only.

## Demo phase 1 — Inventory and guardrails (2026-12-19)

Feature freeze until the presentation on 22 Dec: fixes, guardrails, design and speed only.

**Done**
- `docs/demo-readiness.md`: every user-visible feature with entry point, tested status, known failure cases and
  whether it is in the demo. All features tested solid on the sample pages; nothing flagged off.
- Feature flags (`src/shared/flags.ts`, storage key `featureFlags`): one switch per feature, checked where each
  feature runs; hidden Developer section on the dashboard (`#developer`) with **Use the demo profile** and **Turn
  every feature on**.
- Fail-safe wrappers (`guarded`, `safely`, `onSafeClick` in `src/content/guard.ts`): errors go to the page's
  error log, the page is put back, the reader sees "Couldn't do that on this page." (`src/content/ui/notice.ts`).
- Timeouts and cancellation (`src/shared/async.ts`): read aloud start (3 s, Esc cancels), popup → page replies
  (3 s), storage writes from popup and dashboard (5 s); reader view declines pages over 60 000 elements.
- Panic button: popup **Restore this page** and Alt+Shift+Z; checked after every E2E test.
- Fixes found on the way: "AdaptLens active" now waits for start-up to finish (a selection right after load was
  missed); the Highlight toolbar no longer comes back after Alt+Shift+Z.
- Tests: unit 246 (new: `flags`, `guard`, `async`, reader-view size guard); E2E 55 (new `guardrails.spec.ts`,
  read-aloud cancel test, restore check in every spec's `afterEach`).
- Patches in `patches/phase1-*.patch`; last-known-good build in `release/demo-stable-phase1/`.

**Known issues**
- Real sites not re-checked in this phase (no network use); last report 16 Dec.
- Speech that a voice never starts is not timed out (no reliable "started" signal).

## Feature A — Hard-parts map (2026-12-19)

New brief: features A → B → C → E → D → F (replaces the Phase 2–4 demo-freeze plan; Phase 1 guardrails kept).

**Built (demo minimum)**
- `src/features/hard-parts/score.ts`: per-paragraph difficulty from sentence length, syllables per word, share of
  long words and text packing, plus 20 % page difficulty; hard = ≥ 0.55 and in the page's hardest 40 %;
  neighbouring hard paragraphs joined into one part; reasons in plain words.
- `map.ts`: rail at the right edge in a shadow root; marks are buttons in a named `nav`; click/Enter scrolls there,
  tints the part (CSS Custom Highlight API) and announces it.
- `index.ts`: idle-time scoring with a per-paragraph cache, re-measure on resize / adaptation / new paragraphs,
  `hardPartAhead()` for the engine. Feature panel lists the parts.
- Controller: new `hardAhead` input; a hard part within about one screen can lead to a **suggestion** ("A hard
  part is coming up (…)"), never an automatic change; all other rules unchanged.
- Flag `hard-parts` (Developer section); Restore this page hides the rail until reload; pause/orphan remove it.

**Extras:** parts turn grey once read (about 100 ms a word on screen, 3–15 s); hover/focus tooltip
with the reason (Esc hides it).

**Measured:** scoring 5.0–5.4 ms (dense sample), 11.5–13.6 ms (long sample, 73 paragraphs), 12–15 ms (293
paragraphs); no long task; click → announcement 30–34 ms; hover → reason 24–28 ms.

**Tests:** unit 272 (new `hard-parts.test.ts`, controller and explanation cases); E2E 62 (new
`hard-parts.spec.ts`, 7 tests). Specs that compare whole-page HTML run with the map on and leave out only its host (`pageHtml`).
- Owner changes after review (patch A-04): whole-page comparisons ignore only the map's host, map back on in those
  six specs; rail 4 px and 60 % opacity at rest, 8 px full on hover/focus, only marks take pointer events.
New sample `sample-pages/long-article.html`.

**Known issues**
- English-only scoring; it measures word length, not word rarity (no frequency list).
- On pages whose text runs to the very right edge (the dense sample), the 4 px marks still cover about 4 px.
- A new user's early suggestion waits until the page has been open 30 s; F's presentation mode must bring it to
  about 10 s.

## Feature B — Explain this, step 0 (2026-12-19)

- `src/shared/on-device-ai.ts`: Prompt API detection (`LanguageModel.availability()`, English, 3 s limit,
  never throws), status texts, and Chrome's one-time model download from a click.
- Dashboard section **On-device AI** with one status line and, only when Chrome says "downloadable", a
  **Download the model** button.
- Tests: unit 277 (new `on-device-ai.test.ts`); E2E 63 (dashboard status line, never stuck on "Checking…").
- Found: Gemini Nano supports English, Japanese, Spanish, German and French only (no Urdu or Farsi yet).
- Stopped after step 0 for the owner's go-ahead.

## Feature B — Explain this (2026-12-19)

- Explain card next to the selection: toolbar button (after Read aloud), Alt+Shift+E (also a Chrome keyboard
  command), works in reader view; `role="dialog"`, Esc closes from anywhere and gives back focus and selection.
- Layer 1: WordNet 3.1 definitions (20,000 words, per-letter files in `public/wordnet/`, built by
  `scripts/build-wordnet.py`), looked up in the service worker; licence shipped and credited in the dashboard's new
  **About** section.
- Layer 2: Gemini Nano in the service worker, streamed over a port; warm-up in idle time; 8 s to the first word
  (from model ready), 30 s total; closing cancels. "Loading Gemini Nano…" on a cold start.
- Adaptive depth Simple / Normal / Detailed (Thompson sampling per site kind, `explain-depth.ts`), stored as
  `explainDepth` in the user model.
- Read aloud, Copy, "AI-generated, may be wrong."; plain lines for not English, unavailable, not downloaded, error,
  timeout. Extras: follow-up questions (kept only in the card) and Save as note. Urdu/Farsi answers dropped.
- Build: `modulePreload: false` so loading the card's code adds nothing to the page's `<head>`.
- Toolbar radius 12 → 8 px (design rules).
- Tests: unit 293 (new `explain.test.ts`); E2E 75 (new `explain.spec.ts`, 12 tests with a stubbed model:
  available, unavailable, downloadable, slow, cold, erroring, mid-answer close; plus About in `dashboard.spec.ts`).

**Known issues:** the 20,000-word list misses many technical words (they fall through to Explain more); a cold
model takes about 10 s; Save as note doesn't work inside reader view; English only.

### B-02 — owner's changes (2026-12-19)

- Word list: all 82,271 WordNet words; each letter file is a sorted word array plus a parallel definitions array,
  found by binary search. Benchmarked against the first (object) format and a DAWG: smallest (6.9 MB, 2.2 MB gzip),
  6× faster parse, half the memory. Service worker keeps at most 6 letter files (LRU). E2E: no word file is read when
  a page opens.
- Answer caps by depth (Simple 40, Normal ~80, Detailed ~160 words), asked in the prompt and enforced while
  streaming (the model is stopped). Real warm totals: Simple ~2 s, Normal ~5.5 s, Detailed 11–14 s.
- Loader: the AdaptLens lens ring draws itself, with stage text ("Loading on-device model…", "Reading the
  paragraph…", "Writing…"); text only under reduced motion. No skeleton.
- Save as note in reader view: shown disabled with "Notes can only be saved on the page itself."
- Tests: unit 301; E2E 76.

## Feature C — Requests in your own words (2026-12-19)

- Command box on **Alt+Shift+K** (also a Chrome keyboard command): a centred WAI-ARIA combobox in a shadow root,
  arrows / Enter / Esc, recently used actions first, an action's exact name runs it (command palette).
- Intent classifier: `ml/intents/intents.csv` (153 English seed phrases, 9 requests), `ml/train_intents.py`
  (TF-IDF word + character n-grams, logistic regression; held-out 0.59, 5-fold CV 0.68; confusion matrix; "needs
  more phrases" list), `model.json` (229 kB), `src/intelligence/intents.ts` (same numbers as scikit-learn, unit test).
- One route: every input is one `Intent`; adaptation requests go through the engine (bandit → controller → toast with
  Undo), learned per request in `userModel.intentPrefs` (Thompson sampling, `chooseForIntent`); read aloud, explain,
  undo and restore call the existing features.
- "Did you mean…?" with the top 3 below confidence 0.5, plus "None of these"; the pick is stored as a labelled example
  (`commands` storage key: recent actions + examples, sanitised, exported, deleted with everything).
- Box and model load with `import()` on first open (222 kB chunk); first open 63–97 ms, then 4–8 ms.
- Flag `commands`; activity kind `requested` ("You asked for" in the dashboard); dashboard data texts updated.
- Fixed a flaky E2E test from B-02 (the depth is sampled; the test now makes Normal certain before checking its cap).
- Tests: unit 324 (new `commands.test.ts`, `intents.test.ts`); E2E 83 (new `commands.spec.ts`, 7 tests).

**Known issues:** English only until Urdu and Farsi phrases are added; accuracy on phrasings unlike the seed set is
low (it then asks instead of acting).

## After C — themes and the more-contrast request (2026-12-19)

- **Themes for AdaptLens's own UI:** Ink & Teal (default), Reading Room, Ink Blue × Light (default) / Dark /
  Match system; dashboard Appearance and onboarding step 3, live swatches; stored in settings, exported,
  reset by Delete everything. The violet is gone (it stays in the M6 notes above as history).
- Token sets derived from the owner's bases (`src/shared/theme.ts`, `scripts/build-themes.mjs`); contrast
  of every pair in every set unit-tested; no hard-coded colours (unit-tested). Rail marks at rest 75 %.
- Command box labelled **Beta**, with a line in the dashboard.
- New request **more-contrast** → low-vision mode; "my eyes are tired" removed; examiner test file;
  retrained (held-out 0.68, 5-fold 0.65). Impeccable check: one fix (Explain depth control).
- Unit 339, E2E 83 (+ new theme E2E). `docs/design-review.md` has the contrast table and 48 screenshots.

## Feature E — Study sessions (2026-12-19, reduced scope)

- **Built:** "Start studying" from the popup or the command box; a short to-do list (one task per line,
  optional time); Start runs the task's timer in the existing focus timer card with focus mode on; Done
  checks it off and offers the next task; time up asks "Is it done?". Focus coach: drift score from existing
  signals, nudge through the initiative controller naming the task ("Back to it" / "Not now" = undo,
  learned). "Continue where you left off" on long pages, with or without a session (M8 anchoring, page
  address hashed). Dashboard lists the tasks.
- **Dropped on 19 Dec (future work):** session summary, highlight export, insights page, learned lengths.
- New: `src/intelligence/drift.ts`, `decideNudge` in `controller.ts`, `src/features/study/`,
  `src/popup/StudyControl.tsx`, storage key `study`, flag `study`, message `OPEN_STUDY`.
- Unit 363 (`study.test.ts`), E2E 3 new in `study.spec.ts`.

## Before the presentation (2026-12-21)

- Demo story mode, outside `src/` (the extension's code is unchanged): `demo/act-1.js`, `demo/act-2.js`,
  `demo/act-3.js`, `demo/after-demo.js` load a reader's history in the service worker console so the presentation's moments
  happen on cue (reader view suggested on the dense article; dyslexia-friendly text applied by itself in act 2;
  for a second reader, high-contrast mode and 150 % zoom applied by itself in act 3). The history covers every kind
  of site, so the same story runs on Wikipedia and the Guardian (scene 7, `tests/demo-sites/`, 4 passed).
  Rehearsed by `tests/demo/demo-story.spec.ts` (`playwright.demo.config.ts`, 9 passed). Script:
  `docs/compare-present-dramatic.md`.
- "set a timer" / "timer laga do" / "timer ra set kon" open Study sessions: `study` is a classifier intent
  (`COMMAND_ACTIONS`); 118 seeded phrases (`author = seed`); data fixes (`Focus`, `ur `, empty row, 4 labels);
  `train_intents.py` refuses unknown intent names; `ml/check_phrases.py` checks phrases before the demo.
  Retrained: 436 phrases, held-out 0.65, 5-fold 0.63; then the team added 40 Farsi phrases and retrained
  (476 phrases, held-out 0.64, 5-fold 0.65).
- `docs/compare-present.md` rewritten for the demo: checklist, every feature as a scene (read aloud,
  highlights/notes/flags, migraine, themes, Urdu/Farsi requests added), running order (12 min / 8 min), order
  rules, "if this fails" for each scene. `docs/commands.md`: build, test and training commands.
- `docs/architecture.md` Part A answers the report questions (team, features and constraints, tech stack, pipeline,
  kind of intelligence, accessibility and HCI, ethics and privacy, how it evolves, limitations); Part B keeps the
  technical reference.
- Command box switches off too: an adaptation's name is a toggle (the list marks it "(on)"); "turn off …",
  "… off", "close reader view", "stop reading", "… band karo", "… hatao", "… khamosh kon" (`turnOffCommand`).
- Unit tests +3 (study phrases, off phrases); E2E +2 (`study.spec.ts`: typed timer requests; `commands.spec.ts`:
  toggle and off phrases).
