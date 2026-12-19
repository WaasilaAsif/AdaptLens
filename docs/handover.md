# Handover: AdaptLens after M8 (2026-12-17)

For a new Claude Code session starting **M8.5 Read aloud** and then M9–M13.
Read this first, then `README.md` (source of truth), `docs/milestones.md`,
`docs/decisions.md` and `docs/architecture.md`.

## Demo phase status (2026-12-19, after feature E)
- Done and accepted: A hard-parts map, B Explain this, C requests in your own words (with follow-ups:
  more-contrast intent, examiner test file, themes, Beta label). Done, awaiting review: **E study sessions** (reduced scope: to-do list + task timers, focus coach, resume reading; summary/export/insights are future work).
- Next: D voice requests (Step 0 first: on-device speech recognition check; ask before `offscreen` and the
  microphone), then F design + latency pass with presentation mode.
- Owner rhythm: build one feature, patches in `patches/` (`node patches/mkpatch.mjs`), a build in
  `release/stable-<feature>/`, report, stop and wait for "continue". The owner commits; never run git
  commands other than `status` and `diff`.
- Intent accuracy: the team adds phrases to `ml/intents/intents.csv` and 30 examiner phrases to
  `ml/intents/examiner.csv` (never trained on). When they say the data is in: retrain
  (`ml/train_intents.py`, needs scikit-learn) and report held-out, 5-fold, per intent, per language,
  confusion matrix, and the intents below 0.85. Do not write training phrases; only suggest phrasings.
- Study sessions in brief: `src/features/study/`, `src/intelligence/drift.ts`, `decideNudge` in
  `controller.ts`, storage key `study`, flag `study`, message `OPEN_STUDY`.

## Project
AdaptLens: a Chrome Manifest V3 extension for adaptive cognitive accessibility. It senses reading
difficulty, predicts struggle, and adapts the page with an explainable, mixed-initiative loop.
- **Course:** CS-337 HCI, NUST SEECS.
- **Team:** Waasila Asif and Farida Mohammadi.
- **Repo:** `D:\AdaptLens` (Windows).
- **Status:** the baseline (M1–M7) is accepted. The owner said "move ahead with the next milestone".

## Hard rules (from the owner, keep them all)
1. **Git:** never commit, push, tag, branch, merge, rebase, stash, reset or amend. Don't write commit
   messages. Only `git status` and `git diff`. The team commits.
2. **Stop after every milestone** and wait for "continue". The report must include: files changed (one line
   each), manual Chrome test steps, a test-results summary, and anything unsure or assumed.
3. **No network calls from the extension.** No analytics, remote models or CDN scripts. The only exception is
   M13 encrypted sync.
4. **Permissions:** only `storage`, `activeTab`, `scripting`, plus content scripts on `<all_urls>`.
   - Ask before adding any other permission (M12 needs `tabs`, M13 a host permission).
   - Explain every new permission in onboarding (`src/onboarding/Onboarding.tsx`, the permissions list).
5. **`docs/decisions.md`** explains each technique: what, why, the maths in plain words, and limits (for the
   viva). Add a section per milestone.
6. **Code style:** TypeScript strict, small functions, comment the *why*.
7. **Don't break the host page:**
   - Injected UI goes in a shadow root (`ensureShadowRoot` in `src/content/interventions/dom.ts`).
   - Never remove or rewrite page text.
   - Correct ARIA; everything keyboard-operable.
8. **Dependencies:** ask before installing anything not on this list.
   - Allowed: vite, @crxjs/vite-plugin, typescript, react, react-dom, @mozilla/readability, vitest,
     @playwright/test, Python numpy and scikit-learn, jsdom, @types/node,
     @fontsource/atkinson-hyperlegible-next, @fontsource/opendyslexic.
   - **Ask first:** axe-core (M9) and @huggingface/transformers (M10/M11).
9. **Workflow:**
   - Give a short plan before each milestone. The owner recently prefers you just proceed unless real input
     is needed.
   - Log each milestone in `docs/milestones.md`; keep `docs/testing.md` updated.

## Owner choices in force
- Adaptations stay on across tabs (reader view is per tab). Sticky headers are unstuck by default.
- AdaptLens's own automatic changes apply to the current tab only; learned preferences are global.
- Pause leaves the site completely alone: no adaptations, no sensing, no annotations.
- "Delete everything" removes consent. The activity log keeps hostnames only.
- **Placement:** all AdaptLens cards go bottom-right; the feature panel goes top-right. The left side belongs
  to page content.
