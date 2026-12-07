# Decisions

Why each technique was chosen. Sections for `user-model.ts`, `classifier.ts`,
`bandit.ts` and `controller.ts` are added in M4–M5: what it does, why this
technique, the maths in plain words, and its limits.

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
- **CSS `zoom` for magnification**, not `transform: scale`, because zoom
  reflows the layout so text still wraps inside the window.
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
