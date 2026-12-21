# Decisions

Why each technique was chosen, milestone by milestone. The four intelligence
modules (`classifier.ts`, `user-model.ts`, `bandit.ts`, `controller.ts`) each
have a section with what it does, why this technique, the maths in plain
words, and its limits. Start with the viva quick reference below.

## Viva quick reference

| Module | One sentence | The maths | Main limit |
|---|---|---|---|
| `classifier.ts` (M4) | Estimates how likely the reader is struggling now, and how hard the page looks, from 14 measurements. | Logistic regression: weighted sum of normalised features → sigmoid → probability 0–1. The "why" lists the features with the largest weight × value. | Weights are a hand-set prior until the pilot data is trained (`ml/train.py`); one model for everyone. |
| `user-model.ts` + `rules.ts` (M4–M5) | What AdaptLens believes about this user: stated needs, what they keep or undo where, and how they are doing right now. | Current state: exponential moving average (0.3) with hysteresis (0.15) into ok / maybe / struggling. Preferences: kept/undone counts per (site kind × level), plus cold-start pseudo-counts from traits. | Coarse contexts (4 × 2); counts are per device. |
| `bandit.ts` (M5) | Picks which adaptation to offer. | Thompson sampling: one random draw from Beta(kept, undone) per adaptation, highest draw wins. Explores while unsure, exploits once it knows. | "Kept" = not undone within 60 s, a noisy signal. |
| `features/hard-parts` (A) | Marks where a page gets hard, before the reader gets there, and lets AdaptLens offer help just before a hard part. | Per paragraph: 0.4 × sentence length + 0.25 × syllables per word + 0.15 × share of long words + 0.2 × packing, each scaled 0–1, then 80 % text + 20 % page difficulty. Hard = score ≥ 0.55 **and** in the hardest 40 % of the page. | Readability formulas are English-only; long words stand in for rare words (no word-frequency list). |
| `features/explain` + `explain-depth.ts` (B) | Explains selected text next to it: a WordNet definition at once, then Gemini Nano on this device at the reader's preferred depth. | Depth = Thompson sampling over Simple / Normal / Detailed per kind of site; prior Beta(6, 1) for the default (from reading-difficulty trait or "struggling" now → Simple, else Normal) and Beta(1, 2) for the others; switching depth = "undone" for the old one, reading an answer to the end = "kept". | English only (Gemini Nano has no Urdu or Farsi); a cold model takes ~10 s; the definition list only covers the words WordNet ranks as common. |
| `features/explain/dictionary.ts` (B) | Finds a word's definition among 82,000 WordNet words without building a big object. | Each letter file is a sorted word array plus a parallel definitions array; binary search finds a word in ≤ 17 comparisons (log₂ of the largest letter's ~9,000 words). Measured against a plain object and a DAWG (compressed trie): smallest file, half the memory, 6× faster parse. | Definitions are 85 % of the bytes, so the key format barely changes the download. |
| `intents.ts` + `ml/train_intents.py` (C) | Turns a typed request ("this is too cluttered", "timer laga do") into one of 11 actions, on the device. | TF-IDF over word 1–2-grams and character 2–4-grams (each block L2-normalised) → multinomial logistic regression → softmax; act if the top probability ≥ 0.5, else ask "Did you mean…?" with the top 3. | 476 phrases (en 182, ur 142, fa 152; 21 Dec): held-out 0.64, cross-validated 0.65; phrasings far from the examples get a question, not an action. The team adds phrases; a separate examiner file (never trained on) is set up but still empty. |
| `shared/theme.ts` (after C) | AdaptLens's own look: three themes × light / dark / match system, chosen by the reader. | Each theme gives background, text and accent; every other colour is a mix of those, searched for the lightest that still passes WCAG (4.6:1 quiet text, 3.1:1 borders). A unit test checks 22 pairs in all six sets. | Only AdaptLens's own UI; the page and the adaptations keep their colours. |
| `chooseForIntent` in `bandit.ts` (C) | Picks which adaptation answers a request, learned per user and per request. | Thompson sampling over the request's candidates; the usual answer starts at Beta(2, 1), the others at Beta(1, 1), plus this user's kept/undone counts for that request. | A request with one candidate ("bigger text" → low-vision mode) has nothing to learn yet. |
| `drift.ts` (E) | How likely the reader has drifted from their study goal. | max(return, 0.35 × tab switches + 0.2 × hidden share + 0.2 × idle share + 0.25 × stall), each 0–1; return = back after 5–15 s away; stall = no forward progress for 1–3 min. Smoothed (60 % new) with hysteresis: drifting from 0.5, back below 0.3. | Weights are reasoned, not fitted; leaving the tab to look something up for the study counts as drifting. |
| `decideNudge` in `controller.ts` (E) | Decides whether the focus coach nudges. | benefit = drift score × P(welcome); P(welcome) = mean of Beta(kept + 2, undone + 1) from "Back to it" / "Not now"; nudge if benefit ≥ 0.35 + 0.4 × cost; 2 / 5 min cooldown; at most 4 per session. | One P(welcome) per person, not per kind of page. |
| `controller.ts` (M5) | Decides wait / suggest / apply, with a reason. | benefit = P(struggling) × P(kept); suggest if benefit ≥ 0.35 + 0.4 × cost, apply if ≥ 0.55 + 0.4 × cost (and the user allows it, the reader's own behaviour shows struggling, and it is not reader view). | Thresholds are reasoned, not fitted; tune them in the user study. |

Questions to expect, with short answers:
- *Why not deep learning?* 14 features and a few hundred pilot labels: a
  logistic regression is accurate enough, explainable feature by feature, tiny
  and runs on the device in microseconds.
- *Why a bandit and not just "most kept"?* Picking the current best forever
  never tries alternatives, so a good adaptation that was unlucky once is
  never offered again. Thompson sampling keeps trying while uncertain and stops
  by itself once the evidence is clear.
- *How do you avoid annoying people?* The user's automation level is a hard
  cap; interruptions cost more while typing, watching video, right after a
  page loads or after a recent action; cooldowns (2 min, 5 min after a "no");
  at most 3 actions per page; a new user only ever gets suggestions.
- *Is it private?* No network requests at all; everything is in
  `chrome.storage.local`; the dashboard exports or deletes it.
- *How do you know undo is exact?* `npm run check:undo` compares the page's
  HTML before and after for every adaptation, also on real sites.

## M1 — scaffold

- **Vite + CRXJS.** CRXJS reads `manifest.json` directly and bundles the
  content script, service worker and pages, so the manifest stays the single
  source of truth for entry points.
- **Consent gate in the content script, not dynamic registration.** A content
  script declared in the manifest runs from install. Registering it only after
  consent (`chrome.scripting.registerContentScripts`) would need separate host
  permissions. Instead the script checks `settings.consented` first and does
  nothing until it is true, which gives the README's "only after onboarding
  consent" behaviour with the minimal permission set.
- **Messages are validated at runtime** (`isMessage`) because Chrome types
  messages as `any`; the service worker never trusts their shape.
- **Sample pages are served over `http://localhost:5500`**, not `file://`,
  because content scripts skip `file://` pages unless the user enables
  "Allow access to file URLs".
- **E2E tests use Playwright's bundled Chromium.** Branded Chrome 137+ ignores
  `--load-extension`, so it cannot load the unpacked build in tests.

## M2 — interventions

- **One contract for every intervention** (`content/interventions/contract.ts`):
  `apply(options)`, `undo()`, `isActive()`, `currentOptions()`, `refresh()`,
  plus `changesText` so M5 can refuse to automate reader view. The bandit (M5)
  treats each id as one arm, so they must all behave the same way.
- **Changes are stylesheets and markers, never edits.** Every change is a
  `<style data-adaptlens-style>`, a `data-adaptlens-*` attribute or an
  `<adaptlens-ui>` shadow host. Undo removes exactly those, which is why the
  tests can compare the whole page HTML before and after and expect it to be
  identical. The page's text, inline styles and own attributes are not touched
  (focus mode even leaves `autoplay` in place and just pauses the media).
- **Sticky headers are unstuck, not hidden, by default.** Hiding removes
  navigation, which cognitive-accessibility guidance (W3C *Making Content
  Usable*) says should stay consistent and findable. Unsticking also fixes
  WCAG 2.2 SC 2.4.11 *Focus Not Obscured*. Hiding is an option in the popup.
  The marker stores the element's original position (`data-adaptlens-unstick="sticky"`)
  because once unstuck our own CSS makes it look static.
- **Focus-mode heuristics** (cheap, explainable, no ML): sidebars = `aside`,
  `complementary` role or "sidebar" in class/id, except inside the article;
  ads = class/id parts that are ad words (`ad`, `ads`, `advert`, `sponsored`…),
  `data-ad`, AdSense and ad-network iframes; fixed elements are hidden unless
  they cover half the screen (likely the app itself). Nothing that contains the
  main content is ever hidden. Limits: misses ads with obfuscated class names;
  may hide a fixed "skip to content" or chat widget the user wanted.
- ~~**CSS `zoom` for magnification**, not `transform: scale`, because zoom
  reflows the layout so text still wraps inside the window.~~ **Replaced in
  M7 by browser zoom** (see M7): CSS zoom does not trigger the site's
  responsive layout, and the real-site check found sideways scrolling on 5 of
  13 sites.
- **Reader view runs Readability on a copy** of the document (it mutates its
  input) and sanitises the result before showing it: scripts, `on*` handlers,
  `style` and `javascript:` links are removed. The dialog is modal, traps Tab,
  closes on Escape and returns focus to where the user was.
- **Fonts through the FontFace API**, not `@font-face`: it adds nothing to the
  page DOM, and `@font-face` inside a shadow root is ignored by Chrome.
  Atkinson Hyperlegible Next and OpenDyslexic are OFL-1.1; licences ship in
  `dist/licenses/`. Note for the viva: studies have not found that OpenDyslexic
  makes dyslexic readers faster or more accurate; it is offered as a
  preference, and the default preset uses Atkinson Hyperlegible.
- **SPA observer** watches only element additions/removals (not attributes,
  so our own markers cannot cause a loop), refreshes immediately inside the
  observer callback (before paint, so re-rendered clutter does not flash) and
  at most once per 300 ms after that. It only runs while an intervention is on.
- **Known trade-off:** CRXJS exposes the content-script chunks and fonts as
  web-accessible resources, so a website could detect that AdaptLens is
  installed by probing those URLs. Acceptable for a student prototype; worth
  revisiting before any public release.

## M2 follow-up — adaptations stay on across tabs (owner request, 2026-12-06)

- **What:** everything except reader view is saved in `chrome.storage.local`
  (`adaptations`: id → options). Every content script applies the saved set when
  the page loads and listens to `chrome.storage.onChanged`, so switching one
  on, off or changing an option in the popup updates every open tab at once.
- **Why reader view is excluded:** it shows one page's article in a modal
  dialog; opening it on every tab would take over the browser.
- **Focus timer:** stored as an end time (`sessionEndsAt`), not a duration, so
  every tab shows the same countdown. When it runs out or Stop is pressed, that
  tab removes focus mode from storage and all other tabs follow.
- **How this fits the README design:** these are the user's own standing
  choices. The learned, per-site-category preferences in the user model (M4)
  and the bandit's suggestions (M5) still come on top of them. M5 will need a
  rule for when a learned suggestion and a standing choice disagree (proposal:
  the user's explicit choice always wins).
- **Placeholder icon:** generated by `scripts/make-icons.mjs` (no
  dependencies) into `public/icons/`. Replace the PNGs with the real design
  later; keep the same file names.

## Stable build file names (2026-12-06)

- **Bug:** after `npm run build` without reloading the extension, every page
  logged `Failed to fetch dynamically imported module …/src-content-index.ts-<hash>.js`.
- **Cause (reproduced in Playwright):** Chrome reads the content-script loader
  and the manifest when the extension is loaded and keeps them until it is
  reloaded. Each build gave the content module a new hashed name and
  `emptyOutDir` deleted the old file, so the old in-memory loader imported a
  file that no longer existed. The manifest and `web_accessible_resources`
  were correct; the config was not wrong, only fragile.
- **Fix:** `vite.config.ts` writes stable names (`assets/[name].js`). Hashes
  only help HTTP caching, which extensions do not use. The old loader now finds
  the rebuilt module. Still reload the extension after a build: manifest,
  service-worker and new-chunk changes only take effect on reload.
- **Why the E2E tests did not catch it:** every E2E run loads the freshly
  built `dist/` into a brand-new browser profile, so the installed copy and the
  files on disk always match. The failure needs a stale installed copy, which
  only happens in a developer's own Chrome. The E2E suite now also fails on any
  console error from `chrome-extension://`, any "Failed to fetch dynamically
  imported module" and any `AdaptLens:` error, and checks file names are stable.

## M3 — sensing and labelling mode (2026-12-07)

Files: `src/content/sensing/{interaction,page-analysis,features}.ts`,
`src/shared/{feature-schema,labels}.ts`, `src/content/ui/{debug-panel,label-prompt}.ts`.

### What is measured and why

Every 5 s the content script builds a **feature vector** of 14 numbers that
describe the last 60 s of reading. M4's classifier turns it into a "this
section is hard" probability. Each signal is a known sign of reading
difficulty, or a page property that causes it:

| Feature | How it is computed | Why |
|---|---|---|
| `scrollBacksPerMin` | An upward scroll of at least max(150 px, 30 % of the viewport) below the lowest point reached counts once; scrolling down starts a new episode. Divided by visible minutes (at least 0.25, so one early scroll-back is not "60 per minute"). | Re-reading (regressions) is the classic sign of comprehension trouble. Jiggles are ignored. |
| `secondsPer100Words` | Each second, the time is shared between the paragraphs at least half on screen. Total time ÷ their words × 100. | Slow reading per word. About 25–30 s per 100 words is typical adult reading. |
| `meanParagraphDwellSec` | The same dwell, averaged per paragraph. | Lingering on paragraphs. |
| `zoomChanges`, `zoomLevel` | `devicePixelRatio` changes (browser zoom) and visual-viewport scale (pinch). The level is relative to page load. | Zooming in is a direct sign the text is too small. |
| `selections` | Selections that settle for 500 ms and differ from the last one. Length only; the text is never read. | Selecting text while reading (to keep place, to look up) is linked to difficulty. |
| `tabSwitches`, `hiddenFraction` | `visibilitychange` to hidden, and the share of time hidden. | Leaving the page often signals giving up or distraction. |
| `idleFraction` | Share of visible time with no input for 10 s or more. | Long pauses: either deep reading or stuck. The classifier decides with the other signals. |
| `textDensity` | Characters ÷ area of the reading blocks, per 1000 px². | Small, tight text is harder. |
| `avgLineLengthChars` | Characters per rendered line (block height ÷ line height), weighted by block length. | Lines over ~75 characters are harder to track (WCAG and typography guidance). |
| `fleschPage`, `fleschSection` | Flesch Reading Ease of the page and of the paragraphs on screen. | Text-level difficulty: long sentences and long words. |
| `distractions` | Visible ads, sidebars, fixed/sticky elements (unless focus mode unstuck them), playing media, marquee, and up to 5 running animations. Uses focus mode's detectors. | Clutter hurts attention (ADHD in particular). |

**Flesch in plain words:** score = 206.835 − 1.015 × (average words per
sentence) − 84.6 × (average syllables per word). Long sentences and long words
push it down. 60–70 is plain English, below 30 is academic, and it can go
below 0: the dense sample has about 110 words per sentence and scores about −69.
Syllables are estimated by counting vowel groups (dropping a silent final e),
which is about ±1 per word but fine as an average. Below 30 words there is no
score: the section falls back to the page's score, and the page to a neutral 60.

**Normalisation:** each raw value is clamped to a fixed range (for example
scroll-backs 0–6 per minute) and scaled to 0–1. The ranges are fixed rather
than learned so a vector means the same on every device from day one, and
logistic regression (M4) gets inputs on the same scale. `FEATURE_VERSION`
changes whenever the list or a range changes, and training rejects data
from another version.

**Sliding window:** events (scroll-back, zoom, selection, tab hidden) carry a
time stamp. A 1-second activity sample records visible / idle / away and
which paragraphs are on screen. Anything older than 60 s is dropped, so
memory stays small and the vector reflects "now". The page analysis (layout
reads, which are slower) is refreshed every 30 s and right after an
adaptation changes the page.

### Labelling mode

- The question comes after N seconds of **active** reading (tab visible,
  input within the last 30 s). Then the pilot data is about reading, not
  about a tab left open. It never comes while the user is typing in a field.
  It is not asked when no paragraphs are on screen.
- The vector is captured when the question appears (not when answered), so it
  describes what the reader just went through.
- It is a non-modal dialog in a shadow root. Focus moves to **Yes** (safe,
  because it never shows while typing) and returns where it was afterwards.
  Escape, "Not now" and a 30 s timeout skip it.
- **Privacy:** a stored answer holds the 14 numbers, the raw values, the
  hostname, the time and the active adaptations. It holds no page text, no
  selected text and no full URL. Up to 5000 answers are kept (oldest dropped),
  far below Chrome's storage quota. Export is a local file download (Blob plus
  a link with `download`), so no `downloads` permission is needed.
- The debug panel and labelling mode are global settings (like the
  adaptations). Both are off by default and labelled "Research tools" in the
  popup.

### Limits (say these in the viva)

- **Flesch is English-only** and rough on code, lists and headings. On
  non-English pages it is meaningless. M4 should treat it as a weak signal.
- **Dwell ≠ reading.** A paragraph on screen is not necessarily being read. We
  share time between the visible paragraphs and stop counting after 60 s
  without input, but we cannot know where the eyes are (no eye tracking).
- **Scroll-back thresholds are guesses** (150 px / 30 %). Pilot data will show
  if they need tuning.
- **Zoom detection** via `devicePixelRatio` also fires when a window moves
  between monitors with different scaling.
- **Distractions** reuse focus mode's rule-based detectors, so obfuscated ads
  are missed. They also count what is visible now: turning focus mode on lowers
  the count. That is intended, because features describe the page as the
  reader sees it.
- **Idle** cannot tell deep reading from being stuck. It is left to the
  classifier, combined with the other signals.
- **Labels are subjective** and come from a small pilot (the team and
  friends). The classifier will reflect these people, not all users.

## M4 — user model and prediction (2026-12-08)

The pipeline on every tab: features every 5 s (M3) → **classifier** →
**current state** in the **user model**. Site category and page difficulty
are computed once per page. M4 only predicts. Acting on a prediction is M5
(bandit and controller). Everything is visible live in the feature panel.

### classifier.ts — struggle classifier and page difficulty

**What it does.** It turns the 14 normalised features into a probability that
the reader is struggling right now. It also turns the 4 page-only features
(text density, line length, Flesch of the page, distractions) into a "page
difficulty" guess when the page loads, before any reading.

**Why logistic regression.** It is small enough to explain in a viva and to
check by hand. It needs little data (we will have a few hundred answers, not
thousands). It runs as one dot product, so it costs nothing every 5 s. Each
weight is readable: a positive weight means that feature points towards
"struggling".

**The maths in plain words.**
- score = bias + Σ weightᵢ × featureᵢ (each feature already scaled to 0–1).
- probability = 1 / (1 + e^(−score)). This is the sigmoid: score 0 → 50 %,
  +2 → 88 %, −2 → 12 %.
- Training (`ml/train.py`, scikit-learn) picks the weights that make the
  labelled answers most likely. This is maximum likelihood with a little L2
  regularisation (C = 1), so no single weight grows huge on a small dataset.
- `class_weight="balanced"` counts the rarer answer (usually "hard") more, so
  the model cannot score well by always saying "fine".
- Metrics come from 5-fold cross-validation: each answer is predicted by a
  model that never saw it. The script prints accuracy next to the
  "always guess the common answer" baseline, F1, ROC AUC and the confusion
  matrix.

**Starting weights (no pilot data yet).** `ml/weights.json` ships hand-set
weights (`"source": "hand-set prior"`) until the pilot data is trained. The
signs come from the reading literature. Re-reading (scroll-backs), slow
reading per word, zooming, selecting text, long lines, dense text,
distractions and leaving the tab point up; a higher Flesch score (easier
text) points down. Hidden time has weight 0, because being away is not
struggling. The bias −2 gives a calm reader on an easy page about 10–20 %.
`train.py` refuses to replace them with fewer than 30 answers or fewer than
8 of either kind, unless `--force`.

**Safety.** `validateWeights` checks the file format, the feature version,
that the feature names and weight counts match, and that every number is
finite. A unit test also checks that `train.py`'s feature list matches the
extension's. A bad training run therefore fails the tests, not silently in
the browser.

**Limits.**
- Linear: it cannot learn "long lines only matter when the text is also
  hard" (interactions), unless we add such a feature.
- It is trained on a small pilot (the team and friends), so it reflects those
  readers. Per-user learning happens in the bandit (M5), not here.
- The hand-set weights are an educated guess, not evidence. The README's user
  study is where accuracy is actually measured.
- Page difficulty uses the same "hard" labels as struggle, so it predicts
  "this page tends to be labelled hard", not an objective difficulty.

### user-model.ts (+ rules.ts) — traits, learned preferences, current state

**What it holds.**
1. **Traits:** what the user said in the optional "What helps you read?"
   step: reading takes extra effort / easily distracted / small or
   low-contrast text is hard. Stored in `chrome.storage.local`, and can be
   changed or cleared in onboarding or on the dashboard. The wording
   describes needs, not diagnoses.
2. **Learned preferences:** for each site category (news, docs, forum,
   other) and each adaptation, how often it was *kept* and *undone*. M4
   creates the structure; M5/M6 fill it from accept/undo.
3. **Current state:** the smoothed struggle probability and a bucket
   (`ok` / `maybe` / `struggling`) for this tab. It is kept in memory only,
   because it describes a moment, not the person.

**Cold-start rules (rules.ts), in plain words.** A new user has no history,
so every adaptation would look equal. The rules give each one imagined past
outcomes ("pseudo-counts"), starting from 1 kept and 1 undone, which is
neutral (50 %). Each trait adds imagined "kept" outcomes:
- reading effort → reading profile +3, ruler +2, reader view +1;
- distraction → focus mode +3, reader view +2, ruler +1;
- low vision → low-vision mode +4, reading profile +1.

Site categories nudge everyone: on news pages focus mode and reader view get
+1 kept; on docs reader view gets +1 undone, and on forums +2 undone (reader
view breaks threads).

The preference score is kept ÷ (kept + undone): the mean of a Beta
distribution. M5's Thompson sampling draws from the same Beta instead of
taking its mean. These priors are small on purpose. Six real undos turn a
low-vision user's 83 % for low-vision mode on docs into under 50 % (unit
tested). So a wrong guess corrects itself quickly, and learning is per
category.