- **Design** (see the top of `src/shared/page.css`; on-page tokens in `src/content/ui/ui-kit.ts` `TOKENS_CSS`):
  - One typeface: Atkinson Hyperlegible Next.
  - **Themes (after C):** the reader picks AdaptLens's own look: Ink & Teal (default), Reading Room or Ink
    Blue, each Light (default), Dark or Match system (dashboard Appearance, onboarding step 3). The violet is
    gone. Only bases live in `src/shared/theme.ts`; everything else is derived; `node scripts/build-themes.mjs`
    regenerates the block in `page.css` (a unit test fails if stale). On-page cards: `hostThemeCss()` in
    `TOKENS_CSS`, `data-theme`/`data-mode` on each shadow host (set in `dom.ts`); migraine mode forces dark.
    **No hard-coded colours** outside theme.ts, the adaptations and the reader's highlight colours (unit-tested).
  - A ring in the accent colour is the brand mark. Radius 6 / 8 px. Contrast ≥ 4.5:1 text, ≥ 3:1 borders,
    checked for every theme × mode in `tests/unit/theme.test.ts`; table in `docs/design-review.md`.
  - Chrome forces 75 % Segoe UI on extension pages, so the font is set on `body`.
- **Testing doc style:** sequential steps with W/F checkboxes. Write for non-experts: the "Words used" table
  explains the Tab key, Esc, and that "announced" means Narrator speaks it.

## Stack and commands
- **Stack:** Vite + @crxjs, React 19, Vitest (jsdom via a `// @vitest-environment jsdom` header), Playwright
  (persistent context, `--load-extension`, channel `chromium`).
- **Commands:**
  - `npm run typecheck`
  - `npm test`: 202 unit tests.
  - `npm run build`, then `npm run test:e2e`: 43 E2E tests; the build must come first.
  - `npm run check:undo`
  - `npm run check:sites`: real sites, needs internet; writes `docs/breakage-report.md`.
  - `npm run samples`: serves `sample-pages/` on 127.0.0.1:5500.
- **Running E2E from Claude Code (Windows):** use Bash with `dangerouslyDisableSandbox: true`, redirect stdin
  `< /dev/null`, and log to `"$TEMP/x.log"`.
- **E2E helpers:** `tests/e2e/fixtures.ts`: `launchExtension`, `giveConsent`, `engineOff`, `openSample`,
  `openPopupFor`, `patchSettings`, `expectNoExtensionErrors`, `extensionPage`.
- **Every E2E test fails** on any extension error.
- **Screenshots for design review:** write a temporary `tests/e2e/zz-shots.spec.ts` that saves PNGs to the
  scratchpad, view them, then delete the spec.

## Architecture in brief (details: `docs/architecture.md`)
- **Content script** `src/content/index.ts`:
  - Gate: consent and not paused, else inert.
  - Loop: sensing (`sensing/`) → `prediction.ts` → `engine.ts` (bandit + controller) → `interventions/registry.ts`.
  - Also handles: UI cards (`ui/`), annotations (`src/features/annotations`), orphan shutdown and fail-safe
    (`guard.ts`).
- **Interventions:** `reading-profile`, `focus-mode`, `reading-ruler`, `low-vision`, `migraine`, `reader-view`.
  - The list is `INTERVENTION_IDS` in `src/shared/types.ts`.
  - **Adding an intervention means touching:** types, `defaults.ts` (options, labels), the registry,
    `explain.ts` names, the `rules.ts` trait boosts, Popup `OptionControls` + `ADAPTATION_SUMMARIES`, the
    dashboard `describeOptions`, the undo-check `VARIANTS`, the sites-check `VARIANTS`, the seeded arms in
    `tests/e2e/engine.spec.ts`, and the testing.md phase 9 snippet `ids`.
- **Service worker** `src/background/`: badge, per-tab browser zoom for low vision (`zoom.ts`), opening
  onboarding.
- **Messages:** `src/shared/messages.ts`; tab messages include `START_FLAGGING`.
- **Storage:** `src/shared/storage.ts`, everything sanitised on read.
  - Keys: `settings` (includes `selectionToolbar`, `theme`, `colourMode`), `adaptations`, `userModel`, `activity`,
    `labels`, `annotations`, `readAloud`, `featureFlags`, `commands`, `study`.
