# Demo readiness (presentation Tuesday 22 Dec 2026)

Every user-visible feature, how it is started, and how it did when tested for
the demo. **Feature freeze:** only fixes, guardrails, design and speed until
the presentation. The stub folders (`src/features/ai`, `audit`, `captions`,
`sync`, `tabs`) are README files only; nothing in the UI points to them
(checked: no popup, dashboard, onboarding or on-page text mentions them).

Status: ✅ solid (worked every time, no errors) · ⚠️ flaky (sometimes fails or
depends on timing) · ❌ broken. The **Flag** column is the switch in the
hidden Developer section (dashboard address ending in `#developer`,
`src/shared/flags.ts`); its "demo profile" turns on only flags whose features
are ✅.

## How this was tested (19 Dec 2026, Phase 1)

- Release build (`npm run build`) in Playwright's Chromium with the extension
  loaded, on the local sample pages (`npm run samples`): `dense-article.html`,
  `cluttered.html`, `spa.html`, `index.html`, `notes.txt`.
- The suite from before Phase 1 ran 3× in a row (150/150, no flaky test).
  During Phase 1 the full suite (now 55 tests) ran 6 times; two runs had one
  failure each, both real and fixed: a start-up race (the selection toolbar
  missed a selection made right after load) and the Highlight toolbar coming
  back after Alt+Shift+Z (see decisions.md). The last full run is green.
- A one-off inventory pass (temporary spec, deleted afterwards) switched every
  adaptation on and off on all five sample pages, timed it and compared the
  page HTML after Undo; read a paragraph with the computer's real Windows
  voices; ran a 4-second focus session to its end; timed the first suggestion
  on three samples; and opened popup, dashboard and onboarding in light and
  dark mode.
- **Not re-tested by me:** real websites (Phase 1 makes no network use; the
  last real-site report is from 16 Dec, `docs/breakage-report.md`), Narrator
  announcements, the presenting laptop's screen, and Chrome itself (Playwright
  uses Chromium). Those are in `docs/testing.md`, "Demo phase" D4–D5.

## Inventory