Users who stated a need get "struggling" at 60 % instead of 65 %, because
missing a struggle costs them more than an unneeded suggestion. When AdaptLens
picks a reading profile itself, "reading effort" maps to the
dyslexia-friendly preset, low vision to "spacious", others to "comfortable".

**Smoothing and hysteresis (current state).**
- Raw predictions jump around, so the state is an exponential moving average:
  new = old + 0.3 × (prediction − old). The first prediction is taken as is.
  With a vector every 5 s, a real change shows fully after about 15–20 s, and
  one odd vector moves the average by at most 30 % of its jump (unit tested:
  one 0.95 among 0.1s does not flip the state).
- Buckets: below 40 % `ok`, then `maybe`, and from the threshold (65 %, or
  60 % with traits) `struggling`. Leaving `struggling` needs the average to
  drop 15 points below the threshold (hysteresis), so the state, and later
  the suggestions, do not flicker at the border.
- With no reading text on screen, the state is left unchanged. A
  single-page app navigation (address change) resets the page guesses.

**Limits.**
- Traits are self-reported and coarse (3 checkboxes). Many users will tick
  none; then everything rests on learning.
- Preferences are per category, not per site: a user who loves focus mode on
  one news site but not another is averaged.
- Prior sizes (1–4) and thresholds (0.4 / 0.65 / 0.15) are reasoned
  choices, not fitted. The study can tune them.
- The struggle state resets on every page load (by design: it is "now").

### site-category.ts

Well-known hostnames decide straight away (subdomains included,
look-alikes not). Otherwise the address and page structure add points.
- **docs:** `docs.` subdomains, `/docs/` paths, code blocks, big navigation,
  anchored headings.