- **Pages:** `src/popup`, `src/dashboard` (section menu `DASHBOARD_SECTIONS`), `src/onboarding`.
- **Intelligence** (`src/intelligence/`): logistic-regression classifier, user model with EMA + hysteresis,
  Thompson-sampling bandit Beta(kept, undone) per (site category × bucket), and a mixed-initiative
  controller. Explained in `decisions.md` (viva quick-reference table at the top).

## M8 (just finished), relevant to M8.5 and M9
- `src/features/annotations/`:
  - `anchor.ts`: text-quote anchoring with 32 characters of context.
  - `highlights.ts`: CSS Custom Highlight API, so the page DOM is not changed.
  - `toolbar.ts`: the selection toolbar (Highlight / Add note; mousedown is prevented so the selection
    stays) and the note card.
  - `flagger.ts`: element picker plus the issue form. Issues are `FLAG_ISSUES`; text is in
    `defaults.ts` `FLAG_ISSUE_TEXT`.
  - `index.ts`: lifecycle (`startAnnotations` / `stopAnnotations`).
- **Flags are stored as** `{ page, site, title, selector, element, issue, comment }`. That is M9's input.

## Next: M8.5 Read aloud (plan agreed, in `src/features/read-aloud/README.md`)
- **The button:** a "Read aloud" button on the existing selection toolbar (`toolbar.ts` `showToolbar`). Add a
  third button and a handler in `features/annotations/index.ts`, or a new module that shares the toolbar.
- **Speech:**
  - Use `speechSynthesis` with **on-device voices only** (`voice.localService === true`). Online Google
    voices send the text to a server, which breaks rule 3.
  - No new permission. If no local voice exists, say so in plain words.
- **Controls:** play/pause, stop, speed, voice. Remember the choices in storage (e.g. a new
  `settings.readAloud` or an options entry) and sanitise them.
- **While reading:** highlight the current sentence via the CSS Custom Highlight API (`boundary` events or
  sentence splitting). Never change the page text.
- **Where it works:** inside reader view too (`interventions/reader-view.ts`, which renders in a shadow root;
  the highlight API needs Ranges in that tree, so check that it works or use a fallback).
- **UI and keyboard:** the controls card sits bottom-right; Esc stops reading. Add a keyboard shortcut and
  check it doesn't clash with Alt+Shift+A or Alt+Shift+H.
- **Docs:** add an M8.5 section to `decisions.md`, a manual phase in testing.md, an entry in milestones.md,
  unit tests (sentence splitting, voice filtering), and E2E tests (speechSynthesis can be stubbed via
  `page.addInitScript` if Chromium has no voices).
- **Then stop and report** (rule 2).

## Remaining after M8.5
| Milestone | Notes |
|---|---|
| M9 Audit dashboard | **Ask before installing axe-core.** Per-site WCAG audit, a score, user flags (M8) and axe results grouped per site, exportable report. Bundle axe locally and run it in the content script on request. |
| M10 On-device AI | **Ask before installing @huggingface/transformers.** Text simplification beside the original; alt text for unlabelled images, marked auto-generated. Models bundled or cached locally: no remote model calls unless the owner agrees. |
| M11 Captions (stretch) | Live captions for uncaptioned video; probably the same AI library. |
| M12 Tab management (stretch) | **Needs the `tabs` permission: ask first** and explain it in onboarding. Group tabs by topic; *suggest saving idle tabs as a session. |
| M13 Sync + sharing (stretch) | **Host permission plus a small server: ask first.** End-to-end encrypted (WebCrypto) profile sync; opt-in anonymised* per-site settings. The only allowed network use. |

The user study (no extension vs static settings vs AdaptLens) runs after M10.

## Known issues or open items
- **Manual testing:** the owner has not yet tested the post-M7 fixes or M8 by hand (testing.md phases 3,
  3.29a–g and 14b).
- **Wikipedia ✗:** `check:sites` can show it under low-vision; this is Wikipedia's own response to the zoom
  (see the note in decisions.md).
- **Not supported:** iframes are not adapted or annotated; migraine mode cannot stop GIFs.
- **Not covered end to end:** in Playwright, an extension does not come back after `chrome.runtime.reload()`,
  so zoom release after a reload is unit-tested only.