| Feature | Entry point | Status | Known failure cases | In the demo | Flag |
|---|---|---|---|---|---|
| Onboarding: consent, reading needs, automation level | automatic (opens on install); dashboard | ✅ | – | Setup only (before the talk) | – |
| Popup: page status, "isn't running here" help, Reload tab | popup | ✅ | Browser pages (chrome://, Web Store) cannot be changed: the popup says so (by design). | Yes | – |
| Reading profile (presets, font, spacing, soft contrast) | popup | ✅ 7–14 ms on all 5 samples, Undo exact | Text inside iframes is not changed. | Scenes 1, 3 | `reading-profile` |
| Focus mode (hide clutter, unstick headers) | popup | ✅ 7–23 ms, Undo exact | Iframes not touched. | Scene 3 | `focus-mode` |
| Focus session timer (card, ends by itself in every tab) | popup (Timed session) | ✅ ended on time, removed from every tab, nothing left | Only 15/25/45 min in the release build (1 min is dev-build only), so it is too slow to show live. | No (mention only) | `focus-mode` |
| Reading ruler | popup | ✅ 17–32 ms, Undo exact | – | Scenes 3, 7 | `reading-ruler` |
| Low-vision mode (high contrast, browser zoom) | popup | ✅ 8–27 ms, Undo exact, zoom given back | Wikipedia rewrites its own HTML when zoomed (16 Dec real-site check ✗; the site's own reaction, not ours). | Scene 3 | `low-vision` |
| Migraine-friendly mode | popup | ✅ 15–19 ms, Undo exact | GIF animations keep playing. | Scene 3 | `migraine` |
| Reader view | popup | ✅ 27–42 ms on articles | Declines pages that are not articles ("No article found on this page."): the sample index, the SPA sample and the text file (by design). Pages over 60 000 elements are declined (new guard). | Scenes 3, 11 | `reader-view` |
| Adaptations follow you to every tab; per-tab reader view | automatic | ✅ (E2E) | – | Mention | – |
| Single-page apps keep adaptations after re-rendering | automatic | ✅ (E2E, `spa.html`) | – | No | – |
| Sensing and struggle prediction | automatic | ✅ (E2E: scroll-back picked up, 14 features) | – | Via the feature panel | – |
| Feature panel (live features, prediction, decision) | popup → Research tools | ✅ shown and updated every 5 s | Small text: hard to read from the back of a room (Phase 4 makes it presentation-sized). | Scenes 1, 7 | `feature-panel` |
| Suggestions (card: Turn on / Not now / Don't suggest) | automatic ("Suggest changes") | ✅ dense article: first card after 10 s, every run | No suggestion on the cluttered or SPA samples within 45 s unless the reader shows struggle (scrolling back etc.); by design, page difficulty alone only triggers on the dense article. | Scene 1 (dense article only) | `suggestions` |
| Automatic changes with explanation toast | automatic ("Make changes for me") | ✅ applied after ~10 s in 4 of 4 timed runs (seeded history, scripted scroll-backs) | Needs a learned history first (a new user only ever gets suggestions, by design) and clear struggle signals; a live presenter's scrolling is less regular than the script. Phase 4's presentation mode seeds the history and lowers thresholds. | Scene 7 (rehearse) | `suggestions` |
| Explanation toast: Undo, "Don't do this again", learning from it | automatic | ✅ (E2E: counted as undone/blocked, activity log) | – | Scene 2 | `suggestions` |
| Popup: "Last change by AdaptLens" with Undo | popup | ✅ (E2E) | – | Scene 2 | – |
| Automation level (3 levels) | popup, dashboard, onboarding | ✅ (E2E) | – | Scene 7 | – |
| Pause on this site and the badge (count, accent colour, grey II) | popup | ✅ (E2E) | – | Scene 9 | – |
| Highlights (selection toolbar, Alt+Shift+H) | toolbar / shortcut | ✅ (E2E + inventory) | Not inside iframes. | Scene 12 | `highlights` |
| Notes on highlights (note card, 4 colours, delete) | click a highlight | ✅ (E2E) | – | Scene 12 | `highlights` |
| Flag a problem (picker + form, keyboard too) | popup | ✅ (E2E) | – | Scene 12 | `flag-problem` |
| Read aloud (toolbar button, Alt+Shift+R, controls, speed, pitch, voice, Try voice) | toolbar / shortcut | ✅ real Windows voices (David, Mark, Zira) found; card after 122 ms | Needs at least one Windows voice installed; online "Google" voices are never used (by design). | Scene 11 | `read-aloud` |
| Read aloud inside reader view | reader view button | ✅ (E2E) | – | Scene 11 | `read-aloud` |
| Labelling mode question | popup → Research tools | ✅ asked after 2 s of reading (test interval) | – | No (research tool) | `labelling` |
| Dashboard: needs, level, learned, blocked, remembered, paused sites, activity, highlights, flags, labels, export, reset, delete everything | dashboard | ✅ opens in 81 ms (light) / 105 ms (dark), no errors | – | Scenes 2, 9 | – |
| Hard-parts map (rail, jump, reason on hover, read, panel list) | automatic on pages with hard parts | ✅ new (feature A; 7 E2E tests; scoring 5–15 ms) | English-only scoring; on edge-to-edge text the marks cover a few pixels at the line ends. Restore hides it until reload. | Scene 1b | `hard-parts` |
| Explain this (card, WordNet definition, Gemini Nano, depth, Read aloud, Copy, follow-up, Save as note) | toolbar Explain, Alt+Shift+E | ✅ new (feature B; 12 E2E tests with a stubbed model; real Gemini Nano on the owner's laptop: first word 0.25 s warm, ~10 s cold) | English only; cold start ~10 s (warm it up before the demo). | Scene 1c | `explain` |
| Study sessions: to-do list with a timer per task, focus coach nudge naming the task, "Continue where you left off" | popup, Alt+Shift+K "Start studying" or a request such as "set a timer" | ✅ new (feature E; 3 E2E tests: command box → task timer → drift nudge → back to it → done → next; popup, Not now, Stop keeps the task, export, Delete everything; resume after reload) | The coach only watches the tab the task was started in; leaving the tab to look something up counts as drifting. | Scene 1e | `study` |
| Command box: requests in your own words, or an action's name; "Did you mean…?" | Alt+Shift+K (also `chrome://extensions/shortcuts`) | ✅ new (feature C; 7 E2E tests; opens in 63–97 ms the first time on a page, 4–8 ms after; request → toast 20–63 ms) | English, Urdu and Farsi (476 phrases, about 64 % on unseen phrases, Beta); "set a timer" and other study requests open Study sessions (22 Dec); the classifier is unsure about phrasings far from its 153 examples (it then asks instead of guessing). | Scene 1d | `commands` |
| Early suggestion before a hard part | automatic ("Suggest changes") | ✅ new (E2E with a seeded history; a new user after ~35 s on the long guide) | Suggestion only, never automatic (by design). | Scene 1b (optional) | `hard-parts` + `suggestions` |
| Restore this page (panic button) | popup, Alt+Shift+Z | ✅ new; checked after every E2E test | Clears the page's text selection as well (on purpose). | Yes, as the safety net | – (always on) |
| Calm "Couldn't do that on this page." line | automatic, on any failure | ✅ new; unit-tested | Real failures are hard to cause by hand. | Hopefully not | – (always on) |
| Developer section and demo profile | dashboard `#developer` | ✅ new (E2E) | – | Setup only | – |
| Page restored when AdaptLens is reloaded/removed | automatic | ✅ (E2E) | Zoom is given back by the next start of the background (unit-tested only). | No | – |

## What is flagged off, and why

**Nothing.** Every flag's features tested ✅ on the sample pages, so the demo
profile currently equals "every feature on". The two things that depend on
timing (the first suggestion on pages other than the dense article, and
automatic mode needing a learned history) are behaviour by design, not faults
a flag would fix; the demo script keeps to the dense article for suggestions,
and Phase 4's presentation mode removes the wait for automatic mode.

If anything turns flaky during rehearsal, change its row here and its entry
in `FEATURE_STATUS` (`src/shared/flags.ts`) together, then click **Use the
demo profile**, and remove its scene from `docs/compare-present.md`.