- **news:** publish-date meta, `og:type=article`, bylines, NewsArticle schema,
  `/2026/12/` paths.
- **forum:** forum schema, many comment/reply elements, voting, `/t/` or
  `/questions/` paths.

The highest score wins if it reaches 2 points (ties: forum > docs > news,
because those signals are more specific). Otherwise the page is "other".
Reasons are shown in the feature panel. Only tags, attributes and the address
are read, never page text. Limit: it is rule-based and will misfile some
sites. The list of known hosts is short and can grow from the real-site
checks in M7.

## M5 — adaptation engine and initiative (2026-12-10)

The loop on every tab, every 5 s: prediction (M4) → **bandit** picks an
adaptation → **controller** decides wait / suggest / apply → the **suggestion
chip** or **explanation toast** shows it → the user's reaction is saved in
the user model → the bandit learns. Glue code: `src/content/engine.ts`.

Owner decisions (2026-12-10):
- **Scope.** The toast and chip were built now rather than left to M6.
  AdaptLens's own changes (automatic or accepted) apply to **this tab only**.
  What is learned (kept/undone counts, blocks, the options the user picks)
  is saved and used on **every** tab.
- **Pause on this site** leaves the site completely alone: no sensing, no
  suggestions, and every adaptation removed there (popup ones too) until
  resumed.

### bandit.ts — contextual bandit with Thompson sampling

**What it does.** When AdaptLens may act, it picks which adaptation to offer.

**Why a bandit.** Each offer is an experiment with a yes/no outcome (kept or
undone). Over time we want to offer what works for this user (exploit), and
keep trying alternatives while we are unsure (explore). A multi-armed bandit
is the standard tool for exactly that trade-off. It needs no training data,
and it learns from a handful of outcomes.

**The maths in plain words.**
- For each adaptation in each context (site category × struggle bucket
  "maybe"/"struggling"), the belief about its keep-rate is a
  **Beta(kept, undone)** distribution: a curve over 0–1.
  - Its mean is kept ÷ (kept + undone).
  - It is wide when there are few outcomes and narrow when there are many.
- The counts are the cold-start prior (rules.ts: 1 + trait boosts) plus the
  learned outcomes.
- **Thompson sampling:** draw one random value from each arm's curve, and
  offer the arm with the highest draw. Good arms usually win. Little-known
  arms sometimes draw high and get tried. Clearly bad arms almost never win.
  Exploration fades by itself as evidence grows; there is no exploration rate
  to tune.
- Beta draws are made from two Gamma draws (X ÷ (X + Y)), using the
  Marsaglia–Tsang method. The randomness can be seeded, so tests are
  repeatable.
- **Contextual:** separate counts per context, so focus mode can win on news
  while the reading profile wins on docs, and behaviour can differ between
  "maybe" and "struggling".
- Arms already on, and arms blocked with "Don't do this again" for this kind
  of site, are not offered.

**Evidence it works (unit tests):**
- A simulated user keeps the reading ruler 80 % of the time and everything
  else 20 %. After 200 rounds, the ruler is picked in over 35 of the last 50
  draws, while early rounds still tried at least 4 arms.
- A low-vision user is offered high-contrast mode most often from the start.

**Limits.**
- Outcomes are noisy: "kept" means "not undone within 60 s", which may just be
  a user who did not notice.
- Contexts are coarse (4 categories × 2 buckets).
- Each tab reads and writes the model separately, so two tabs saving at the
  same moment can lose one count. Learning tolerates that.
- Counts never decay, so a change in taste is learned slowly. Reset is on the
  dashboard (M6). Since M7 each count is capped at 1000 when read, which keeps
  the sampler fast and stops one context dominating forever.

### controller.ts — mixed-initiative controller

**What it does.** It decides whether to wait, suggest (the user decides), or
apply by itself (with an explanation and Undo).

**The maths in plain words.**
- **benefit** = P(struggling) × P(kept). P(kept) is the chosen arm's average
  keep-rate, so a likely-unwanted change is not worth an interruption even if
  the reader struggles.
- P(struggling) is the stronger of two estimates:
  - the smoothed struggle probability from reading behaviour (when the bucket
    is not "ok");
  - during the page's first minute, the page-difficulty guess, if it is at
    least 0.75.
- **interruption cost** (0–1):
  - +0.5 while a video or audio plays;
  - +0.2 in the page's first 30 s;
  - +0.2 if AdaptLens acted in the last 10 minutes.
- **Suggest** if benefit ≥ 0.35 + 0.4 × cost. **Apply** if
  benefit ≥ 0.55 + 0.4 × cost, *and* the user chose "Make changes for me",
  *and* the reader is "struggling" by their own behaviour (never on the page's
  look alone), *and* the adaptation is not reader view (it replaces how the
  text is shown, so it is only ever suggested).
- **Hard rules, checked first:**
  - paused site;
  - automation level "Only when I ask";
  - the user is typing;
  - AdaptLens UI already showing (chip, toast, labelling question, reader
    view);
  - more than 3 actions on this page;
  - cooldown of 2 min after an action, or 5 min after a "no";
  - the first 10 s on a page;
  - nothing left to offer.
- **Every decision carries a reason.** The feature panel shows the latest one,
  e.g. "wait: cooling down (55 s left)" or
  "suggest focus-mode: benefit 0.47, cost 0.20 ≥ suggest bar 0.43".

**Why this design.** The README asks for "confidence × interruption-cost
thresholds + the user's automation cap". This is the simplest version of that
idea from mixed-initiative interface research (Horvitz, 1999): act only when
the expected value of acting beats the cost of interrupting, and let the
user's stated preference cap the initiative. A new user with no stated needs
gets **suggestions** (benefit ≈ 0.9 × 0.5 = 0.45 < 0.55), not automatic
changes. AdaptLens only becomes automatic for adaptations it has learned the
user keeps.

**Bug found while testing (fixed).** On the dense sample, the page's look
(0.94) was stronger than the reading evidence (0.86). The decision was then
labelled "based on the page" and only suggested, even though the reader
really was struggling. Now any reading evidence makes it a reading-based
decision, and the stronger estimate is still used. There is a unit test for
this.

**Limits.**
- The thresholds (0.35 / 0.55 / 0.4) and cooldowns are reasoned, not fitted;
  the user study should tune them.
- The cost model is crude: it does not know if the user is skimming or
  studying.

### Learning from reactions (engine.ts)

| User reaction | Learned as |
|---|---|
| Accepts a suggestion, or keeps an automatic change, and it is still on 60 s later | kept |
| Undo in the toast, or switched off (e.g. in the popup) within 60 s | undone |
| "Not now" or Escape on a suggestion | undone (and a 5 min cooldown) |
| "Don't suggest/do this on <kind of> sites" | undone + blocked for that site category |
| Suggestion ignored until it hides | nothing (silence is not a "no") |

Options the user chooses in the popup (e.g. their reading-profile preset,
contrast theme) are remembered in the user model. AdaptLens uses them
whenever it applies that adaptation itself, on any tab. Remembered focus
sessions are never restarted automatically.

### Chip and toast (accessibility)

- Shadow roots, so no page CSS gets in and nothing leaks out. Text is set
  with `textContent` only.
- **They never take focus**, which would interrupt reading or typing. They are
  announced through a polite live region. Keyboard users reach them with Tab
  from the end of the page or with **Alt+Shift+A**. Escape closes them.
- They auto-hide (chip 30 s, toast 15 s), but never while hovered or focused
  (WCAG 2.2.1, timing adjustable). Undo stays available in the popup
  afterwards.
- Each says **why** in plain words: the top two features that pushed the
  struggle prediction up (weight × value from the classifier itself), e.g.
  "because you scrolled back to re-read several times and the lines are very
  long".

## M6 — interface and dashboard (2026-12-10)

Owner decisions: "Delete everything" also removes consent (closest to a clean
uninstall); the activity log keeps hostnames only.

- **Activity log** (`storage.activity`, newest 200): suggested / applied /
  accepted / dismissed / undone / kept / blocked, with the plain-language
  reason. It makes the system *scrutable*: the user can see what it did and
  why, not only the current state. Capped so storage stays small; hostname
  only, so it is not a browsing history.
- **Dashboard** shows the bandit's actual numbers: learned kept/undone counts
  per context and "chance you keep it" = preferenceScore (the Beta mean,
  including the starting guess), so what the user sees is exactly what drives
  decisions. Blocks, remembered choices and paused sites can be undone one
  by one.
- **Reset** forgets learned counts, blocks, remembered options and the log, but
  keeps stated needs and settings: those are the user's own answers, edited on
  their own form. **Delete everything** clears `chrome.storage.local`; every
  tab sees consent disappear and undoes its changes (same path as pause).
  Destructive buttons need a second, explicit confirm; Cancel gets focus.
- **Export** is one JSON file of every storage key (defaults filled in), made
  with a download link, so no `downloads` permission is needed.
- **Badge**: number of adaptations on the tab; blue = the user's own, purple =
  at least one AdaptLens applied on this tab, grey "II" = paused. Colour is
  never the only signal: the tooltip (the toolbar button's accessible name)
  says the same in words. Logic is a pure function (`shared/badge.ts`).
- **Popup** shows the last AdaptLens change on this tab with its reason and
  Undo. Undo from the popup is learned immediately as "undone" (not only when
  the 60 s keep timer ends).
- **Onboarding** is 4 short steps (consent with permission explanations →
  optional needs → automation level → where things are). Focus moves to each
  step's heading so screen-reader and keyboard users are not left on a
  removed button.

**Limits.** The log and counts are per device (no sync until M13). Export is
not re-importable yet. The dashboard does not show the classifier weights
(they are the same for everyone until a personal model is trained).

## M7 — tests and hardening (2026-12-11)

**Real-site breakage check** (`npm run check:sites`, `tests/sites/`). Opens
13 real, varied sites (Wikipedia, MDN, BBC, Guardian, GitHub, Stack
Overflow, Hacker News, GOV.UK, NHS, W3C WAI, Reddit, a plain-text RFC, an SVG
image) with the development build and checks every adaptation: it applies or
declines with a reason, article text stays visible, no new sideways
scrolling, Off leaves no markers (and the same HTML on pages that do not
change themselves), no AdaptLens errors, page-analysis time. It writes
`docs/breakage-report.md`. Kept out of `test:e2e` because it needs the
internet and real sites change daily; a ✗ is a lead, not proof.

**Finding 1: magnification by CSS `zoom` breaks layouts.** Low-vision mode
added sideways scrolling on GOV.UK, NHS, MDN, GitHub and the Guardian. CSS
zoom enlarges the page but the page still thinks the window is 1280 px wide,
so its responsive (narrow-window) layout never starts. **Decision:** real
browser zoom through `chrome.tabs.setZoom` (no permission needed), in
"per-tab" scope so other tabs of the same site are not zoomed. The tab's own
zoom is remembered in `chrome.storage.session` (memory only) and put back on
Off. After the fix: no sideways scrolling on any of the 13 sites.
Consequences handled:
- AdaptLens's own zoom must not look like "the reader zoomed in" (a struggle
  signal): `ignoreOwnZoomChange()` moves the zoom baseline instead.
- Chrome resets per-tab zoom when the tab navigates; the new page's content
  script asks again (low vision is an all-tab adaptation).
- If AdaptLens is reloaded while a tab is magnified, the old page script
  cannot ask for the zoom back. Session storage is cleared by the reload, so
  the next service-worker start releases any per-tab zoom it has no record of.
  It re-checks the record after reading the tab's scope, so a magnification
  that is starting at that moment is never undone.
- CSS zoom remains as a fallback if browser zoom is refused.

**Finding 2: a corrupted count could freeze a tab.** The Gamma sampler loops
until it accepts a sample; with a NaN shape no sample is ever accepted.
**Decision:** sanitise everything read from storage (`migrateUserModel`,
`sanitiseSettings`, `sanitiseAdaptations`, activity filter): unknown ids,
categories and traits dropped, counts made whole numbers 0–1000, wrong types
replaced by defaults. The sampler also refuses bad shapes itself.

**Finding 3: enum-like options were checked with `in`.** `'toString' in
PALETTES` is true (inherited), so a crafted message could select a function as
a colour palette. **Decision:** `Object.hasOwn`. Non-finite focus end times
become "no timer".

**Extension reloaded with tabs open.** Old content scripts are cut off
("Extension context invalidated") but their timers keep running. **Decision:**
every 5 s the script checks `chrome.runtime.id`; once gone it undoes all its
changes, stops, and logs one info line asking for a reload. Save errors are
not logged once the extension is gone (they cannot succeed and only alarm).

**Odd documents.** Content scripts on `<all_urls>` also run on SVG and XML
files. **Decision:** only HTML documents with a body are adapted; plain-text
files (which Chrome shows as HTML) are adapted like pages.

**Repeated failures.** A measurement that throws every 5 s on an unusual page
would fill the console. **Decision:** `failSafe` stops measuring on that page
after 3 failures in a row; adaptations keep working.

**Cost on huge pages.** Page analysis walks the whole DOM. **Decision:** the
next analysis waits at least 500 × the last pass's duration (≤ ~0.2 % of the
time), between 30 s and 5 minutes. Measured on the 13 sites: 1–50 ms per pass,
so the 30 s default holds everywhere tested.

**What was not changed.** Iframes are not adapted (top frame only, as
before): adapting third-party frames would need more permissions and usually
means ads. Bot checks on some sites (Stack Overflow) interrupt the automated
check; they are noted in the report, not failures of AdaptLens.

**Limits.** The real-site check sees a first visit without cookies (consent
banners may cover content) at one window size. It cannot judge how things
look; the manual script does that.

## Owner feedback after M7 (2026-12-17)

- **Focus mode left a narrow column.** Hiding sidebars empties their grid or
  flex tracks, but the article keeps its own narrow track. **Decision:** mark
  the article's column (the element on its path whose siblings were hidden)
  with `data-adaptlens-widen`: it spans the whole row (`grid-column: 1 / -1`,
  `flex: 1 1 auto`), up to 64rem wide, centred. Pages where nothing beside the
  article was hidden are not touched. Undo removes the mark.
- **All AdaptLens cards on the right.** Most pages put their text on the left,
  so the feature panel moved to the top-right and every card (suggestion,
  toast, labelling question, focus timer, note card, flag form) sits in the
  bottom-right corner. The focus timer is the lowest; other cards move up
  above it while it shows (`:host-context(html[data-adaptlens-focus-timer])`).
- **Migraine-friendly mode** (new adaptation). Common triggers on screens are
  glare, high contrast and motion. **Decision:** muted colours that avoid pure
  white and black ("dim": #d9d4cb on #24211e, ≈ 8.6:1; "soft light": #3b3631
  on #e9e3d8, ≈ 9.5:1, both above WCAG AAA 7:1), a click-through warm tint
  (multiply blend, 0–40 %), optional dimmed images and video, every animation
  and transition stopped, autoplaying media paused. Low-vision colours win when
  both are on, since its needs are stricter. A new stated need ("Bright screens
  or moving content bother me") gives it a cold-start boost of 4 in the bandit.
  **Limits:** animated GIFs and canvas animations cannot be stopped by CSS;
  the tint also tints images (by design: less glare).
- **Reader view on a list of links.** Readability returned a 200-character
  "article" from the sample index. **Decision:** also require Readability's
  `isProbablyReaderable` (enough paragraph-like text), so index and search pages
  get "No article found on this page.".
- **Design of the extension pages.** One typeface, Atkinson Hyperlegible Next
  (made for low-vision readers, bundled, no download), cool paper and ink, and
  violet only for AdaptLens itself (its changes, the "on" state, the ring
  mark). Chrome gives extension pages a body font of 75 % Segoe UI, so the font
  is set on `body`. Adaptation settings show only once an adaptation is on, to
  keep the popup short.

## M8 — annotations (2026-12-17)

**What.** Select text → a small toolbar offers **Highlight** and **Add note**
(keyboard: Alt+Shift+H). Click a highlight to edit its note, change its colour
or delete it. **Flag a problem** (from the toolbar button): point at a part of
the page, say what is wrong (7 kinds, e.g. low contrast, no image description),
add a comment. The dashboard lists highlights per page and flags per site.

**Drawing highlights without touching the page: CSS Custom Highlight API.**
The usual way (wrapping words in `<mark>`) rewrites the page's DOM, which can
break page scripts and React re-renders, and goes against our rule of never
changing page text. `CSS.highlights` lets Chrome paint Ranges directly: the
page's HTML stays byte-for-byte the same (checked in the E2E test). Limit: a
painted highlight cannot receive clicks, so clicks are hit-tested with
`caretRangeFromPoint` against the shown Ranges.

**Finding highlights again: text quote with context** (the W3C Web Annotation
"TextQuoteSelector" idea). Stored: the words, 32 characters before and after.
On load, every occurrence of the words is scored by how many context
characters match around it; the best wins. In plain words: if "the water"
appears twice, the one followed by "is muddy" is the one you marked. It
survives ads, comments and layout changes that would break a stored DOM path;
it fails only if the words themselves change. Pages that re-render (SPAs) are
re-anchored at most once a second after a change.

**Flag targets** are stored as a CSS selector (a unique id, else a short
`tag:nth-of-type` path) plus a short description (tag and its label or first
60 characters), so M9 can find and show them again.

**Privacy.** Highlights need the page address and the highlighted words; they
are the only place AdaptLens stores either, on this device only, and each can
be deleted. The page key drops the `#fragment` (same article, other section).
Flags store the site, the page address and the element description.

**Limits.** No highlights inside iframes or shadow DOM of the page; a
highlight whose words are no longer on the page is kept but not shown;
selections longer than 500 characters are refused (notes are for passages,
not whole pages).

**Note on the real-site check (2026-12-17).** Wikipedia can show "HTML differs after Off" for low-vision mode:
at 150 % browser zoom the window is narrower, and Wikipedia's own script changes its table-of-contents class on
`<html>` (`vector-feature-toc-pinned-clientpref-1`). That is the site's response to zoom, the same as pressing
Ctrl and +, not something AdaptLens left behind. Migraine-friendly mode passed on all 13 sites.

## M8.5 — read aloud (2026-12-17)

**What.** Select text and click **Read aloud** on the selection toolbar (M8),
press **Alt+Shift+R**, or click **Read aloud** in reader view's top bar: AdaptLens reads it sentence by sentence and highlights
the sentence being read. A card at the bottom right has Back / Pause / Next /
Stop, speed, pitch, voice (grouped by language) and Try voice; the choices are remembered (`readAloud` in storage).
Code: `src/features/read-aloud/` (`sentences.ts`, `voices.ts`, `player.ts`,
`highlight.ts`, `controls.ts`, `settings.ts`, `index.ts`).

**Speech: the browser's `speechSynthesis`, on-device voices only.** Chrome
lists two kinds of voice: ones installed in the operating system
(`localService === true`) and "Google …" voices that are synthesised on a
Google server, so the selected text would leave the computer. AdaptLens
promises no network use, so only local voices are listed or used, even when an
online voice is the system default. If there is none, a card says so in plain
words and tells the user where Windows adds voices; nothing is spoken. No new
permission: `speechSynthesis` is a normal web API.

**Which voice.** In order: the voice the user chose before (if still
installed); the system default if it speaks the page's language; a voice with
exactly the page's language (`lang` of the nearest element, e.g. `en-GB`);
any voice with the same main language (`en`); the default; the first. This
gives a sensible voice on a French page without asking.

**Voice control.** The voice menu groups voices under language-and-accent
headings ("English (United Kingdom)", "English (United States)", via
`Intl.DisplayNames`), the page's language first, so accents are easy to
compare; Windows' " - English (…)" suffix is dropped from names under a
heading. **Try voice** pauses reading and plays one short sample sentence with
the chosen voice, speed and pitch; Play goes back to the paused sentence.
**Pitch** offers 0.5–1.5 ("Lower (−25 %)", "Normal", …): the API allows 0–2,
but beyond about ±50 % most voices sound distorted. Speed, pitch and voice are
saved; a value saved before pitch existed gets pitch 1. The Web Speech API has
no "gender" or "style" field, so the kind of voice is chosen by picking a
voice; more voices come from Windows Settings → Time & language → Speech.

**From selection to sentences (the maths in plain words).** The text nodes
inside the selection are joined into one string, remembering where each node
starts in it (a table of offsets). A line break is inserted wherever the text
moves to a new block (paragraph, heading, list item), so a heading does not
run into the next sentence. The string is cut with `Intl.Segmenter` (the
Unicode sentence rules, language-aware). Each sentence is a pair of offsets
(start, end); looking those up in the offset table gives the text node and
position where it starts and ends, i.e. a DOM `Range` over the original text.
Script, style and `aria-hidden` text is skipped. Two fixes on top:
- the Unicode rules end a sentence after "Dr." or "e.g."; a short list of
  English abbreviations is joined back to the next sentence;
- a sentence longer than 220 characters is cut at the last comma, semicolon or
  colon (else the last space) before the limit, because Chrome stops some voices
  after about 15 s of one utterance, and shorter pieces make pause and speed
  changes respond quickly.

**One utterance per sentence.** The player speaks a sentence, waits for its
`end` event, then speaks the next. So the highlighted sentence is always the
one being spoken, also with voices that send no word `boundary` events (many
Windows voices don't). Pause cancels the utterance and Play reads the current
sentence again from its start: `speechSynthesis.pause()` is unreliable on some
systems, and hearing the whole sentence again helps the listener find their
place. A generation counter ignores the `end`/`error` events that a cancelled
utterance still fires; speak is called ~40 ms after cancel because Chrome can
drop a speak that comes straight after a cancel.

**Highlight without touching the page.** The CSS Custom Highlight API paints
over a `Range`; no element is wrapped and no text changes (checked in the E2E
tests by comparing `body.innerHTML`). Colours: violet `#ddd5ff` background
with `#14112b` text (about 14:1, set together so it works on dark pages) and a
violet underline that stays visible in forced-colours mode. `::highlight()`
rules only apply in the tree that holds the text, so inside reader view (a
shadow root) the same rule is added to the shadow root; the Range itself works
there unchanged (tested). If the sentence is off screen it is scrolled into
view (smoothly unless the user prefers reduced motion).

**Keyboard and screen readers.** Alt+Shift+R reads the selection; with nothing
selected while reading it moves focus to the card (like Alt+Shift+A for the
other cards). It avoids Alt+Shift+A and Alt+Shift+H (AdaptLens) and Chrome's
own Alt+Shift+I and Alt+Shift+T. Esc stops reading; it is caught before the
page only while the card is shown, so in reader view the first Esc stops
reading and the second closes the reader. The card does not take focus when
it appears. Its sentence counter is not a live region (a screen reader would
talk over the voice); only Paused / Stopped / errors are announced. Reader
view is modal, so Tab past the card's last control returns to the reader.
Inside reader view the selection lives in a shadow root, which
`document.getSelection()` cannot see; `ShadowRoot.getSelection()` (Chrome) is
asked first.

**Lifecycle.** Started and stopped with the rest of AdaptLens: nothing without
consent, nothing on a paused site, stopped when the page is left (`pagehide`),
when reader view closes, or when AdaptLens is reloaded. Reader view does not
import read aloud; read aloud sets a hook that shows the reader's button.

**Limits (say these in the viva).**
- Voice quality and languages depend on what the operating system has
  installed; with no local voice the feature cannot work, by design.
- Sentence rules are imperfect for unusual text (lists without punctuation,
  code, other languages' abbreviations); the abbreviation list is English only.
- Sentence-level, not word-level, highlighting (word boundaries are not
  reported by all voices).
- Pause resumes from the start of the sentence, not mid-sentence.
- Text in iframes and in other sites' shadow roots is not read (top document
  and reader view only).
- Not yet suggested by the engine: AdaptLens should first see it used by hand.
- When "Show the Highlight button when I select text" is off, the toolbar (and
  its Read aloud button) is hidden; Alt+Shift+R still works.

**Toolbar button (M8 integration).** The toolbar's buttons keep the page's
selection (mouse down is prevented), so Read aloud reads exactly what is
selected. The button is only added where the speech API exists. Clicking a
toolbar button ends in a `mouseup` that bubbles to the page; that used to look
like the end of a new selection and brought the bar straight back, so
selection handling now ignores events from inside AdaptLens's own UI.

## Demo phase — guardrails (2026-12-19)

Feature freeze until the presentation on 22 Dec: no new milestones, only
fixes, guardrails, design and speed. Each change is saved as its own patch in
`patches/` (git-ignored) so it can be undone alone with `git apply -R`.

### Feature flags (`src/shared/flags.ts`)

- **What.** One on/off switch per user-visible feature (the six adaptations,
  suggestions and automatic changes, highlights and notes, flag a problem,
  read aloud, the feature panel, labelling). Stored under `featureFlags` in
  `chrome.storage.local`.
- **Why.** A feature that misbehaves on the day can be switched off in one
  click, without editing code or rebuilding. The **demo profile** turns on only
  the features that tested solid in `docs/demo-readiness.md`; it is computed
  from the same status table (`FEATURE_STATUS`), so the doc and the code cannot
  disagree silently (a unit test checks it).
- **How it is enforced.** Each feature asks `flagOn(id)` before it runs, at the
  one place every path goes through: `toggleIntervention` and `syncWithSaved`
  (so no message or saved setting can apply a switched-off adaptation), the
  engine (a switched-off adaptation is treated as "already on", so the bandit
  never picks it, and switched-off suggestions return before deciding),
  annotations (`render`, the toolbar, Alt+Shift+H, `flagProblem`), read aloud
  (`readRange`) and the research tools. The popup hides switched-off entries.
  Changing a flag reaches every open tab through `storage.onChanged`, and a
  feature switched off is undone at once on the page.
- **Safe default.** Missing or damaged flags mean "on", so an install without
  flags behaves exactly as before.
- **Hidden.** The switches are in a Developer section of the dashboard that
  only appears when the address ends in `#developer`. It is not a security
  boundary (anyone can type the address); it only keeps a test tool out of
  ordinary users' way.
- **Limit.** Flags switch features off; they do not fix them. A switched-off
  feature's saved data (highlights, saved adaptations) is kept and comes back
  when the flag is turned on again.

### Fail-safe wrappers (`src/content/guard.ts`)

- **What.** `guarded(label, action, restore)` wraps every action the reader
  starts: each popup request (`answer` in `content/index.ts`), every on-page
  button (`makeButton` and the other button helpers go through
  `onSafeClick`), the shortcuts (Alt+Shift+H, Alt+Shift+R, Esc handlers), the
  selection toolbar, note card, flag picker, reader view, focus-timer Stop,
  suggestion and toast buttons, and read aloud's controls. If the action throws
  (or its promise rejects):
  1. the error goes to the page's error log (`recentErrors()`, the newest 50)
     and the console as `AdaptLens: <label> failed`;
  2. `restore` puts the page back: `toggleIntervention` undoes an `apply()`
     that failed half-way; a failing button closes its own card
     (`closeCardOf`); read aloud stops speech, highlight and card together;
     reader view falls back to `forceClose`, which removes each trace on its
     own;
  3. the reader sees one calm line, "Couldn't do that on this page." (a small
     card bottom-right, `ui/notice.ts`, polite live region, goes away by itself
     or on Esc). Requests from the popup show the line in the popup instead.
- **Clean-up never stops half-way.** `safely(label, step)` runs one clean-up
  step and logs instead of throwing, so `undoAll`, `deactivate`, the orphan
  shutdown and `stopReading` always run every step, even if one fails.
- **Quiet where the reader did nothing.** Automatic changes, starting
  AdaptLens on a page and the selection toolbar failing are logged and put
  back without a message: a message the reader did not cause would only worry
  them.
- **Limit.** A guard catches errors in AdaptLens's own code. It cannot stop a
  page's own scripts from undoing or fighting a change (the SPA observer
  re-applies those), and an error inside the browser's speech engine is only
  seen when the voice reports it.

### Timeouts and cancellation (`src/shared/async.ts`)

- **What.** `withTimeout(promise, ms, what, signal?)` settles like the promise,
  or rejects with `TimeoutError` after `ms`, or with `CancelledError` the
  moment the `AbortSignal` fires. The timer is always cleared. Limits live in
  one place, `TIMEOUTS`.
- **Where it is used.**
  | Work | Limit | On timeout | Cancelled by |
  |---|---|---|---|
  | Read aloud: settings + voice list before reading starts | 3 s | "Reading aloud didn't start: the voices took too long to load. Try again." | Esc, Stop, a new read, leaving the page (`stopReading` aborts it) |
  | Popup → page replies (state, toggles, flag a problem) | 3 s | "The page didn't answer in time. Reload the tab and try again." | closing the popup |
  | Popup → saving an adaptation | 5 s | "Saving took too long. Please try again." | – |
  | Dashboard export, reset, delete everything | 5 s | "Export took too long. Please try again." (and the same for the others) | – |
  | Reader view (Readability) | 2 s budget | see below | – |
  | On-device AI, first token / total | 8 s / 30 s | – (no AI in this build) | – |
- **Why cancellation matters as much as the timer.** Without it, an answer
  that arrives late (the voice list after 1.5 s) would open a card and start
  speaking after the reader had already pressed Esc. With it, a cancelled load
  is simply ignored.
- **Readability is synchronous.** It cannot be interrupted by a timer once
  started (JavaScript runs it to the end). The guard is up front instead:
  pages with more than 60 000 elements are declined ("This page is too long
  for reader view."); a run over 2 s is logged as a warning for tuning. Moving
  it off the click path (lazy loading, idle time) is Phase 2 work.
- **Not timed on purpose.** The content script's own start-up reads (saved
  adaptations, user model, highlights) have no timeout: giving up early would
  race with an answer that arrives later and starts things on a page we had
  already given up on. Until they answer, the page simply stays as it was,
  with no spinner. Speech that the voice never starts is also not timed: the
  browser gives no reliable "started" signal for every voice.
- **No AI yet.** The AI limits are recorded for M10 so they are agreed before
  any model is added; there are no AI calls in this build (feature freeze).

### "AdaptLens active" means ready (start-up race fix)

- **Found by** a one-off E2E failure (annotations: the selection toolbar did
  not appear) while running the suite for the guardrails.
- **Cause.** The content script logged "AdaptLens active" as soon as it had
  *started* starting: saved adaptations, the engine and the selection toolbar
  were still being set up asynchronously. A selection made in those few
  milliseconds was missed. Real readers rarely select that fast, but a demo
  click right after a page loads can.
- **Fix.** `start()` now awaits the start-up (`activateSafely`) before the log
  line, so "active" is only said once everything listens. The settings
  listener is registered before the wait, so no change is missed meanwhile.

### Panic button: "Restore this page" (popup, Alt+Shift+Z)

- **What.** One action that puts the page back the way the site made it, all
  at once: reading aloud stops (speech, sentence highlight, card), the
  suggestion, toast, notice, note card, selection toolbar, flag picker,
  feature panel and labelling question close, highlights are no longer drawn
  on this page, and every adaptation is undone (reader view and low-vision
  browser zoom included). Message `RESTORE_PAGE`; `restorePage()` in
  `content/index.ts`.
- **Why.** On the day, if anything looks wrong, one key gets a clean page back
  without reloading or explaining. It also gives readers a simple way out.
- **Design choices.**
  - *Each step on its own* (`safely`): a fault in one part cannot leave the
    others on screen.
  - *Adaptations switch off everywhere.* Adaptations are shared across tabs
    (M2 follow-up), so the saved ones are cleared too; otherwise the popup
    would show them "On" over a clean page, and the next storage change would
    bring them back. This matches switching each one off in the popup.
  - *The text selection is cleared* as well: otherwise releasing Shift after
    Alt+Shift+Z ends a "selection" and the Highlight toolbar pops straight
    back (found by the E2E test).
  - *Nothing is deleted.* Highlights stay saved (dashboard; drawn again after a
    reload or when a new highlight is made), learned preferences stay, the
    feature panel and labelling settings stay as they were.
  - *Nothing is learned from it.* The change waiting for its one-minute "kept"
    verdict is dropped instead of counted as undone, so a panic during a demo
    does not teach the bandit, and the usual cooldown applies before AdaptLens
    acts again.
  - *Shortcut.* Alt+Shift+Z, chosen like the others to avoid Chrome's
    Alt+Shift+I/T and AdaptLens's A/H/R. It is a page shortcut (listened for
    from the moment the content script starts), not a browser-wide command,
    so it works when the page has focus; the popup button works from anywhere.
- **Tested** after every E2E test: each spec's `afterEach` sends
  `RESTORE_PAGE` to every page still open and checks that no marker,
  AdaptLens element, drawn highlight or speech is left
  (`expectRestoreCleansUp` in `tests/e2e/fixtures.ts`), plus two dedicated
  tests in `guardrails.spec.ts` with everything switched on at once.

## Feature A — hard-parts map (2026-12-19)

Files: `src/features/hard-parts/{score,map,index}.ts`; controller input
`hardAhead` (`src/intelligence/controller.ts`); feature-panel list
(`src/content/ui/debug-panel.ts`); flag `hard-parts`.

**What.** A slim rail at the right edge of the window with one violet mark per
hard part of the page, placed where that part sits (top of the rail = top of
the page). A mark is a button: clicking it (or Tab to it and Enter) scrolls the
part near the top, tints it for 1.5 s and says "Moved to hard part 2 of 3: long
sentences and long words." Hover or focus shows why the part is hard. A part
that has been on screen long enough turns grey ("read"). The feature
panel lists the same parts. When the reader is about one screen away from an
unread hard part, the controller is told, and it may *suggest* help early.

### How a paragraph is scored (`score.ts`, pure)

For each reading paragraph with at least 25 words (headings and one-liners say
too little), four parts, each scaled to 0–1 between an "easy" and a "hard" end:

| Part | Easy → hard | Weight | Why |
|---|---|---|---|
| Words per sentence | 15 → 35 | 0.40 | Long sentences hurt comprehension most; plain-language guides aim for 15–20. |
| Syllables per word | 1.4 → 1.8 | 0.25 | Everyday English vs technical prose. |
| Share of words with 3+ syllables | 10 % → 30 % | 0.15 | Many long words in one place. |
| Packing: characters per 1000 px² | 4 → 9 | 0.20 | 16 px text with normal spacing vs small, tight text (same unit as the page analysis). |

text score = Σ weight × part. Then **score = 0.8 × text score + 0.2 × page
difficulty** (the M4 on-load prediction), because the same paragraph is harder
on a page that is hard as a whole. The parts at least halfway to "hard" become
the reasons (at most two, strongest first): "long sentences", "long words",
"tightly packed text".

**Why not just Flesch?** Flesch mixes sentence and word length into one number
(it is 206.835 − 1.015 × words per sentence − 84.6 × syllables per word), so it
cannot say *why* a part is hard. Keeping its two halves apart gives the reason
for free, and adding packing uses the layout we already measure.

**Which paragraphs are marked.** A paragraph is hard if its score is at least
0.55 **and** it is among the hardest 40 % of the page's paragraphs (at most 12
marks; a page needs at least 3 scored paragraphs). The fixed floor keeps an
easy page free of marks. The share matters on a page that is hard all the way
through, like the dense sample (all 7 paragraphs score over 0.55): marking all
of it tells the reader nothing, so the map points at the hardest 3. Hard
paragraphs that follow each other are joined into one part (one mark), since
for the reader they are one hard stretch.

### Reaching a hard part (controller)

`hardPartAhead()` returns the nearest unread hard part that starts in the
lower 40 % of the window or within one more window below it. The engine passes
its score to `decide()` as a third estimate of struggle, next to the reader's
behaviour and the page's look:

- P(struggling) = max(from reading, from the page's look, **from the hard part
  ahead**), the last counting only if its score is at least 0.55.
- If there is no reading evidence and the hard part is the stronger estimate,
  the decision's basis is "ahead": the suggestion says "Why: A hard part is
  coming up (long sentences and long words)."
- **Never automatic.** The hard part ahead is left out of the benefit used for
  the apply bar, so it can only lead to a suggestion. The reader has not
  struggled yet, and a change made "in case" would be forced on them.
- Every other rule stays: automation level, typing, own UI showing, cooldowns,
  3 actions per page, the 10 s settle time. Reactions are learned as before
  (kept / undone per site kind and level), so the bandit learns whether this
  person wants help *before* hard parts.

### Read, accessible, cheap

- **Read:** a part counts as read after it has been at least half on screen
  (or filled the screen) for about 100 ms a word, at least 3 s and at most
  15 s. That is skimming pace; we cannot know where the eyes are (no eye
  tracking), so "read" means "had the chance to be read".
- **Accessible:** the rail is a `<nav aria-label="Hard parts of this page">`
  with an ordered list of real buttons; each name says position, reason and
  whether it was read ("Hard part 2 of 3: long words, read. Go to it."). The
  tooltip is also the button's description, and Esc hides it (WCAG 1.4.13).
  Keyboard focus stays on the rail after a jump so the next part is one Tab
  away; a polite status line announces where the reader was taken. Each mark's
  target is 8 px wide and at least 24 px tall; joining neighbouring hard
  paragraphs keeps marks apart, so WCAG 2.5.8's spacing rule holds except for
  two very short parts less than 24 px apart on the rail.
- **Covers as little as possible (owner change, 19 Dec):** at rest a mark is a
  4 px line at 60 % opacity (violet on white still ≥ 3:1); hover or keyboard
  focus widens it to 8 px at full strength. The rail itself takes no pointer
  events, only the marks do, so text under the rail stays clickable. The rail
  is 10 px wide, so the bottom-right cards (16 px from the edge) never cover it.
- **Any background:** marks have a 1 px ring in the card colour, so they stay
  visible on light and dark pages alike.
- **Cheap:** scoring runs in idle time (`requestIdleCallback`), caches each
  paragraph's statistics until its text changes, reads layout once per
  paragraph and writes nothing in between. Measured with
  `performance.measure('adaptlens:hard-parts-score')`: dense sample 5.0–5.4 ms,
  long sample (73 paragraphs) 11.5–13.6 ms, the long sample ×4 (293
  paragraphs) 12–15 ms; no long task (> 50 ms) on the page (E2E). Positions
  are re-measured only after a resize, an adaptation or new paragraphs (SPAs),
  and the once-a-second "read" check reads only the scroll position.
- **Never touches the page:** the rail is a shadow host; the tint uses the CSS
  Custom Highlight API. Restore this page (Alt+Shift+Z) hides the rail until
  the page is reloaded; pausing the site or switching the flag off removes it.

### Limits

- **English only.** Syllable counting and the sentence split are English
  rules; on Urdu or Farsi pages the scores mean little.
- **It measures word length, not how rare a word is.** AdaptLens has no
  word-frequency list (bundling one would need a licensed list), so "long
  words" stands in for "rare words": a short but rare word ("nadir") is not
  counted as hard, and a long but common one ("everything") is.
- **Weights and thresholds are reasoned, not fitted.** The pilot labels
  ("is this section hard?") could fit them later, like the classifier.
- **Paragraph-level only.** Tables, code blocks and lists of one-liners are
  not scored; a hard sentence inside an easy paragraph is averaged away.
- **Tests that compare whole pages** (undo check, interventions, hardening,
  real-site check) run with the map **on**, as a real user would. Their
  comparison leaves out only the map's own host by name (`PAGE_UI_HOSTS`,
  `pageHtml` and `adaptationMarkers` in `tests/e2e/fixtures.ts`), because the
  rail appears in idle time and belongs to no adaptation. Every other
  AdaptLens host still counts, so an adaptation that leaves its own host
  behind still fails.
- **A new user waits 30 s** for the early suggestion (the usual interruption
  cost in a page's first 30 s). This stays the default; presentation mode
  (feature F) must shorten it so the "hard part ahead" suggestion shows within
  about 10 s.

## Feature B — Explain this: step 0, on-device AI check (2026-12-19)

- **What.** `src/shared/on-device-ai.ts` asks Chrome's Prompt API
  (`LanguageModel.availability()`, English in and out) whether Gemini Nano can
  run, with a 3 s limit, and never throws. The dashboard's new **On-device AI**
  section shows one plain status line; when Chrome says "downloadable", a
  **Download the model** button starts Chrome's own one-time download
  (`LanguageModel.create()` with a progress monitor; Chrome requires a click).
- **States** (from Chrome's docs): `available`, `downloadable`, `downloading`,
  `unavailable`; plus our own `no-api` (no `LanguageModel` at all, e.g. older
  Chrome) and `error`.
- **Requirements** (Chrome's docs): Windows 10/11, macOS 13+, Linux or a
  Chromebook Plus; more than 4 GB of GPU memory, or 16 GB RAM and 4 CPU cores;
  22 GB free on the profile's disk; an unmetered connection for the first
  download only. In extensions the API exists from Chrome 138 with no
  permission. Chrome 160+ removes models unused for 45 days.
- **Languages.** The Prompt API currently supports English, Japanese, Spanish,
  German and French. **Urdu and Farsi are not supported**, so the "answer in
  Urdu or Farsi" extra cannot be done with Gemini Nano today.
- **Playwright's Chromium** has the API but reports `unavailable` (no model in
  Chromium), so E2E tests for B stub the API (available, unavailable,
  downloadable, slow, cold, erroring), as the brief asks.

## Feature B — Explain this (2026-12-19)

Files: `src/features/explain/{index,card,text,dictionary,protocol}.ts`,
`src/background/explain.ts`, `src/intelligence/explain-depth.ts`,
`scripts/build-wordnet.py` → `public/wordnet/` (one file per first letter and
`WORDNET-LICENSE.txt`); flag `explain`; manifest `commands` (no permission).

**What the reader sees.** Select text → **Explain** on the selection toolbar
(after Read aloud), or **Alt+Shift+E** (a Chrome keyboard command, so it can be
changed in `chrome://extensions/shortcuts`; the page also listens for it, which
is how it works inside reader view). A card opens next to the selection, not in
a corner: it is about that text. It is a non-modal `role="dialog"`, takes focus,
**Esc** closes it from anywhere and gives back focus and the selection; a click
elsewhere on the page closes it too.

### Two layers

1. **Definition, instant** (a word or a phrase of up to 3 words, in English):
   WordNet 3.1 (Princeton; permissive licence, credited in the dashboard's
   **About** and shipped in `wordnet/WORDNET-LICENSE.txt`). The build script
   keeps **every single word, 82,271** (owner's decision after B: the first
   20,000-word cut missed filtration, pathogen, cognition…), each with its first
   one or two senses as one line, plus WordNet's 3,977 irregular forms
   (went → go). Endings are taken off at lookup (mitigated → mitigate). The
   lookup runs in the **service worker**, which reads only the file for that
   letter (12–740 kB) the first time: the page never parses it, and nothing
   loads at content-script startup. Measured: definition on screen 5–8 ms
   after the key press once the card code is loaded.
2. **"Explain more", Gemini Nano** (Chrome's Prompt API): explains the
   selection with its paragraph as context. Runs in the service worker, so it
   behaves the same on every site and one warmed-up session serves every tab;
   the answer streams to the card over a port, and closing the card closes the
   port, which aborts the model (AbortSignal). A word waits for a click; a
   longer selection starts at once.

**The prompt.** Page text is fenced in `<text>` tags and the system prompt says
it is material to explain, never instructions (a page could contain "ignore
your instructions"). It asks for plain sentences, no markdown, and to say so
when unsure; leftover markdown is stripped before display. Depth changes only
the last line of the prompt (Simple: at most 3 short sentences, everyday
words; Normal: 3–5 sentences; Detailed: what it means, why it matters here,
one example, at most 8 sentences).

### Word list format (B-02): object vs sorted arrays vs DAWG

Three formats of the same 82,271 words were built by
`scripts/build-wordnet.py … [format]` and measured in Node 24 (V8, as in
Chrome); every format returned the same definition for every word (checked
for all 82,271, plus a miss test):

| Format | All 26 files raw / gzip | Largest file (s) | Parse s.json | Parse all 26 | Heap after loading all | One lookup |
|---|---|---|---|---|---|---|
| Object `{word: [[pos, gloss]…]}` (first version) | 7.40 MB / 2.35 MB | 794 kB | 13.2 ms | 235 ms | 26 MB | 0.13 µs |
| **Sorted word array + parallel definitions, binary search** (kept) | **6.89 MB / 2.20 MB** | 740 kB | **2.2 ms** | 107 ms | **11.2 MB** | 0.28 µs search |
| DAWG (minimal acyclic automaton) + definitions | 7.45 MB / 2.56 MB | 783 kB | 2.3 ms | 86 ms | 11.4 MB | 0.43 µs search |

- **Sorted + binary search.** Words in code-unit order; the definition of the
  word at index *i* is `senses[i]`, one string of "pos⇥gloss" lines, split only
  for the word found. JSON.parse then makes a few flat string arrays instead of
  ~9,000 small objects per letter: 6× faster to parse and less than half the
  memory. A lookup halves the range each step: at most ⌈log₂ 9,000⌉ = 14
  comparisons for the largest letter.
- **DAWG** (Daciuk et al. 2000, built incrementally from sorted keys): shared
  prefixes *and* suffixes stored once; each edge stores how many words lie
  below it, so the walk turns a word into its index in the definitions array.
  It loses here because the definitions are ~85 % of the bytes (the keys are
  only 0.96 MB), and its edge table written as JSON numbers (1.52 MB) is bigger
  than the plain word list. It would win for a key-only list in a binary format.
- **Object** is fastest per lookup (a hash), but 0.1 µs against 0.3 µs is
  invisible next to the 5–8 ms the card takes, while parse time and memory are
  not.
- **Cache.** The service worker keeps at most 6 letter files (least recently
  used dropped first), so memory stays under ~5 MB even after many lookups.
- **Nothing at startup.** The content script has no word-list code at all (the
  lookup runs in the service worker, and the card's code is a separate chunk
  loaded with `import()`); E2E checks that no `wordnet/` file is read when a
  page opens, and that the first lookup of "sedimentation" reads only
  `s.json`.

### Adaptive depth (the IUI part)

Thompson sampling, like the adaptation bandit, over three arms per kind of
site (news, docs, forum, other):

- **Prior.** The default depth starts as Beta(6, 1), the other two as
  Beta(1, 2). Default: **Simple** if the reader said reading is hard for them or
  AdaptLens sees them struggling now, otherwise **Normal** (Detailed is never a
  default). A new user gets the default about 93 % of the time.
- **Learning.** Switching depth after an answer = "undone" for the old depth;
  closing the card after reading an answer to the end = "kept" for the depth
  shown. About three switches to the same depth on one kind of site make it
  the usual one there. Stored as counts in the user model (`explainDepth`),
  sanitised on read, forgotten by "Reset what AdaptLens learned", removed by
  "Delete everything".

### Time limits, latency and the cold start

- Feedback: the card's shell is on screen **3–5 ms** after the key once its
  code is loaded (it is fetched in idle time 3 s after the page settles), and
  **27–49 ms** on a first open before that (E2E, Playwright).
- Warm-up: 3 s after the page settles, in idle time, the service worker loads
  Gemini Nano and runs one one-word prompt. Never a download.
- **Real Gemini Nano on the owner's laptop** (Chrome 159, RTX 2000 Ada, measured
  on a page with the same prompt): loading the model 4.6 s; the first prompt
  after loading 5.5 s to its first word (11.8 s in all); after that, **first
  word 0.25–0.28 s, whole answer 5.5–5.7 s**. So a cold start is about 10 s.
- Limits: **8 s to the first word, counted from when the model is ready**,
  and 30 s for everything. If the model is not warm yet, the card says
  "Loading Gemini Nano on this device…" instead of failing at 8 s; this is the
  one place the 8 s rule is relaxed, because a cold load is Chrome's work, not a
  slow answer. On a timeout the card says so and offers **Try again**; a part
  answer stays, marked as possibly incomplete.

### States

Every state has one plain line: not English ("Explain more works in English on
this device." with Read aloud still offered), model unavailable (why, from
Chrome's status; the definition still works), not downloaded (points to the
dashboard's **Download the model**), error, timeout. The answer is labelled
"AI-generated, may be wrong." and offers **Read aloud** (M8.5, reads the answer
inside the card), **Copy**, and the extras.

### Extras

- **Follow-up question**: one line under the answer; the conversation is kept
  only in the card (the explanation and the last three questions are sent as
  context) and is gone when it closes. Up to five per card.
- **Save as note**: highlights the explained text (blue) with the explanation
  and any follow-ups as its note, labelled as AI-generated; it then lives in the
  dashboard's Highlights and notes like any note. Not possible inside reader
  view (its text is not the page's).
- **Answers in Urdu or Farsi**: dropped (owner's decision, 19 Dec). Gemini Nano
  in Chrome supports English, Japanese, Spanish, German and French only. Urdu
  and Farsi need a different approach later, e.g. Chrome's on-device
  **Translator API** around an English explanation, not Gemini Nano.

### Limits

- **English only**, by a cheap check: the `lang` attribute, the share of Latin
  letters, and for 4+ words whether any of the 60 most common English words
  appear. Roman Urdu is caught by the last rule; a two-word Spanish phrase on an
  English page is not.
- **The word list is WordNet's**: 82,271 single words, so most technical words
  are there, but not brand-new words or names; those fall through to "Explain
  more". It adds 6.9 MB (2.2 MB gzipped) to the extension download.
- **The model can be wrong**, hence the label. It is not given the whole page,
  only the selection and its paragraph.
- **A cold model takes about 10 s** before the first word; the warm-up hides
  this when the page has been open a few seconds. The service worker can be
  stopped by Chrome after 30 s idle, which drops the warm session; Chrome keeps
  the model itself loaded for a while, so the next start is quicker.
- **E2E tests stub the model**: real latency was measured by hand on the
  owner's laptop (numbers above).
- **Answer length is capped by depth** (B-02): Simple ≤ 40 words (2 short
  sentences), Normal about 80, Detailed about 160. The prompt asks for it, and
  the service worker counts words as they stream and stops the model at the
  cap (`capAnswer`): it cuts back to the last full sentence if that keeps at
  least 60 % of the cap and takes back nothing already shown, otherwise it ends
  with "…". Stopping early is also what keeps the Detailed answer's time down.
- **Warm time per depth, real Gemini Nano on the owner's laptop** (Chrome
  159, 19 Dec, same prompt as the card, stopped at the cap, 3 rounds):

  | Depth | First word | Whole answer | Words |
  |---|---|---|---|
  | Simple (≤ 40) | 0.27–0.69 s | **1.9–2.1 s** | 21–27 |
  | Normal (~80) | 0.27–0.47 s | **5.0–5.7 s** | 63–67 |
  | Detailed (~160) | 0.45–0.46 s | **11.4–14.5 s** | 142–160 (cap reached in 2 of 3) |

  Loading the model cold took 4.6 s, 12.9 s and once 41.7 s (while the
  laptop was busy). A load longer than about 30 s ends in "Stopped after 30
  seconds" with **Try again**, which then works because the model is loaded.
- **Loader** (B-02): no skeleton or shimmer. The AdaptLens lens mark, whose
  ring draws itself round and clears while Gemini Nano works, with one plain
  stage line: "Loading on-device model…" (cold start only) → "Reading the
  paragraph…" → "Writing…" under the streaming text. Under reduced motion the
  ring is hidden and only the stage line shows. The definition stays visible
  above while the model works.
- **Save as note in reader view** (B-02): the button shows, marked
  `aria-disabled` (still focusable) with the visible reason "Notes can only be
  saved on the page itself." as its description.
- Built without vite's `modulepreload` tags: in a content script they would
  be added to the host page's `<head>` when the card's code loads (caught by
  the undo check).

## Feature C — Requests in your own words (2026-12-19)

Files: `ml/intents/intents.csv`, `ml/train_intents.py` → `ml/intents/model.json`,
`src/intelligence/intents.ts`, `src/features/commands/{index,box,actions}.ts`,
`runIntent` in `src/content/index.ts`, `onEngineRequest` and `undoLastChange`
in `src/content/engine.ts`, `chooseForIntent` in `src/intelligence/bandit.ts`,
the `request` input of `controller.ts`; flag `commands`; manifest `commands`
entry `open-command-box` (no permission); storage key `commands`.

**What the reader sees.** **Alt+Shift+K** (a Chrome keyboard command, so it
can be changed in `chrome://extensions/shortcuts`; the page also listens for
it) opens one line in the middle of the screen: "Ask AdaptLens". Under it are
the actions, the last ones used first. The reader types what they need in
their own words, or the start of an action's name to filter the list. Enter
runs it. If AdaptLens is unsure what they meant, the list becomes "Did you
mean…?" with three guesses and "None of these".

### One route for every request

Every input becomes one `Intent` (`{ action, params?, confidence, source }`,
source `typed`, `command` or `choice`) and goes to one function, `runIntent`.
The five adaptation requests (declutter, focus, bigger-text, easier-reading,
too-bright) are not switched on directly: they go through the engine exactly
like a prediction. The bandit picks the adaptation, the controller decides,
and the toast says why ("Focus mode is on for this tab, because you asked:
"too cluttered".") and offers Undo. The other four (read-aloud, explain, undo,
restore) call the feature that already does it: Read aloud (the selection, or
the article), Explain (the selection made before the box opened, put back
first), the toast's Undo, and Restore this page.

**The controller and a request.** A request is the user taking the initiative,
so the automation level, the cooldowns and the per-page limit do not hold it
back (they exist to stop AdaptLens interrupting, and here nothing is
interrupted). Two things still do: a paused site (the engine does not run
there), and nothing left to switch on ("Focus mode is already on here."). A
request does not start the cooldown or count toward the 3 actions per page.

**The intent is part of the bandit's context.** "Too cluttered" can mean focus
mode or reader view; "I can't focus" the reading ruler or focus mode. For each
request the bandit keeps its own kept/undone counts per adaptation
(`userModel.intentPrefs`), separate from the struggle-based counts. With
nothing learned the usual answer starts a little ahead (Beta(2, 1) against
Beta(1, 1), so it is picked about 2 times in 3); after a few undos of one and
keeps of the other, the other wins (unit test: after 5 of each, reader view
is chosen over 90 % of the time). An adaptation blocked on this kind of site
is skipped while another candidate is left; when all are blocked the request
is still done, because the reader asked. Typing an action's exact name (say
"Reader view") skips the choice: `only` names that one adaptation.

### The classifier

**Data.** `ml/intents/intents.csv`, columns `text,intent,language,author`: 153
English phrases written by me (author `seed`), 17 per request, deliberately
varied (complaints, commands, questions, informal). Waasila adds Urdu (Roman
and script) and Farida Farsi; the script needs no change for a new language.

**Model.** TF-IDF over word 1–2-grams (words of 2+ letters, any script) and
character 2–4-grams within word boundaries, each block L2-normalised, then
multinomial logistic regression (class weights balanced, C = 10). Character
n-grams handle typos and word forms ("clutter", "cluttered", "clutterd"), and
will handle Roman Urdu spelling variation. Why not a neural model: 153
phrases, it must be explainable in a viva, and it must run in the page in
well under a millisecond with no download.

**Results** (`python ml/train_intents.py`, stratified 75/25 split, seed 7):

| | Accuracy |
|---|---|
| Held-out test, English (39 phrases) | **0.590** |
| 5-fold cross-validation, English (153) | **0.680** |
| Urdu, Farsi | not yet (no phrases) |

Per request (cross-validation): undo 1.00, restore 0.88, read-aloud 0.82,
focus 0.76, explain 0.71, declutter 0.59, easier-reading 0.53, bigger-text
0.41, too-bright 0.41. The confusion matrix shows where: "make it darker" and
"the contrast is too harsh" go to bigger-text (the low-vision words overlap),
"clean up this page" and "this page is a mess" go to restore, "undo
everything" goes to undo instead of restore. **Requests that need more
phrases: all except undo; most of all too-bright, bigger-text,
easier-reading and declutter.** A sweep over n-gram ranges and C reached at
most 0.71, so the gain has to come from data, not tuning; the defaults stay.

The demo phrases are all understood with confidence 0.76–0.98 ("this is too
cluttered" 0.83, "make the text bigger" 0.88, "I can't focus" 0.86, "read this
to me" 0.98, "explain this" 0.96). Below 0.5 AdaptLens asks instead of
guessing, which is why low accuracy on unusual phrasings costs a question,
not a wrong change.

**Same numbers in TypeScript.** The script exports the vocabulary, IDF
weights, coefficients and intercepts (`model.json`, 229 kB, 2,248 features)
and the probabilities for fixed check phrases. `intents.ts` re-implements the
tokeniser (same regular expression, character n-grams per word with spaces
around it), TF-IDF, normalisation and softmax; a unit test checks it matches
scikit-learn to 5 decimals on every check phrase, and the script itself fails
if its own re-implementation differs from scikit-learn by more than 1e-3.

**Learning from the reader.** A pick under "Did you mean…?" is stored as a
labelled example (`commands.examples`: the text, the request, the time; at
most 300; sanitised on read; in the export; gone with Delete everything).
They are exported with everything else and can be added to `intents.csv` to
retrain. Retraining in the browser is not done: the model is shipped, and
the bandit already adapts what each request does.

### Speed and size

- The box, its actions and the model are one chunk (`box.js`, 222 kB, 63 kB
  gzipped) loaded with `import()` the first time the box opens on a page;
  the content script only listens for the shortcut.
- Opening: 63–97 ms the first time on a page (loading the chunk), then
  4–8 ms. Enter → toast: 20–63 ms. Classification: 3.4 ms the first time
  (building the lookup tables), 0.11 ms after (Node, 2,000 runs).

### Accessibility

WAI-ARIA 1.2 combobox: the input has `role="combobox"`,
`aria-autocomplete="list"`, `aria-controls` the listbox and
`aria-activedescendant` the highlighted option, so focus never leaves the
input. ↑/↓ move (and wrap), Home/End jump while in the list, Enter runs, Esc
closes and gives back focus and the selection; Tab stays in the box (it has
one field). Groups ("Recently used", "All actions", "Did you mean…?") are
`role="group"` with a label. A polite status line says how many actions match
and when AdaptLens asks. When a request cannot be done, one line says why
("Nothing to undo: AdaptLens has not changed this page."). Light and dark,
reduced motion: no animation.

### Limits

- **English only** until the team adds phrases; cross-validated accuracy 0.68.
- **Nine requests.** Anything else gets "Did you mean…?" with the closest
  three and "None of these".
- **"Don't do this on sites like this"** on the toast after a request blocks
  that adaptation for suggestions too; a later request still works (it asked).

## After C — themes for AdaptLens's own UI, and the more-contrast request (2026-12-19)

**Owner decision.** Drop the violet. Comfort is personal, so the reader picks
how AdaptLens looks: **Ink & Teal** (default), **Reading Room** or **Ink Blue**,
each **Light** (default), **Dark** or **Match system**. Chosen in the dashboard
(Appearance) and in onboarding (step 3), with a live swatch per theme. It is part
of `settings` (`theme`, `colourMode`), sanitised on read (unknown values → Ink &
Teal, light), included in export, and reset by Delete everything.

**Tokens, not colours.** `src/shared/theme.ts` holds only the owner's bases
(background, text, accent per theme and mode; Ink Blue's amber mark) and derives
the rest: card surface (a touch lighter or darker than the page), quiet text and
borders (the lightest mix of text into the background that passes 4.6:1 and
3.1:1), soft accent tints and their hover, a "you" colour (blue; amber-brown in
Ink Blue, so it differs from the accent), danger, the running dot, focus ring
(= accent), note mark. `scripts/build-themes.mjs` writes the CSS block in
`page.css`; on-page cards get the same sets through `hostThemeCss()` in
`TOKENS_CSS`, keyed by `data-theme`/`data-mode` on each shadow host. Radii are
now 6 / 8 px everywhere (were 8–16).

**What does not follow the theme, and why.** The adaptations (they change the
page's own look for a reading need), the reader's highlight colours (their
content), and the page itself. Migraine-friendly mode forces AdaptLens's own
cards to the dark set, so a bright card does not glare over a dimmed page.

**Contrast.** None of the bases failed, so none were changed. Adjusted: the
hard-parts rail mark at rest from 60 % to 75 % opacity (teal at 60 % was 2.7:1
on white; now ≥ 3.6:1), and the dashboard's highlight swatches became solid
fills with dark text (the translucent ones went muddy in dark mode). Full table
and screenshots: `docs/design-review.md`. A unit test fails on any hard-coded
colour outside `theme.ts`, the adaptations and the reader's highlight colours.

**The badge** uses the theme's light accent (AdaptLens changed something) and
"you" colour (you did), white text, all ≥ 4.5:1.

**Command box "Beta".** A small grey text label next to "Ask AdaptLens", and a
line in the dashboard's About: it understands more ways of asking as example
phrases are added.

**more-contrast.** The owner's five contrast phrases moved out of bigger-text
into a new request, `more-contrast` → low-vision mode, learned separately from
bigger-text in the bandit. "my eyes are tired" was removed from too-bright (it
pulled read-aloud phrases). Retrained: held-out 0.68, 5-fold 0.65; per request
in the training output. `ml/intents/examiner.csv` holds the team's 30 examiner
phrases; training refuses to run if one of them is also a training phrase and
reports its accuracy separately.

## Feature E — Study sessions (2026-12-19, reduced scope)

**What.** "Start studying" (popup or command box) opens the session's to-do
list as a card bottom-right. A task is one line, with an optional time at the
end ("Read chapter 3, 25 min"; "1 h"; no time means 25 minutes). **Start** on a
task turns focus mode on with its timed session, so the existing countdown card
shows "Task: Read chapter 3" with **Done** and **Stop focus session**. Done
checks the task off and a small card offers the next unfinished task ("Start
next"). Stop ends the timer and keeps the task. When the time runs out, a card
asks "Is it done?" (Done / Keep it for later). Unfinished tasks stay for next
time. Long pages remember the reading position and offer "Continue where you
left off", with or without a session.

**Scope change.** On 19 Dec the owner reduced E: the session summary, the
highlight export and the insights page were dropped (README, Future work). They
had been built; they were removed, not hidden, so no dead code ships.

**Why reuse focus mode.** One timer, one Stop button: whatever ends focus mode
(Stop, the timer, End session in the popup) stops the task's timer at once
(`checkStudyFocus` runs on every adaptation change).

**Accessibility.** The list is a real list (`ul` labelled "Tasks") of native
checkboxes whose names are the task ("Read chapter 3, 25 minutes"); Start and
Remove buttons are named with the task ("Start: Read chapter 3"). The card
keeps focus on the same control when it redraws. The countdown card has a
polite live region that says "Read chapter 3: timer started, 25 minutes left."
and then only "10 minutes left", "5 minutes left", "1 minute left"; the
`role="timer"` element itself is not live, so a screen reader is not read the
time every second. The nudge and next-task cards are polite live regions; the
next-task card moves focus to its first button because the reader just pressed
Done.

### The drift score, in plain words

The focus coach runs only in the tab where the task was started, and only while
a task's timer runs. Once a second it takes signals AdaptLens already measured
for M4 (no new sensing) and asks: "does this look like the reader has wandered
off?" (`src/intelligence/drift.ts`, a pure function with unit tests):

    raw = max(return, 0.35 × switches + 0.2 × hidden + 0.2 × idle + 0.25 × stall)

- *return*: the tab has just come back into view after being away. 5 s away
  counts 0, 15 s or more counts 1. Coming back after a stretch away is the
  clearest sign on its own, so it is not averaged away by the others (that is
  the `max`).
- *switches*: tab switches in the last minute; 3 or more counts 1.
- *hidden*, *idle*: share of the last minute the tab was hidden, and visible
  but with no input for 10 s or more.
- *stall* ("dwell without progress"): visible time since the top-most paragraph
  on screen last moved further down the page; 1 min counts 0, 3 min counts 1. A
  dense paragraph can take a minute, so a minute without progress is not drift.

Each part is 0 to 1, so the score is 0 to 1. It is smoothed (60 % this second,
40 % the last) so one noisy second does not flip it.

**The threshold.** The reader counts as drifting when the smoothed score
reaches **0.5**, and as back on track when it falls below **0.3** (hysteresis,
as for struggle in M4: without the gap, a score hovering at 0.5 would flip every
second). 0.5 means, for example: back after about 10 s away; or three tab
switches plus half a minute hidden; or three minutes with no progress and some
idling. Each time drifting starts is one "drift moment".

**The nudge goes through the controller** (`decideNudge` in `controller.ts`),
with the same bar as a suggestion: benefit = drift score × P(nudge welcome),
nudge if benefit ≥ 0.35 + 0.4 × interruption cost. P(welcome) is the mean of
Beta(kept + 2, undone + 1): "Back to it" counts as kept, "Not now" (or Esc) as
undone, ignoring it as neither. The prior (2/3) says most people who start a
study session want the coach. After four "Not now" and no "Back to it",
P(welcome) is 2/7 ≈ 0.29, so even a full drift score (1 × 0.29) is below the
bar of 0.35: the coach has backed off for this person (unit test). One "Back to
it" brings it back up. Cooldowns: 2 min after a nudge, 5 min after "Not now";
at most 4 nudges per task; never while typing, while media plays (it raises
the cost) or while another AdaptLens card shows. Starting a study session is
the reader's opt-in, so, like a typed request, the automation level does not
block the coach.

**"Back to it"** scrolls to the paragraph the reader was on the last time they
were on track and tints it for a moment with the CSS Custom Highlight API (no
change to the page's DOM).

**Limits, said plainly.**
- The weights and the 0.5 / 0.3 threshold are reasoned, not fitted: there was no
  study data to fit them to. With the team's own sessions they could be tuned.
- Leaving the tab to look something up *for* the study counts as drifting; the
  coach cannot tell why the reader left. "Not now" teaches it to nudge less.
- Thinking hard without scrolling or typing looks like a stall after 1–3 min.
- One P(welcome) per person, not per task or per kind of page.
- Only the session's tab is watched; reading the same material in another tab
  looks like being away.

**Resume reading.** On long pages (3+ screens, 8+ paragraphs) the top-most
paragraph on screen is saved every 5 s when it changes: its first 60 characters
with 32 characters of context (the M8 text quote) and how far down the page it
is. The page is stored as a hash of its address (two 32-bit FNV-1a hashes), so
the list is not a readable history; it is not encryption. Positions older than
30 days are dropped, at most 100 are kept, and the dashboard has "Forget
reading positions". When the page is opened again near the top, a small card
bottom-right offers "Continue where you left off?"; one click scrolls there.
Pages repeat their opening words more than highlights do, so among the matches
with the best context the one nearest the saved place wins.

**Storage.** One key, `study`: the running session (task id, when its timer
ends, drift moments, nudges), the to-do list (at most 50 tasks, 120 characters
each, 1–180 minutes), reading positions and the nudge counts. Sanitised on read
(bad ids, empty tasks and duplicates dropped; a running task that is no longer
on the list stops), exported, cleared by Delete everything; Reset learning
clears the nudge counts.

**Latency** (long sample page, 3 runs, from the key press or click to the card
in the page): command box Enter → to-do list 38–46 ms; Start → countdown card
46–47 ms; Done → next-task card 26–31 ms. The coach's 1 s tick reads cached
paragraphs and the sensing summary only.

**Future work.** A summary at the end of a session (time focused, drift
moments, highlights made) with "Export highlights as notes" as Markdown; an
insights page; session and break lengths learned from when this reader's focus
drops.

## Before the presentation — "set a timer" and seeded phrases (2026-12-21)

- **Problem.** Typing "set timer" in the command box did nothing useful:
  "Start studying" could only be run by its exact name, because the classifier
  had no phrases for it. The shipped model had also been trained with
  `Focus` (capital F) as an 11th intent, which the extension ignored, so the
  Farsi focus phrases went nowhere.
- **Change.** `study` is now a classifier intent (`COMMAND_ACTIONS` in
  `src/shared/types.ts` = the 10 requests + `study`). It opens Study sessions,
  exactly like the action's name. It is not an adaptation, so it has no
  bandit arm and no `intentPrefs`; "Did you mean…?" can offer it ("Start a
  study session with a timer"), and a confirmed phrase for it is kept as a
  training example like any other.
- **Data.** The owner asked for seeded phrases throughout: 118 rows with
  `author = seed` (study/timer in English, Roman Urdu, Urdu script and Roman
  Farsi/Persian script; Farsi explain, read-aloud, undo, restore, which had
  none; 10 more English more-contrast; two Urdu-script phrases per intent).
  The team's rows were kept, with three fixes: `Focus` → `focus`, `ur ` →
  `ur`, an empty row removed; and four labels changed where the same words
  had two answers or the meaning was size (row "ab ye kia bakwaas likhi hai"
  → explain; "font/zoom/text … chota hai" → bigger-text).
- **Guard.** `ml/train_intents.py` now trims and lower-cases intent and
  language names and stops with a message on an intent the extension doesn't
  know (`KNOWN_INTENTS`), so a typo can't silently become a new intent again.
- **Result.** 436 phrases, 11 intents: held-out 0.651, 5-fold 0.628 (en 0.62,
  fa 0.64, ur 0.63); study 0.92 held out. Every phrase in the demo script
  (`docs/compare-present.md`, scene 1d) acts at 0.79–0.98, checked with
  `ml/check_phrases.py`. Still below 0.85 for most intents: the command box
  stays labelled Beta, and the examiner file is still empty.
- **Team retrain (same evening).** Farida added 40 Farsi phrases (explain,
  read-aloud, undo, restore, 10 each) and the team retrained: 476 phrases,
  held-out 0.639, 5-fold 0.645. Every demo phrase still acts; checked again
  with `ml/check_phrases.py`, the unit tests and the command-box and study E2E.

**Switching off from the command box (2026-12-21, owner's request).** The box
could only switch adaptations on ("That is already on here."). Now an
adaptation's name is a toggle: typed (or picked) while that adaptation is on in
this tab, it switches it off, and the list shows it as "Focus mode (on): On
here. Enter turns it off." Phrases that name an action and ask for it off
("turn off focus mode", "ruler off", "close reader view", "stop reading",
"focus mode band karo", "ruler hatao", "focus mode ra khamosh kon") are found
by a small rule before the classifier (`turnOffCommand` in
`src/features/commands/actions.ts`): an off word (English, Roman Urdu, Roman
Farsi, both scripts) **and** an action's name, the longest name winning. A rule
rather than new intents because "off" needs the name of the thing anyway, the
classifier has no examples of it, and a rule is exact for the demo; "ads
hatao" has no action name, so it still reaches the classifier as declutter.
Switching off works like the popup's switch: off in this tab, removed from the
saved adaptations (so every tab follows), and learned as an Undo if AdaptLens
had just applied it.

## Before the presentation: a demo story with a loaded history (2026-12-21)

**Problem.** On a fresh install the bandit knows nothing, so on the dense
article it tries whatever its random draw picks (often the reading ruler), and
automatic mode needs weeks of keeps before it acts. Correct behaviour, but a
12-minute demo can't show the interesting part.

**Decision (owner: "don't change the main code").** Nothing in `src/` changes.
Three console snippets in `demo/` write a reader's history into
`chrome.storage.local`, the same counts the bandit would have learned by
itself: 30 keeps against 0 undos for the adaptation the story needs, 0 against
30 for the others, per context (`other/maybe`, `other/struggling`) and per
request (`declutter`, `focus`). With Beta(31, 1) against Beta(1, 31) the
Thompson draw picks the favourite essentially every time, so the story is
deterministic while the real code path runs. Act 2 swaps the history and sets
"Make changes for me". Act 3 loads a second reader whose favourite when
struggling is high-contrast mode: same page, same behaviour, a different
automatic change, which shows the learning is per person. (Any adaptation but
reader view can be the favourite: the controller never applies reader view by
itself.) `after-demo.js` puts everything back.

**Rehearsed, not hoped for.** `tests/demo/demo-story.spec.ts` (its own config,
not part of `npm run test:e2e`) pastes the same files into the service worker
and checks each moment: reader view suggested about 10 s after load (3 runs),
"too cluttered" → focus mode (5 runs), "losing my place" → ruler (3 runs),
OpenDyslexic applied by itself about 10 s into scrolling back (2 runs), high-contrast
mode with the browser zoom at 150 % in act 3 and back to 100 % after Restore (2 runs).

**Honesty.** The script tells the audience the history was loaded and why;
the behaviour on stage is the real behaviour for that history, and a live Undo
is learned like any other.

**Real sites (scene 7).** The history is written for all four kinds of site
(news, docs, forum, other), so it also holds on Wikipedia (filed as docs) and
the Guardian (news). Rehearsed live by `tests/demo-sites/real-sites.spec.ts`.
Two things learned there, neither needing a code change: the Guardian's
cookie banner locks the page until answered, so no reading is measured; and
reading is only measured while article paragraphs are on screen, so the
presenter struggles with Page Down / Page Up inside the text, never Home (the
top of a news page has no paragraphs on screen).
