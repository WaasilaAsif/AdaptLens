# AdaptLens — manual test script (M1–M8.5, demo phase, features A, B, C, E and themes)

**On the morning of the presentation, run only the [Quick smoke test](#quick-smoke-test-presenting-laptop-under-10-minutes)
below.** The full script is for the days before.

One script, run **top to bottom, in order**. Each phase leaves the extension in
a known state that the next phase relies on, so don't skip around. If you must
stop, note the last step you finished and continue from there later (the
"State after this phase" boxes say what should be on or off).

**How to tick:** every expected outcome has two boxes, **W** (Waasila) and
**F** (Farida). Each of you runs the script on your own machine and puts an
`x` in your box (`[ ]` → `[x]`). If something fails, leave the box empty and
write a short note under the table, e.g. `5.3 F: badge stayed blue`.

| | Waasila | Farida |
|---|---|---|
| Date | | |
| Build (`git log -1 --oneline`) | | |
| Chrome version (`chrome://version`) | | |
| Windows / screen reader used | | |

### Words used in this script

| Word | Means |
|---|---|
| **browser tab** / "tab 1", "tab 2" | A Chrome tab (the pages along the top of the window). |
| **Tab key**, **Shift+Tab** | The **Tab** key on the keyboard (above Caps Lock) moves the keyboard focus to the next button or link; **Shift+Tab** goes back. The focused item gets a thick teal or coloured outline (the "focus ring"). These steps check that people who can't use a mouse can still use AdaptLens. |
| **Esc** | The Escape key, top-left of the keyboard. Closes AdaptLens cards and dialogs. |
| **Screen reader** / "announced" | Narrator, built into Windows: **Ctrl+Win+Enter** turns it on and off. "Announced" means Narrator **speaks it out loud** (nothing appears in a terminal or console). Turn your sound on. If you can't use sound, skip these rows and write "no sound". |
| **Rail** | The slim strip at the right edge of the page, just left of the scroll bar, where the hard-parts map draws its marks (teal in the default theme) (feature A). |
| **Hover** | Rest the mouse pointer on something without clicking. |
| **Explain card** | The small box that opens right under (or above) the text you selected when you press **Explain** or **Alt+Shift+E** (feature B). |
| **Gemini Nano** | The AI model built into Chrome. It runs on your laptop; AdaptLens's "Explain more" uses it. |
| **Command box** | The "Ask AdaptLens" box that **Alt+Shift+K** opens in the middle of the page (feature C). You type what you need in your own words, or the name of an action. |
| **↓ / ↑** | The down and up arrow keys. |
| **Console check** | F12 → Console, paste `document.querySelector('[data-adaptlens-style], adaptlens-ui')` → Enter. `null` means AdaptLens left nothing on the page. On pages with hard-parts marks the rail is an `adaptlens-ui` too and stays (it is not an adaptation): there use `document.querySelector('[data-adaptlens-style], adaptlens-ui:not([data-adaptlens-host="hard-parts"])')`. |
| **Sample pages** | The test pages that `npm run samples` serves: http://localhost:5500/ (the same as http://127.0.0.1:5500/). They never change and need no internet. Every feature is tested on them first. |
| **localhost / 127.0.0.1** | Two names for the same sample server. The popup shows the name you typed: "Pause on localhost" or "Pause on 127.0.0.1". Both are right. |
| **Optional, real site** | A step on a real website (needs internet). Real sites change and some show a bot check; such a step can be skipped, and each one names a sample-page step that covers the same thing. See [Real sites used in this script](#real-sites-used-in-this-script). |
| **Popup** | The small window that opens when you click the AdaptLens icon in Chrome's toolbar (the "toolbar button"). |
| **Badge** | The small number or "II" on the AdaptLens toolbar icon. |
| **Suggestion card** | The card bottom-right that starts "Try …? It gives …." with **Turn on**, **Not now** and **Don't suggest this on …**. |
| **Toast** | The card bottom-right after a change: "… is on for this tab …" with **Undo**. |
| **Countdown card** | The focus timer bottom-right: a ring, "Focus session" (or "Task: …" in a study session), "Focus: 14:59 left" and **Stop focus session**. |
| **Developer section** | The hidden end of the dashboard with the feature switches: open the dashboard, add `#developer` to the end of the address, press Enter. |
| **Light / dark** | AdaptLens's own look (dashboard → **Appearance**). "Check in dark" means: Appearance → **Dark**, look, then back to **Light**. |

Times: the whole script takes about **4 hours**. Phases 1–5 ≈ 60 min,
6–7 ≈ 25 min, 8–10 ≈ 35 min, 11 (real sites, optional) ≈ 30 min, 12–14c ≈ 60 min,
demo-phase checks and phases A–E ≈ 80 min, 15 ≈ 15 min. The quick smoke test
takes under 10 minutes.

---

## Quick smoke test (presenting laptop, under 10 minutes)

Run this on the presenting laptop on the morning of the presentation. It
follows the demo path on the **sample pages only**, so it needs no internet.

**Setup (2 min):**
1. Terminal 1 at the project folder: `npm run build`. Terminal 2: `npm run samples` (leave it running).
2. Chrome, the presenting profile: `chrome://extensions` → AdaptLens → reload icon. If AdaptLens is not set up, go through onboarding (**Turn on AdaptLens** → **Next** → **Next** → **Close this tab**).
3. Popup → **Open dashboard** → add `#developer` to the address, Enter → **Use the demo profile**. In **Appearance**: **Ink & Teal** and **Light**. Then **Reset what AdaptLens learned…** → **Yes, reset** (a new user's first suggestion comes after about 35 s, as in the presentation).
4. Popup → **Suggest changes**.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| S.1 | Open http://localhost:5500/dense-article.html, click once in the text. Open the popup. | "Active on this browser. This page: running"; at the bottom "Background service: connected". Close the popup. | [ ] | [ ] |
| S.2 | Look at the right edge of the page; hover the second mark. | 3 thin teal marks just left of the scroll bar. Hovering the second shows "Hard part 2 of 3" and a reason. | [ ] | [ ] |
| S.3 | Wait (up to about 40 s) without touching anything. | A suggestion card bottom-right: "Try …? It gives …." with a "Why: …" line and **Turn on**, **Not now**, **Don't suggest this on sites like this**. | [ ] | [ ] |
| S.4 | Click **Turn on**, then **Undo** in the toast. | The change appears, then the page goes back exactly as it was. | [ ] | [ ] |
| S.5 | Double-click **sedimentation** (paragraph 1), click **Explain** on the small toolbar. | The Explain card: **sedimentation**, a short meaning, "Definition from WordNet 3.1.". With Gemini Nano: **Depth** (Simple / Normal / Detailed) and **Explain more**. Without it: one line instead, e.g. "Explain more needs Chrome's on-device model (Gemini Nano), which can't run on this computer." (then the demo shows the definition only). Press **Esc**. | [ ] | [ ] |
| S.6 | Open http://localhost:5500/cluttered.html, click once in the page, press **Alt+Shift+K**, type `this is too cluttered`, press **Enter**. | The box closes; focus mode or reader view comes on; the corner card says "… is on for this tab, because you asked: "this is too cluttered"." Click **Undo**. | [ ] | [ ] |
| S.7 | Open http://localhost:5500/long-article.html, click once in the page, **Alt+Shift+K**, type `start studying`, **Enter**. Type `Read about soil, 15 min`, **Enter**. | A "Study session" card bottom-right with "Read about soil, 15 minutes", a checkbox, **Start** and **Remove**. | [ ] | [ ] |
| S.8 | Click **Start**. | The card closes; focus mode is on; the countdown card says "Task: Read about soil" and "Focus: 14:59 left", with **Done** and **Stop focus session**. | [ ] | [ ] |
| S.9 | Scroll down a little. Switch to another browser tab for **20 seconds**, come back, wait up to 5 s. | "Lost the thread? You were on ‘Read about soil’." and "Why: you were away from this tab for a while." Click **Back to it**: the page scrolls to where you were. | [ ] | [ ] |
| S.10 | Click **Done** on the countdown card, then **End session** on the card that appears. | "Done: Read about soil." then "Every task on the list is done."; after End session nothing study-related is left and focus mode is off. | [ ] | [ ] |
| S.11 | On the long guide, select a few words, click **Highlight**. Then select a sentence and press **Alt+Shift+R**. | The words turn yellow. The sentence is read aloud and the Read aloud card shows bottom-right ("Sentence 1 of …"). Press **Esc**: speech stops, the card goes. | [ ] | [ ] |
| S.12 | Scroll the long guide to about two-thirds down, wait 10 s, click in the address bar and press **Enter**. | After 1–2 s, bottom-right: "Continue where you left off?" with "About … % down". Click **Continue**: the page scrolls there. | [ ] | [ ] |
| S.13 | Dashboard → **Appearance** → **Dark**. Open the popup. Then click **Light**. | Dashboard and popup turn dark at once and are easy to read; then light again. | [ ] | [ ] |
| S.14 | Dashboard → **What it did and why** (side menu). | The newest lines list what you did: the suggestion, your undo, your typed request. The side menu marks "What it did and why". | [ ] | [ ] |
| S.15 | On the dense article: popup → Reading ruler **On** and Focus mode **On**. Click in the page, press **Alt+Shift+Z**. | Everything goes at once; the popup shows every adaptation **Off**. Console check (the hard-parts version, see "Words used") prints `null`. No "Couldn't do that on this page." card appeared at any point. | [ ] | [ ] |

**Optional, real site (5 steps, needs internet).** Skip any step whose page
shows a bot check or has changed; S.1–S.15 already cover the same features.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| S.16 | Open https://en.wikipedia.org/wiki/Dyslexia, wait 3 s. | Teal marks on the rail beside the denser sections. | [ ] | [ ] |
| S.17 | On that page double-click **phonological**, press **Alt+Shift+E**. | The Explain card with a WordNet definition. **Esc**. | [ ] | [ ] |
| S.18 | **Alt+Shift+K** → `make the text bigger` → **Enter**, then **Undo**. | Low-vision mode, page at 150 % (Wikipedia may rearrange its own menus when zoomed: its own response, see the quirks table). Undo: back to 100 %. | [ ] | [ ] |
| S.19 | Open https://www.nhs.uk/conditions/dyslexia/ (on a cookie banner, reject the extra cookies). Select the first paragraph, **Alt+Shift+R**. | Read aloud with the card; **Esc** stops it. | [ ] | [ ] |
| S.20 | Open https://www.gov.uk/help/accessibility-statement. Popup → Reading ruler **On**, move the mouse, click in the page, **Alt+Shift+Z**. | The band follows the mouse; Alt+Shift+Z removes it. | [ ] | [ ] |

If a step in S.1–S.15 fails: write it down, press **Alt+Shift+Z**, reload the
tab and try once more. If it fails again, use the backup video for that scene.

---

## Real sites used in this script

All real sites come from the automated real-site check (`npm run check:sites`,
`tests/sites/sites.spec.ts`; latest results in `docs/breakage-report.md`), plus
**one new page**: French Wikipedia, for Explain on text that is not English (no
listed site is in another language). Every real-site step is **optional, real
site** and names a sample-page step for the same feature.

| Site and page | Used for | Known quirks | If it changed or shows a bot check |
|---|---|---|---|
| https://en.wikipedia.org/wiki/Dyslexia | hard-parts map, Explain, command box, study session, resume reading, suggestions | With low-vision mode (150 % browser zoom) Wikipedia changes its own table-of-contents classes, so the automated check reports "HTML differs after Off". That is the site reacting to the narrower window, not AdaptLens (decisions.md, note of 2026-12-17). Wikipedia's own "Appearance" menu (text size, dark) can be set: put it on Standard / Light first. | Use another long Wikipedia article (e.g. https://en.wikipedia.org/wiki/Reading); otherwise the long guide sample. |
| https://fr.wikipedia.org/wiki/Dyslexie (new) | Explain on non-English text | French: Explain says "Explain more works in English on this device." by design. | Any non-English Wikipedia article behaves the same. |
| https://www.nhs.uk/conditions/dyslexia/ | read aloud, low-vision 150 % and 200 % | Cookie banner on the first visit: reject extra cookies. The narrow layout at 200 % is the site's own. | Dense article. |
| https://www.gov.uk/help/accessibility-statement | reading ruler, low-vision, migraine mode, Restore | Cookie banner: "Reject additional cookies". Few dense paragraphs, so few or no hard-parts marks. | Dense article. |
| https://www.w3.org/WAI/fundamentals/accessibility-intro/ | highlights and notes, flag a problem | None known. | Dense article. |
| https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p | reading profile (code stays monospace), focus mode | The page changes itself after loading ("changes itself" in the report). | Cluttered page. |
| https://github.com/microsoft/TypeScript | reader view on a README | Changes itself after loading. | Dense article. |
| https://www.reddit.com/r/dyslexia/ | reader view failure path ("No article found on this page.") | Often blocks automated browsers or asks to sign in. A list of posts is not an article, so reader view declines: expected. | http://localhost:5500/ (the sample list) for "No article found". |
| https://stackoverflow.com/questions/11227809/why-is-processing-a-sorted-array-faster-than-processing-an-unsorted-array | not used by hand | Often shows a human-verification page; the automated check is interrupted there. Never solve a bot check for a test. | — |
| https://www.rfc-editor.org/rfc/rfc2616.txt | a plain text file is adapted | Very long (about 420,000 characters). | http://localhost:5500/notes.txt |
| https://upload.wikimedia.org/wikipedia/commons/0/02/SVG_logo.svg | images are left alone | None. | http://localhost:5500/logo.svg |
| BBC News, The Guardian, Hacker News | not used by hand | Home pages change daily (the check picks a current article each run); Hacker News has no article. | — |

**Rules for real sites:** use the separate test Chrome profile; reject
optional cookies; never sign in or solve a bot check for a test; if a page looks
different from the step, write what you saw in the notes table and move on.
Iframes (embedded videos, some comment boxes) are never adapted, by design
(decisions.md).

---

## Coverage per feature

Where each feature is tested, by step number. "Auto" means only the automated
tests can cause it (see "Steps only a human can check" at the end for the
reverse).

| Feature | Sample page | Optional, real site | Keyboard only | Narrator | Light / dark | Failure path |
|---|---|---|---|---|---|---|
| Onboarding and privacy | 1.1–1.11 | — (extension pages) | 1.6 | 1.6 | T.10 | 1.3 (before consent) |
| Popup, badge, page states | 2.1–2.5 | 11.1 | 4.1–4.2 | 4.3 | 4.4, T.11 | 2.3, 2.4 |
| Reading profile | 3.1–3.9 | 11.2 | 4.1 | 4.3 | T.11 | 14.12 (broken data) |
| Focus mode and timer | 3.10–3.17 | 11.3 | 3.15 | E.14 | T.12 | 3.16 (time up) |
| Reading ruler | 3.18–3.23 | 11.4 | 3.19 | 3.22 | T.11 | D1.3 (switched off) |
| Low-vision mode | 3.24–3.29 | 11.5 | 3.27 | 4.3 | T.11 | 14.2 (extension reloaded) |
| Migraine-friendly mode | 3.29a–g | 11.6 | 4.1 | 4.3 | 3.29e, T.6 | 3.29f |
| Reader view | 3.30–3.36 | 11.7, 11.8 | 3.31 | 3.35 | T.13 | 3.36, 11.8 |
| Suggestions, toast, learning | 8.1–8.21 | 11.9 | 8.2 | 8.21, D5.5 | T.12 | 8.17–8.20 |
| Automatic changes | 9.1–9.9 | — (needs the test history snippet) | 8.2 | D5.5 | T.12 | 9.6 |
| Pause on a site | 10.1–10.7 | 10.5 | 4.1 | 4.3 | T.11 | 10.3 |
| Dashboard | 12.0–12.13 | — (extension page) | 12.13 | 12.5 | T.1–T.3 | 12.9, 14.14 |
| Highlights and notes | 14b.1–14b.18 | 11.10 | 14b.6 | 14b.19 | T.14 | 14b.11, 14b.17 |
| Flag a problem | 14b.8–14b.14 | 11.10 | 14b.12 | 14b.20 | T.14 | 14b.11 |
| Read aloud | 14c.0–14c.19 | 11.11 | 14c.9 | 14c.10 | T.15 | 14c.16, 14c.18 |
| Hard-parts map | A.1–A.16 | 11.12 | A.4–A.5 | A.6 | T.4 | A.11 |
| Explain this | B.1–B.16 | 11.13, 11.14 | B.9 | B.14 | T.4 | B.10, B.11, B.17 (auto), 11.14 |
| Command box (Beta) | C.1–C.16 | 11.15 | C.2 | C.14 | T.4, T.17 | C.7, C.13 |
| Themes | T.1–T.10 | 11.16 | T.7 | T.17 | T.1–T.18 | 14D (broken data) |
| Study sessions | E.1–E.11 | 11.17 | E.13 | E.14 | T.16 | E.15–E.17 |
| Resume reading | E.12 | 11.17 | E.18 | E.18 | T.16 | E.19 |
| Restore this page | D4.1–D4.7 | 11.4 | D4.6 | D4.6 | T.11 | D4.4 |
| Feature switches | D1.1–D1.8 | — | — | — | — | D1.3, E.15 |
| Feature panel, labelling | 6.1–6.20 | — | 6.18 | 6.18 | 3.29e | 6.20 |

## Settings cheat-sheet

These are the switches the script turns on and off. The phase that changes
one always says so.

| Setting | Where | Default | Why it matters while testing |
|---|---|---|---|
| **When reading gets hard, AdaptLens should** | Popup (and onboarding step 3, dashboard) | Suggest changes | "Suggest" and "Make changes for me" make suggestion cards and automatic changes appear by themselves. While testing the adaptations by hand (phases 3–7) set **Only when I ask**, so nothing pops up in the middle of a test. |
| **Show the feature panel on pages** | Popup → Research tools | Off | Shows the 14 measurements, the prediction and the latest **Decision** with its reason. On from phase 6 to the end: it tells you why AdaptLens is waiting. |
| **Labelling mode** | Popup → Research tools | Off | Asks "Is this section hard to read?". **Must be off** from phase 8 on: while its question is showing, AdaptLens never suggests anything. |
| **Ask every** | Popup → Research tools | 60 seconds | 10 seconds only exists in the dev build. |
| **Pause on localhost** | Popup | Not paused | A paused site gets nothing at all. Only paused in phase 10. |
| **Your reading needs** | Onboarding step 2, dashboard | None ticked | Changes AdaptLens's first guesses. Leave all unticked except in phase 7. |
| **Adaptations** (6 On/Off buttons) | Popup | All Off | Every phase switches off what it switched on, so the next one starts clean. |
| **Appearance** (theme, light or dark) | Dashboard → Appearance; onboarding step 3 | Ink & Teal, Light | Only AdaptLens's own look. Phase T and the "Light / dark" column switch it; always set it back to **Ink & Teal, Light**. |
| **Show the Highlight button when I select text** | Popup → Notes and problems | On | Off hides the selection toolbar (Highlight, Add note, Read aloud, Explain). Only 14b.16 switches it off, and back on. |
| **Feature switches** | Dashboard `#developer` | Every feature on (= the demo profile) | A switched-off feature disappears everywhere. Only D1, A.13, B.13, C.13 and E.15 switch one off, and each switches it back on. |
| **Study session** | Popup → Study session; Alt+Shift+K → `start studying` | No session | A running task keeps focus mode on. Phase E ends every session it starts. |

**Fresh start for a tab:** reload it. AdaptLens's per-page limits (3 actions
per page, 2-minute cooldown, 5 minutes after a "no") start again on reload.

**Fresh start for the learning:** dashboard → **Reset what AdaptLens
learned…** → **Yes, reset**. Phase 8 tells you when.

**Fresh start for everything:** `chrome://extensions` → AdaptLens →
**Remove**, then **Load unpacked** again. (Reloading the extension keeps its
data; removing it deletes it.)

---

## Phase 0 — Preparation (once per machine, 10 min)

**Use a separate Chrome profile with no other extensions.** Ad blockers,
dark-mode and grammar extensions change pages too and make results impossible
to judge. Chrome profile menu → **Add** → *Continue without an account*. Use
only that profile for this script.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 0.1 | Terminal 1 at `D:\AdaptLens`: `npm install` (first time only), then `npm run build:dev`. | Ends with "built in …", no errors. A `dist` folder exists. | [x] | [X ] |
| 0.2 | Terminal 2: `npm run samples`. **Leave it running** for the whole script. | Prints that it serves `http://localhost:5500`. http://localhost:5500/ lists 6 samples: Dense article, Long guide, Cluttered page, Single-page app, Plain text file, SVG image. | [x] | [X ] |
| 0.3 | In the test profile: `chrome://extensions` → **Developer mode** on. If AdaptLens is already there, **Remove** it. | No AdaptLens card. | [x] | [ X] |

Why the dev build: it adds test shortcuts (1-minute focus session, 10-second
labelling interval) and the popup title says "(dev build)". Phase 13 checks
the release build.

**If a page console ever shows** `Failed to fetch dynamically imported module`
or a red error mentioning `chrome-extension://`: the extension was not
reloaded after a build. Reload it on `chrome://extensions`, then reload the tab.

Useful tools:
- **Page console:** F12 → Console on the test page.
- **Service worker console:** `chrome://extensions` → AdaptLens → the blue
  "service worker" link. Phase 9 pastes a snippet there.
- **What AdaptLens changed:** F12 → Elements. AdaptLens only adds
  `<style data-adaptlens-style>`, `data-adaptlens-*` attributes and
  `<adaptlens-ui>` elements. When everything is off there must be **none**.
  Quick check in the page console:
  `document.documentElement.outerHTML.match(/data-adaptlens|adaptlens-ui/g)` → `null`.

---

## Phase 1 — Install and onboarding (M1, M6) — 10 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 1.1 | `chrome://extensions` → **Load unpacked** → `D:\AdaptLens\dist`. | An onboarding tab opens by itself: "Step 1 of 4 — Welcome to AdaptLens". | [x] | [ ] |
| 1.2 | Look at the icon in the toolbar (puzzle piece → pin AdaptLens) and on `chrome://extensions`. | Blue rounded square with a white magnifier, sharp at every size. | [x] | [ ] |
| 1.3 | **Do not click anything in onboarding yet.** In a new tab open http://localhost:5500/dense-article.html, F12 → Console. | "AdaptLens loaded, waiting for consent". **No** "AdaptLens active". No red `chrome-extension://` errors. The page looks normal. | [x] | [ ] |
| 1.4 | Click the toolbar icon. | Popup: "Not set up yet.", a **Finish setup** button, "Background service: connected". | [x] | [ ] |
| 1.5 | Back on the onboarding tab, read "What it can access, and why". | Three plain-word paragraphs: "Read and change the pages you visit (all sites): …", "Storage: …", "Active tab and scripting: …". Then: "AdaptLens makes no network requests, sends nothing anywhere and has no account." | [x] | [ ] |
| 1.6 | Keyboard only: press Tab until **Turn on AdaptLens** is focused (visible focus ring), press Enter. | Step 2 "Your reading needs". Focus is on the heading (a screen reader reads it). Message: "AdaptLens is on…". | [Y] | [ ] |
| 1.7 | Switch to the article tab (don't reload). | Console now also says "AdaptLens active". | [x] | [ ] |
| 1.8 | Back in onboarding step 2: **tick nothing.** Click **Next**. | Step 3 "How much should AdaptLens do on its own?" with three choices; **Suggest changes** is selected. | [x] | [ ] |
| 1.9 | Click **Back**, then **Next** again. | Back shows step 2, Next returns to step 3. | [x] | [ ] |
| 1.10 | Select **Only when I ask**. Step 3 also has "How AdaptLens looks": leave **Ink & Teal** and **Light**. Click **Next**. | Step 4 "AdaptLens is on": the toolbar button and badge colours; "Alt+Shift+A jumps to it; Esc closes it"; "Alt+Shift+K opens the command box (beta)"; the dashboard. **Alt+Shift+A only does something while a suggestion card or toast is showing on a page** (step 8.2), so pressing it now does nothing: that is correct. | [X] | [ ] |
| 1.11 | Click **Open the dashboard**. | Dashboard opens. "How much AdaptLens may do" shows **Only when I ask** selected. Close the dashboard and the onboarding tab. | [x] | [ ] |


> **State after phase 1:** set up; automation = **Only when I ask**; no reading
> needs; no adaptations; research tools off.

---

## Phase 2 — Popup, page states and badge basics (M1, M6) — 5 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 2.1 | On the dense article, open the popup. | From the top: teal ring + "AdaptLens (dev build)"; the site name in large text (**localhost**, or **127.0.0.1** if you typed that); "Active on this browser. This page: running"; six rows (name, one-line description, an **Off** button; settings appear under a row once it is On); "Adaptations stay on in all tabs …"; **Restore this page**; **Pause on localhost** (or **Pause on 127.0.0.1**); "Study session" with **Start studying**; "Notes and problems"; the three automation choices; "Research tools"; "Background service: connected"; **Open dashboard**. | [x] | [ ] |
| 2.2 | Hover the toolbar icon. | Tooltip "AdaptLens: nothing changed on this page". No badge number. | [x] | [ ] |
| 2.3 | Open `chrome://extensions` in a tab and open the popup there. | "This page: not adapted" and a note that browser pages can't be changed. No Reload button. Reader view's button is disabled. | [x] | [ ] |
| 2.4 | Open the dense article in a tab. On `chrome://extensions` click AdaptLens's **reload** icon. Go back to the article tab and open the popup. | "AdaptLens isn't running on this page — reload the tab" with a **Reload tab** button. | [x] | [ ] |
| 2.5 | Click **Reload tab**. Open the popup again. | The tab reloaded, the popup closed. Now "This page: running", no warning. | [x] | [ ] |

> **State:** unchanged from phase 1.
---

## Phase 3 — The six adaptations, by hand (M2, migraine mode added after M7) — 40 min

Automation stays **Only when I ask** for this whole phase. Every adaptation
except reader view applies to **every tab** once switched on.

### 3A Reading profile (dense article)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.1 | Popup → Reading profile **On** (preset "Comfortable"). | Atkinson Hyperlegible font, more line spacing, slightly wider letters and words, paragraphs at most ~72 characters wide. Badge **1**, blue; tooltip "AdaptLens: 1 adaptation on". | [x] | [ ] |
| 3.2 | Preset → **Spacious**. | More line and word spacing, narrower lines. | [x] | [ ] |
| 3.3 | Preset → **Dyslexia-friendly**. | OpenDyslexic font, line spacing 2, cream background, dark grey text. | [x] | [ ] |
| 3.4 | Font menu: Page font, Atkinson, OpenDyslexic, Verdana, Georgia in turn. | The font changes each time; "Page font" keeps the site's font; bold stays bold. | [x] | [ ] |
| 3.5 | Line spacing 1.4 → 2.4. | Spacing follows. | [x] | [ ] |
| 3.6 | Soft contrast on, then off. | On: cream background, dark grey text, blue links. Off: page colours back. | [x] | [ ] |
| 3.7 | Open the cluttered page in a **second tab**. | It already has the reading profile. Popup there shows **On**. | [x] | [ ] |
| 3.8 | In tab 2 change Line spacing. | Tab 1 updates too, without reloading. | [x] | [ ] |
| 3.9 | Set preset back to **Comfortable**, then Reading profile **Off** (either tab). | Off in both tabs; both pages look exactly as before. Badge gone. Console check gives `null`. | [x] | [ ] |

### 3B Focus mode (cluttered page)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.10 | Focus mode **On**. | Both sidebars, all yellow "Sample advert" boxes and the "Wait!" promo disappear. The article stays and **spreads into the freed space, centred** (no big empty area on the right). | [x] | [ ] |
| 3.11 | Scroll down. | The dark header scrolls away (it no longer sticks). | [x] | [ ] |
| 3.12 | Tick **Hide sticky headers completely**, then untick. | Header disappears; comes back (unstuck) when unticked. | [x] | [ ] |
| 3.13 | Timed session → **15 minutes** (the setting appears under Focus mode once it is On). | **Bottom-right** card: a teal ring that empties as time passes, "Focus session", "Focus: 14:59 left" counting down, and a **Stop focus session** button. | [x] | [ ] |
| 3.14 | Look at tab 1 (dense article). | Same countdown, same time left. | [x] | [ ] |
| 3.15 | Keyboard test: click once on an empty part of the page, then press **Shift+Tab** (1–3 times) until **Stop focus session** has a teal outline. Press **Enter**. (The card is last on the page, so going backwards reaches it fastest.) | Focus mode ends in **both** tabs; popup shows Off. | [x] | [ ] |
| 3.16 | Focus mode **On**, then Timed session → **1 minute (dev build only)**, wait 60 s. | When time is up focus mode ends in every tab by itself; popup Off. | [x] | [ ] |
| 3.17 | Set Timed session back to **No timer**. Check the page. | Everything hidden is back; console check `null`. | [x] | [ ] |

### 3C Reading ruler (dense article)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.18 | Reading ruler **On**, move the mouse over the text. | The page is dimmed above and below a clear band ~1.5 lines tall that follows the mouse. | [x] | [ ] |
| 3.19 | Click once in the text, then press the **Tab key** several times. | Each press moves the focus to the next link, and the band jumps to it. | [x] | [ ] |
| 3.20 | Press F7 (caret browsing; accept the prompt), move with arrow keys. Press F7 again to turn it off. | The band follows the caret line. | [x] | [ ] |
| 3.21 | Click a link and select text through the ruler. | Both work (the ruler is click-through). | [x] | [ ] |
| 3.22 | Screen reader on (NVDA or Narrator: Ctrl+Win+Enter), read the page. Turn it off. | The ruler is never announced. | [x] | [ ] |
| 3.23 | Reading ruler **Off**. | Dimming gone; console check `null`. | [x] | [ ] |

### 3D Low-vision mode (dense article)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.24 | Low-vision mode **On**. | White text on black, page at 150 %, links light blue and underlined; images keep their colours. The magnifier icon appears in the address bar (it is real browser zoom; clicking it shows 150 %). | [x] | [ ] |
| 3.25 | Colours → Black on white, then Yellow on black. | Colours change. | [x] | [ ] |
| 3.26 | Magnification 100 % → 250 %. | The page zooms; at larger sizes the page switches to its narrow (mobile-style) layout and text re-wraps. No sideways scrolling for normal text. | [x] | [ ] |
| 3.27 | Tab through links. | Thick, clearly visible focus outline. | [x] | [ ] |
| 3.28 | Also switch Reading profile **On**. | Low-vision colours win; no mixed colour schemes. Badge **2**. | [x] | [ ] |
| 3.29 | Set Colours back to **White on black**, zoom **150 %**. Then both **Off**. | Original colours and size (address-bar magnifier gone); console check `null`; no badge. | [x] | [ ] |

### 3D′ Migraine-friendly mode (dense article)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.29a | Migraine-friendly mode **On** (popup). | Page turns light grey text on a dark warm grey (not pure black/white); a faint warm (orange) tint over everything; images and video a little dimmer. Clicking and selecting text still work through the tint. Badge **1**. | [ ] | [ ] |
| 3.29b | Colours → **Soft light**. | Dark brown-grey text on a muted beige; still no bright white. | [ ] | [ ] |
| 3.29c | Warm tint → **40%**, then **None**. | The tint gets stronger, then disappears. | [ ] | [ ] |
| 3.29d | Open the cluttered page in a second browser tab. | Same calm colours there; its video does not start by itself; nothing slides or animates. | [ ] | [ ] |
| 3.29e | Feature panel on (Research tools) while migraine mode is on. | AdaptLens's own panel is dark too (no bright white box). Switch the panel off again. | [ ] | [ ] |
| 3.29f | Also switch Low-vision mode **On**. | Low-vision colours win (white on black), no mix. Low-vision **Off**. | [ ] | [ ] |
| 3.29g | Set Colours **Dim**, Warm tint **15%**, then Migraine-friendly mode **Off**. | Original page; console check `null`; no badge. | [ ] | [ ] |

### 3E Reader view (dense article; this tab only) (All done by W x it i am lazy)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.30 | Reader view **On**. | Full-screen cream dialog "Reader view by AdaptLens" with the article title and text in a large, readable font. | [ ] | [ ] |
| 3.31 | Scroll inside it with the mouse wheel. Then press the **Tab key** about 10 times and watch the outline. | The dialog scrolls, the page behind doesn't. The outline moves only between the links and the **Close reader view** button inside the dialog; it never lands on the page behind (it wraps round to the top). | [ ] | [ ] |
| 3.32 | Click the second **browser tab** (the cluttered page). | That page has **no** reader view (by design: reader view is for one page only). | [ ] | [ ] |
| 3.33 | Back to the first browser tab (dialog still open), press the **Esc** key. | Dialog closes; the page is back; popup shows Off. | [ ] | [ ] |
| 3.34 | On again → click **Close reader view**. | Same as 3.33. | [ ] | [ ] |
| 3.35 | Sound on. Press **Ctrl+Win+Enter** (Narrator starts talking). Open reader view from the popup. Listen. Then press Esc, and Ctrl+Win+Enter again to stop Narrator. | Narrator **says out loud** something like "How Cities Keep Their Water Clean…, dialog". Nothing needs to appear anywhere on screen. | [ ] | [ ] |
| 3.36 | Open http://localhost:5500/ (the list of sample pages) and click Reader view **On** in the popup. | No dialog opens. **Inside the popup**, under the title, a red-tinted line says "No article found on this page." (This was broken before: it opened a reader view of the list.) | [ ] | [ ] |

### 3F Single-page app and persistence (all tested x it )

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.37 | Open http://localhost:5500/spa.html. Reading profile + Focus mode **On**. | Profile applied; yellow advert hidden. | [ ] | [X ] |
| 3.38 | Click "Sleep cycles", "Habits", "Basics"; then wait 5 s (it re-renders itself, "Render #" changes). | Profile stays; the new advert is hidden every time without flashing. | [ ] | [ X] |
| 3.39 | Close Chrome completely (all windows), open it again (test profile), open the SPA sample. | Both are still on. Badge **2**. | [ ] | [ X] |
| 3.40 | Both **Off**, then click a SPA button. | Advert visible; nothing re-applied; no badge. | [ ] | [ X] |

> **State after phase 3:** all adaptations **Off**, Timed session = No timer,
> Comfortable preset, low-vision White on black 150 %. Automation still
> **Only when I ask**. Chrome may have been restarted: keep the samples
> server running (restart `npm run samples` if you closed its terminal).

---

## Phase 4 — Popup keyboard and screen-reader use (WCAG 2.2) — 5 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 4.1 | Open the popup on the dense article. Use only Tab, Shift+Tab, Space, Enter and arrow keys. | Every button, menu, radio button and checkbox can be reached and used. Leave everything as it was. | [f] | [ ] |
| 4.2 | Watch the focus while tabbing. | A visible focus ring at all times. | [x] | [ ] |
| 4.3 | Screen reader on, Tab through the popup. Turn it off. | On/Off buttons are read with their name and "toggle button, pressed / not pressed"; menus, radio buttons and checkboxes have labels. | [x] | [ ] |
| 4.4 | This checks that AdaptLens can follow Windows' dark mode. (1) Dashboard → **Appearance** → click **Match system**. (2) Press **Win+I** (Windows Settings) → **Personalisation** → **Colours** → "Choose your mode" → **Dark**. (3) Open the AdaptLens popup, and look at the dashboard. (4) Put "Choose your mode" back to what it was, and click **Light** under Appearance. | In step 3 the popup and dashboard are dark (near-black background, light text, light teal buttons) and easy to read. After step 4 they are light again. With **Light** selected AdaptLens stays light whatever Windows says. | [dont understand] | [ ] |
| 4.5 | Chrome settings → Appearance → Page zoom 150 %. Open the popup. Set zoom back to 100 %. | Still usable, nothing cut off. | [ ] | [ ] |

---

## Phase 5 — Undo exactness (automated, 3 min)

Run in Terminal 1 (it starts its own test browser; your Chrome is not touched):

```powershell
npm run check:undo
```

| # | Expected | W | F |
|---|---|---|---|
| 5.1 | Every line says `identical` (or `skipped` for reader view on a page with no article). No `DIFFERENT`. Ends with "passed". | [x] | [ ] |

Afterwards run `npm run build:dev` again (check:undo makes a release build)
and reload AdaptLens on `chrome://extensions`, then reload open sample tabs.

---

## Phase 6 — Sensing: feature panel and labelling (M3) — 15 min

**Turn on now and leave on until the end of the script:** Popup → Research
tools → **Show the feature panel on pages**.

### 6A Feature panel (dense article)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 6.1 | Tick **Show the feature panel on pages** on the dense article. | Panel "AdaptLens features (debug)" in the **top-right** corner (the left side stays free for the page's text), a Prediction box on top (Struggling now, Page difficulty, Site category, Model, Decision) and 14 rows with numbers. | [x] | [ ] |
| 6.2 | Read the page measures. | `fleschPage` low (below 30, can be negative); `avgLineLengthChars` well above 75. | [x] | [ ] |
| 6.3 | Look at **Decision**. | "wait: automation level: manual (AdaptLens only acts when you ask)". This is why nothing has popped up so far. | [x] | [ ] |
| 6.4 | Scroll down two screens, then back up past what you read. Wait 5 s. | `scrollBacksPerMin` above 0. Small wiggles don't count. | [x] | [ ] |
| 6.5 | Don't touch mouse or keyboard for 20 s. | `idleFraction` rises; falls again over the next minute once you move. | [x] | [ ] |
| 6.6 | Switch to another tab for 10 s, come back. | `tabSwitches` = 1 and `hiddenFraction` > 0; both back to 0 after a minute. | [x] | [ ] |
| 6.7 | Select a sentence. | `selections` +1 within 5 s. | [x] | [ ] |
| 6.8 | Ctrl + `+` twice, then Ctrl + 0. | `zoomChanges` ≥ 1, `zoomLevel` ≈ 1.2 before resetting. | [x] | [ ] |
| 6.9 | Stay on one screen of text for 30 s, moving the mouse now and then. | `secondsPer100Words` and `meanParagraphDwellSec` grow. | [ ] | [ ] |
| 6.10 | Open the cluttered page. | `distractions` clearly higher than on the dense article. | [x] | [ ] |
| 6.11 | Focus mode **On**, wait up to 35 s. Then Focus mode **Off**. | `distractions` drops while focus mode is on. | [ ] | [ ] |
| 6.12 | F12 → Network → Fetch/XHR, use the page for a minute. | No requests from AdaptLens. | [ ] | [ ] |

### 6B Labelling mode (skipping this part for now)

**Turn on for this part only:** Research tools → **Labelling mode**, Ask every **10 seconds (dev build only)**.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 6.13 | Dense article: scroll and read ~10 s. | Bottom-right: "Is this section hard to read?" with **Yes**, **No**, **Not now**; focus on Yes. | [ ] | [x ] |
| 6.14 | Click **Yes**. | Closes. Popup → Research tools: "1 saved." | [ ] | [x ] |
| 6.15 | Next question: press **Escape**. | Closes, count unchanged. | [ ] | [x ] |
| 6.16 | Next question: ignore it for 30 s. | It goes by itself; count unchanged. | [ ] | [ x] |
| 6.17 | Leave the mouse alone for over 30 s, or switch tabs. | No questions while you're away. | [ x] | [ ] |
| 6.18 | Screen reader on when a question appears. Turn it off. | Announced as a dialog; Tab moves between the three buttons. | [ ] | [x ] |
| 6.19 | Answer **No** to one more question. | Count 2. | [ ] | [x ] |
| 6.20 | **Turn Labelling mode off now** (untick) while a question is showing, if one is. | The question disappears; no more questions. | [ ] | [x ] |

> **State after phase 6:** feature panel **On** (stays on). Labelling mode
> **Off** (must stay off). 2 labelled answers saved. Automation **Only when I
> ask**.

---

## Phase 7 — User model and prediction (M4) — 10 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 7.1 | Reload the dense article. | Model: **hand-set prior**. Page difficulty shows at once, over 60 %. Site category: **other**. Struggling now: "no reading yet". | [x] | [ ] |
| 7.2 | Open http://localhost:5500/ (index). | Page difficulty clearly lower than the dense article. | [x] | [ ] |
| 7.3 | Back on the dense article, wait 5 s. | Struggling now: "NN % → ok/maybe/struggling (latest NN %)". | [x] | [ ] |
| 7.4 | Make the window narrow (about half the screen). Press **End**, wait 1 s, press **Home**, wait 1 s; repeat 10 times. Select a sentence, zoom in once (Ctrl +), then Ctrl 0. Watch for 30 s. | "latest" jumps first, the smoothed % follows over 2–3 updates; the level becomes **maybe** or **struggling**. | [ ] | [ ] |
| 7.5 | Now read calmly downwards, no scrolling back, for 60–90 s. | The % falls; "struggling" ends only once clearly lower (no flicker). | [ ] | [ ] |
| 7.6 | Open https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p, a https://www.bbc.com/news article, and any https://www.reddit.com thread. | Site category: docs, news, forum, each "(known site)". | [ ] | [ ] |
| 7.7 | On the SPA sample click its navigation buttons. | Page difficulty and struggle restart after the next update. | [ ] | [ ] |
| 7.8 | Popup → Open dashboard → "Your reading needs": tick "I get distracted easily…". Reload the dashboard. | Still ticked (saved). | [ ] | [ ] |
| 7.9 | Keyboard: Tab through the three checkboxes; screen reader reads each label and hint. | All reachable, visible focus. | [ ] | [ ] |
| 7.10 | Click **Clear my answers**. | All unticked. | [ ] | [ ] |

> **State after phase 7:** no reading needs ticked (important: they change
> AdaptLens's first guesses in phase 8). Everything else as after phase 6.

---

## Phase 8 — Suggestions (M5, M6) — 20 min

**Change now:** Popup → **Suggest changes**. Check labelling mode is **off**
and the feature panel **on**.

How suggestions work here: when a page **looks** very hard, AdaptLens may
suggest something 10–60 s after it opens (never in the first 10 s). After
any action it waits 2 minutes (5 after a "no") and does at most 3 things per
page. **To get a new suggestion quickly, reload the tab.** If nothing comes
within 60 s, read the Decision row: it says why.

### 8A Accept and keep

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 8.1 | Close every tab except one. Open the dense article (normal window width), click once in the text and wait. | Within 10–20 s a card at the bottom right: "AdaptLens · Try …? It gives …. · Why: This page looks hard to read" with **Turn on**, **Not now**, **Don't suggest this on sites like this**. The Decision row says "suggest …". Your focus did **not** move (typing or scrolling still goes to the page). | [ ] | [ ] |
| 8.2 | Press **Alt+Shift+A**. | Focus jumps to the card's first button; Tab moves through the three buttons. | [ ] | [ ] |
| 8.3 | Click **Turn on**. | The card goes; that adaptation appears on the page; a toast in the same bottom-right corner: "… is on for this tab. You can undo it here or from the AdaptLens toolbar button." with **Undo**, **Don't do this on sites like this**, **OK**. | [ ] | [ ] |
| 8.4 | Hover the toolbar icon; look at the badge. | Badge **1**, **teal**; tooltip "AdaptLens: 1 adaptation on (1 by AdaptLens on this tab)". | [ ] | [ ] |
| 8.5 | Open the cluttered page in a second tab. | That adaptation is **not** on there (AdaptLens's own changes are for one tab). Close tab 2. | [ ] | [ ] |
| 8.6 | On tab 1, hover over the toast for 20 s, then move away. | It stays while hovered, hides a few seconds after you leave. | [ ] | [ ] |
| 8.7 | Open the popup. | That row shows **On** and "Switched on by AdaptLens for this tab only. Keep on in all tabs". At the top: "Last change by AdaptLens: …" with **Undo**. | [ ] | [ ] |
| 8.8 | Close the popup and **wait 70 s** without switching it off. | Nothing visible (it is counted as **kept** in the background; phase 11 shows it). | [ ] | [ ] |
| 8.9 | Popup → **Keep on in all tabs**. | The "this tab only" note goes; badge turns **blue**; a new tab of the cluttered page has it too. | [ ] | [ ] |
| 8.10 | Switch that adaptation **Off** in the popup. | Off in every tab; no badge. | [ ] | [ ] |

### 8B Undo, "Not now", "Don't suggest"

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 8.11 | Reload the dense article, wait for a card, **Turn on**, then click **Undo** in the toast. | The page goes back exactly (console check `null`); no badge. | [ ] | [ x] |
| 8.12 | Reload, wait for a card, **Turn on**, close the toast with **OK**. Open the popup and click **Undo** next to "Last change by AdaptLens". | The change goes; the "Last change" line disappears. | [ ] | [x ] |
| 8.13 | **Reset the learning** so the next steps have offers left: dashboard → **Reset what AdaptLens learned…** → **Yes, reset**. Close the dashboard. | "AdaptLens forgot what it learned." | [ ] | [ x] |
| 8.14 | Reload the dense article, wait for a card, press **Escape**. | The card closes (counts as "Not now"). Decision row soon says "cooling down (… s left)", about 5 minutes. | [ ] | [ x] |
| 8.15 | Reload, wait for a card. Note which adaptation it offers, click **Don't suggest this on sites like this**. | The card closes. | [ ] | [x ] |
| 8.16 | Reload 3–4 more times, accepting nothing (click **Not now** each time). | The blocked adaptation from 8.15 is **never** offered again. (If the Decision row says "below suggest bar", AdaptLens has run out of good offers: that's expected after several "no"s.) | [ ] | [ x] |

### 8C When AdaptLens holds back

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 8.17 | **Reset the learning** again (as in 8.13). Reload the dense article, then within 10 s open the page console (F12) and run `document.body.insertAdjacentHTML('afterbegin','<textarea id="t"></textarea>'); t.focus()`. Click into the new box and keep typing for 30 s. | No card while you type; Decision row "wait: you are typing". Reload the page afterwards (removes the box). | [ ] | [ x] |
| 8.18 | Reload; look at the panel in the first 10 s. | Decision "wait: page just opened". | [ ] | [ x] |
| 8.19 | Open a YouTube video and let it play, with the feature panel on. Watch the Decision row for a minute. Close the tab. | It never suggests while the video plays; when it gives numbers the bar is higher ("… below suggest bar 0.6x" instead of 0.35–0.5). | [ ] | [ x] |
| 8.20 | Reload the dense article; while a card is showing, popup → **Only when I ask**. | The card disappears at once. Decision "wait: automation level: manual …". | [ ] | [x ] |
| 8.21 | Popup → **Suggest changes** again. Screen reader on, reload the dense article and wait for a card. Turn it off after. | The card text is read out **without** focus moving. | [ ] | [ ] |

> **State after phase 8:** automation **Suggest changes**, no adaptations on,
> feature panel on, labelling off. The learned model has a few counts from
> 8.14–8.21.

---

## Phase 9 — Automatic changes and learned choices (M5) — 15 min

Reaching "AdaptLens changes the page by itself" naturally takes several
reading sessions: it must first **learn** that you keep an adaptation. For
testing we give it that history directly. Open the **service worker console**
(`chrome://extensions` → AdaptLens → "service worker") and paste:

```js
// Test history: on "other" sites, when really struggling, the adaptation in `fav`
// was always kept and everything else undone. Keeps your reading needs and choices.
const fav = 'reading-ruler';
const ids = ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'migraine', 'reader-view'];
const arms = (favKept) => Object.fromEntries(ids.map((id) => [id, id === fav && favKept ? { kept: 30, undone: 0 } : { kept: 0, undone: 30 }]));
const { userModel: m = { version: 2, traits: [], options: {} } } = await chrome.storage.local.get('userModel');
await chrome.storage.local.set({ userModel: { ...m, version: 2, blocked: {}, preferences: { 'other/struggling': arms(true), 'other/maybe': arms(false) } } });
'done: ' + fav
```

Later steps paste it again with a different `fav` (change only the third line).

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 9.1 | Paste the snippet, press Enter. | Prints `'done: reading-ruler'`. | [ ] | [ x] |
| 9.2 | Popup → **Make changes for me**. | Selected. | [ ] | [ x] |
| 9.3 | Make the window narrow (half the screen). Open the dense article. Wait 15 s: no card should appear. | Decision "wait: … below suggest bar" (the page's look alone is never enough for an automatic change). | [ ] | [x ] |
| 9.4 | Act out struggling: **End**, wait 1 s, **Home**, wait 1 s, repeat; move the mouse now and then; select a sentence. Keep going until something happens (usually 20–60 s). | Struggling now reaches **struggling**. The reading ruler switches on **by itself** and a toast says "AdaptLens turned on the reading ruler on this tab because …", naming real signals (e.g. "you scrolled back to re-read several times", "the lines are very long"). Badge teal. | [ ] | [x ] |
| 9.5 | Click **Undo** in the toast. | The ruler goes; page exact (console check `null`). | [ ] | [ x] |
| 9.6 | Paste the snippet again with `const fav = 'reader-view';` (reader view becomes the favourite). Reload the dense article and repeat 9.4. | Reader view is **only suggested** (a card), never switched on by itself, because it replaces how the page is shown. Click **Don't suggest this on sites like this** (phase 12 unblocks it). | [ ] | [ x] |
| 9.7 | Learned choice: on the cluttered page popup → Reading profile **On**, preset **Dyslexia-friendly**, then **Off**. | Dashboard → "Your remembered choices": Reading profile: "dyslexia friendly" preset. | [ ] | [ x] |
| 9.8 | Paste the snippet again with `const fav = 'reading-profile';`. Reload the dense article and repeat 9.4. | AdaptLens turns on the reading profile by itself **with the OpenDyslexic font** (your remembered choice). Click **OK** on the toast, then popup → Reading profile **Off**. | [ ] | [x ] |
| 9.9 | Popup → **Suggest changes**. | Selected. | [ ] | [x ] |

> **State after phase 9:** automation **Suggest changes**; no adaptations on;
> remembered choice: Dyslexia-friendly profile; reader view blocked on "other"
> sites; learned counts from the test snippet. Window back to full width.

---

## Phase 10 — Pause on a site (M5, M6) — 5 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 10.1 | Open the cluttered page and the dense article (two tabs). Popup → Reading ruler **On**. | Ruler in both tabs; badge **1** blue. | [ ] | [x ] |
| 10.2 | Popup → **Pause on localhost**. | Popup: "Paused: AdaptLens does nothing on this site…", button now **Resume on localhost**. In both tabs: ruler gone, feature panel gone; console check `null`. Badge **II** grey; tooltip "AdaptLens: paused on this site". | [ ] | [x ] |
| 10.3 | Try Reader view **On** in the popup (the one adaptation sent straight to the page). | Refused: "AdaptLens is paused on this site." | [ ] | [x ] |
| 10.4 | Reload one of the tabs. Watch it for 60 s. | Console "AdaptLens paused on this site". No card, no panel, nothing applied. | [ ] | [ x] |
| 10.5 | Open https://en.wikipedia.org/wiki/Reading in a new tab. | Ruler **is** on there; other sites aren't paused. | [ ] | [x ] |
| 10.6 | Back on a localhost tab: popup → **Resume on localhost**. | Ruler and feature panel come back in both localhost tabs; badge **1** blue. | [ ] | [x ] |
| 10.7 | Reading ruler **Off**. Pause localhost again (needed for phase 12, step 12.6). | Badge **II**. | [ ] | [x ] |

> **State after phase 10:** localhost **paused**; nothing on; automation
> **Suggest changes**.

---

## Phase 11 — Real sites, every feature (optional, real site) — 30 min

Needs internet. Read [Real sites used in this script](#real-sites-used-in-this-script)
first. Same Chrome test profile; automation stays **Suggest changes** (if a
card appears, click **Not now** unless the step says otherwise). For each step
switch on, look, switch off, and note anything that breaks the layout, hides
the article, misses obvious ads or doesn't come back after Off. If a site shows
a bot check or has changed, skip the step and write "skipped: bot check" (or
what you saw) in the notes.

| # | Do this (optional, real site) | Expected | W | F |
|---|---|---|---|---|
| 11.1 | Open https://en.wikipedia.org/wiki/Dyslexia. Open the popup. | "This page: running"; the site name **en.wikipedia.org** in large text. | [ ] | [ ] |
| 11.2 | https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p: Reading profile **On**, then **Off**. | Text in the reading font; code stays monospace; icons stay icons. Off restores. | [ ] | [ ] |
| 11.3 | Same MDN page: Focus mode **On**, then **Off**. | Side menus hidden, article centred; Off restores. | [ ] | [ ] |
| 11.4 | https://www.gov.uk/help/accessibility-statement: Reading ruler **On**, move the mouse, click in the page, **Alt+Shift+Z**. | The band follows the mouse; Alt+Shift+Z removes it and the popup shows Off. | [ ] | [ ] |
| 11.5 | https://www.gov.uk/help/accessibility-statement and https://www.nhs.uk/conditions/dyslexia/ with **Low-vision mode** at 150 % and 200 %. | The sites switch to their narrow layout; **no sideways scrolling** (this broke before M7). Off: original size. | [ ] | [ ] |
| 11.6 | GOV.UK page: Migraine-friendly mode **On**, then **Off**. | Dim warm colours, no bright white; Off restores. | [ ] | [ ] |
| 11.7 | https://github.com/microsoft/TypeScript: Reader view **On**, then **Esc**. | The README text in the cream reader dialog; Esc closes it. | [ ] | [ ] |
| 11.8 | https://www.reddit.com/r/dyslexia/: Reader view **On**. | No dialog; the popup says "No article found on this page." (a list of posts is not an article). | [ ] | [ ] |
| 11.9 | Dashboard → **Reset what AdaptLens learned…** → **Yes, reset**. Open https://en.wikipedia.org/wiki/Dyslexia, click once in the text and wait up to 60 s. | A suggestion card "Try …? It gives …." with a "Why: …" line and **Don't suggest this on sites like this**. Click **Not now**. | [ ] | [ ] |
| 11.10 | https://www.w3.org/WAI/fundamentals/accessibility-intro/: select a few words → **Highlight**; reload. Then popup → **Flag a problem on this page** → click a paragraph → **Text is too small** → **Save flag**. | The highlight comes back after the reload; dashboard → Flagged problems lists "www.w3.org (1)". Delete both from the dashboard. | [ ] | [ ] |
| 11.11 | https://www.nhs.uk/conditions/dyslexia/: select the first paragraph, **Alt+Shift+R**. | Read aloud with the card and the moving sentence highlight. **Esc** stops it. | [ ] | [ ] |
| 11.12 | https://en.wikipedia.org/wiki/Dyslexia: look at the right edge. Click in the page margin, **Ctrl+Home**, **Tab** to a mark, **Enter**. | Marks beside the denser sections; Enter scrolls there. | [ ] | [ ] |
| 11.13 | Wikipedia Dyslexia: double-click **phonological**, **Alt+Shift+E**, then **Explain more** (needs Gemini Nano). | A WordNet definition, then an explanation of the word in this paragraph. Without Gemini Nano: one line saying why "Explain more" can't run here. | [ ] | [ ] |
| 11.14 | https://fr.wikipedia.org/wiki/Dyslexie: double-click a French word, **Alt+Shift+E**. | "Explain more works in English on this device." and a **Read aloud** button; no AI answer is tried. **Esc**. | [ ] | [ ] |
| 11.15 | Wikipedia Dyslexia: **Alt+Shift+K**, `this is too cluttered`, Enter; then Alt+Shift+K, `undo that`, Enter. | Focus mode or reader view, "because you asked"; then "Undid …". | [ ] | [ ] |
| 11.16 | Dashboard → Appearance → **Reading Room**, **Dark**. On Wikipedia, hover a mark and press Alt+Shift+K. | The mark's card and the command box are dark with green accents; Wikipedia itself is unchanged. **Esc**; set back to **Ink & Teal**, **Light**. | [ ] | [ ] |
| 11.17 | Wikipedia Dyslexia: Alt+Shift+K → `start studying` → `Read the causes section, 15 min` → **Start**. Scroll to about half-way, wait 10 s, then **Done** → **End session**. Reload the page (it opens at the top). | The countdown says "Task: Read the causes section". After the reload: "Continue where you left off?" → **Continue** scrolls back to about half-way. | [ ] | [ ] |
| 11.18 | https://www.rfc-editor.org/rfc/rfc2616.txt: Reading profile **On**, **Off**. Then open https://upload.wikimedia.org/wikipedia/commons/0/02/SVG_logo.svg. | The text file gets the reading font; the SVG is left alone (no badge, no AdaptLens console lines). | [ ] | [ ] |

Notes:

---

## Phase 12 — Dashboard (M6) — 10 min

Popup → **Open dashboard**.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 12.0 | Look at the side menu on the left. | Reading needs, How much it may do, Appearance, What it learned, Never offered, Remembered choices, Paused sites, What it did and why, Highlights and notes, Study sessions, Flagged problems, Labelled data, On-device AI, Your data, About. | [ ] | [ ] |
| 12.1 | Read "What AdaptLens has learned". | Tables per kind of site and level, e.g. "Sites like this, when reading seemed hard", with Kept / Undone / Chance you keep it (bar + percent). The test history from phase 9 shows (e.g. 30 kept). | [ ] | [x ] |
| 12.2 | Read "What AdaptLens did and why". | Newest first, each with date and time, e.g. "localhost: Turned on by itself easier-to-read text because …", "You blocked reader view", "You undid the reading ruler", "You said "Not now" to …", "Suggested … because this page looks hard to read". Site **name only** (no full addresses). | [ ] | [ x] |
| 12.3 | "Never offered": "Reader view on sites like this" (from 9.6). Click **Unblock**. | It disappears ("Nothing blocked."). | [ ] | [x ] |
| 12.4 | "Your remembered choices": click **Forget** on the reading profile. | It disappears. | [ ] | [ x] |
| 12.5 | Screen reader on the dashboard, then off. | Headings in order; tables have captions and column headers; buttons say what they act on (e.g. "Forget choice for Low-vision mode"). | [ ] | [x ] |
| 12.6 | "Paused sites": **Resume** next to localhost. | It disappears ("None…"); localhost tabs get the feature panel back; badge empty. | [ ] | [x ] |
| 12.7 | "Labelled reading data" → **Export JSON**. | `adaptlens-labels-YYYY-MM-DD.json` downloads with 2 samples, 14 `featureNames`, hostname only, no page text. | [ ] | [ x] |
| 12.8 | Read the **Export** line above the buttons, then click **Export all my data**. Open the file in a text editor. | The line lists: settings and reading needs, the adaptations that are on, what it learned, the activity log, highlights and notes, flagged problems, study tasks and reading positions, the theme, read-aloud settings, feature switches, labelled examples, recent actions and confirmed phrases. The file is `adaptlens-data-YYYY-MM-DD.json`. Under `data`: `activity`, `adaptations`, `annotations`, `commands`, `featureFlags`, `labels`, `readAloud`, `settings` (with `theme` and `colourMode`), `study`, `userModel`. Page addresses appear only in `annotations` (needed to show highlights again); reading positions in `study` keep a scrambled form of the address. | [ ] | [ x] |
| 12.9 | **Reset what AdaptLens learned…** → **Cancel**. | Nothing changes; the tables are still there. | [ ] | [ x] |
| 12.10 | **Reset what AdaptLens learned…** → **Yes, reset**. | "Nothing learned yet…", activity "Nothing yet.", remembered choices "None yet". Automation level still **Suggest changes**; labelled data still 2. | [ ] | [x ] |
| 12.11 | **Delete answers…** → **Delete** (labelled data). | Count 0. | [ ] | [x ] |
| 12.12 | Open the dense article in another tab and switch Focus mode **On** (popup). Back on the dashboard: **Delete everything…** → **Yes, delete everything**. | The dashboard turns into onboarding step 1. The article tab is back to normal at once (console check `null`, panel gone). Popup: "Not set up yet." | [ ] | [ x] |
| 12.13 | In the side menu, click **Paused sites**, then scroll slowly down to the bottom. | The link of the section you are in is teal and bold with a teal bar (hover only shows a grey bar); it moves as you scroll and ends on **About** at the bottom. | [ ] | [ ] |

> **State after phase 12:** AdaptLens is **not set up** (all data deleted).

---

## Phase 13 — Release build (5 min)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 13.1 | Terminal 1: `npm run build`. `chrome://extensions` → **Remove** AdaptLens → **Load unpacked** `dist`. Go through onboarding (Turn on → Next → Next). | Popup title without "(dev build)". | [ ] | [ x] |
| 13.2 | Popup → Focus mode → Timed session menu; Research tools → Ask every. | No "1 minute" option; no "10 seconds" option. | [ ] | [ x] |
| 13.3 | Open the dense article, F12 → Network, use AdaptLens for a minute (switch something on and off). | No requests from AdaptLens; fonts load only from `chrome-extension://`. | [ ] | [x ] |

---

## Phase 14 — Hardening (M7) — 20 min

Uses the release build from phase 13. Keep `npm run samples` running.
**Change now:** Popup → Research tools → **Show the feature panel on pages**
on; automation **Only when I ask**.

### 14A AdaptLens reloaded while pages are open

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14.1 | Open the cluttered page. Popup → Focus mode **On** and Low-vision mode **On** (150 %). F12 → Console. | Both applied; page at 150 %; panel visible. | [ ] | [ ] |
| 14.2 | Go to `chrome://extensions`, click AdaptLens's **reload** icon. Switch back to the cluttered tab and wait up to 10 s. | The page returns to normal by itself (colours, sidebars, panel gone). Console: one grey info line "AdaptLens was updated or removed: this page has been restored. Reload it to use AdaptLens again." **No red errors**. | [ ] | [ ] |
| 14.3 | Open http://localhost:5500/ in a new tab (this wakes AdaptLens's background). Look at the cluttered tab again. | Its zoom is back to 100 % (no magnifier in the address bar). | [ ] | [ ] |
| 14.4 | Reload the cluttered tab. | Focus mode and low-vision come back (they are saved for all tabs); page at 150 % again. | [ ] | [ ] |
| 14.5 | Low-vision **Off**, Focus mode **Off**. | Normal page, 100 %. | [ ] | [ ] |

### 14B Your own zoom is respected

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14.6 | On the dense article press Ctrl + `+` once (110 %). Then Low-vision **On** (150 %). | Page at 150 %. | [ ] | [ ] |
| 14.7 | Wait 10 s; look at the panel's `zoomChanges` row. | It counts only your own Ctrl + (1, or 0 once a minute has passed), **not** AdaptLens's zoom. | [ ] | [ ] |
| 14.8 | Low-vision **Off**. | Back to **110 %** (your zoom), not 100 %. Press Ctrl + 0. | [ ] | [ ] |
| 14.9 | Open the cluttered page in a second tab. Low-vision **On** (both tabs go to 150 %). In the cluttered tab press Ctrl + `+`, then switch to the dense article tab. | The dense article is still 150 %: each tab's zoom is its own. Low-vision **Off**; both tabs back to 100 %. | [ ] | [ ] |

### 14C Unusual files

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14.10 | Open http://localhost:5500/logo.svg, F12 → Console. | The image shows as normal. No AdaptLens lines in the console; no badge. | [ ] | [ ] |
| 14.11 | Open http://localhost:5500/notes.txt. Reading profile **On**, then **Off**. | Console "AdaptLens active"; the text gets the reading font and spacing; Off restores it. | [ ] | [ ] |

### 14D Corrupted data

Open the **service worker console** (`chrome://extensions` → AdaptLens →
"service worker") and paste:

```js
// Deliberately broken data: wrong types, unknown values, NaN counts.
await chrome.storage.local.set({
  settings: { consented: true, automationLevel: 'reckless', pausedSites: 'everywhere', debugPanel: true },
  userModel: { version: 2, traits: 'all', preferences: { 'other/maybe': { 'focus-mode': { kept: 'NaN', undone: -5 } } }, blocked: 7 },
  adaptations: { 'reading-ruler': 'on', teleport: {} },
  activity: 'lots',
});
'broken'
```

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14.12 | Reload the dense article and use it for 30 s. | The page works; no red errors; the tab never freezes. The panel's Decision row shows normal reasons (the unknown level is treated as **Suggest changes**, so a card may appear: click **Not now**). | [ ] | [ ] |
| 14.13 | Open the popup. | Opens normally; **Suggest changes** selected; no adaptation shown as On. | [ ] | [ ] |
| 14.14 | Open the dashboard. | Every section renders; "Nothing learned yet" or a sensible table; no blank page. | [ ] | [ ] |
| 14.15 | Clean up: dashboard → **Delete everything…** → **Yes, delete everything**, then go through onboarding again (Turn on → Next → Next). | Back to a clean, set-up state. | [ ] | [ ] |

### 14E Real-site breakage check (automated, needs internet, ~4 min)

Terminal 1 (it starts its own test browser and makes a development build;
run `npm run build` again afterwards if you continue testing the release build):

```powershell
npm run check:sites
```

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14.16 | Run it, then open `docs/breakage-report.md`. | One row per site (13). Each adaptation ✓, or ✗ with a reason. Reader view "no article (declined)" is fine on pages without an article. The SVG row says "left alone (by design)". "Page analysis" is well under 100 ms. "Errors": none. | [ ] | [ ] |
| 14.17 | For any ✗: open that site in your Chrome and try the adaptation by hand. | Note whether it's a real problem (layout broken, text hidden) or the site changing itself / blocking test browsers. Add it to the notes table. | [ ] | [ ] |

> **State after phase 14:** set up (release build), nothing on, automation
> **Suggest changes**.

---

## Phase 14b — Notes, highlights and flagged problems (M8) — 15 min

Release or dev build, set up, automation **Only when I ask**, nothing on. Use
the dense article.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14b.1 | With the mouse, select a few words in the first paragraph. | A small toolbar appears just above them: **Highlight**, **Add note**. | [ ] | [ ] |
| 14b.2 | Click **Highlight**. | The words get a yellow background; the selection goes away. | [ ] | [ ] |
| 14b.3 | Reload the page. | The same words are yellow again. | [ ] | [ ] |
| 14b.4 | Click on the yellow words. | A card bottom-right: "Add a note", the words in a quote, a note box (already focused), four colour circles, **Save**, **Delete highlight**, **Close**. | [ ] | [ ] |
| 14b.5 | Type a note, click the green circle, **Save**. | The words turn green with a wavy teal underline (= has a note). | [ ] | [ ] |
| 14b.6 | Keyboard: select other words with Shift+arrow keys (or the mouse), then press **Alt+Shift+H**. | They are highlighted without using the toolbar. | [ ] | [ ] |
| 14b.7 | Open the popup. | "Notes and problems": "On this page: 2 highlights, 0 flagged problems." | [ ] | [ ] |
| 14b.8 | Popup → **Flag a problem on this page**. Move the mouse over the page. | The popup closes; a card bottom-right "Flag a problem"; a teal outline follows the mouse around page parts. | [ ] | [ ] |
| 14b.9 | Click a paragraph. | The outline stays on it; the card asks "What's the problem here?" with the paragraph's first words and 7 choices. | [ ] | [ ] |
| 14b.10 | Choose **Text is too small**, type a comment, **Save flag**. | Card closes. | [ ] | [ ] |
| 14b.11 | Flag again, but this time press **Esc** before choosing. | Picker closes; nothing saved (popup still says 1 flagged problem). | [ ] | [ ] |
| 14b.12 | Keyboard flagging: Flag a problem → press the **Tab key** until a link has the outline → **Enter**. | The link is chosen (it is **not** opened). Choose any problem, **Save flag**. | [ ] | [ ] |
| 14b.13 | Open the dashboard → **Highlights and notes**. | The page's title as a link, both highlights with their colour and your note under the green one. | [ ] | [ ] |
| 14b.14 | Dashboard → **Flagged problems**. | "127.0.0.1 (2)" (or localhost) with both flags, what was flagged and your comment. | [ ] | [ ] |
| 14b.15 | **Delete** one highlight on the dashboard, then look at the article tab. | It disappears from the page by itself. | [ ] | [ ] |
| 14b.16 | Popup → untick **Show the Highlight button when I select text**, select text. | No toolbar. Alt+Shift+H still works. Tick it again. | [ ] | [ ] |
| 14b.17 | Pause the site (popup), look, then Resume. | Highlights vanish while paused and come back. | [ ] | [ ] |
| 14b.18 | Console check while highlights show: F12 → Elements, look at the highlighted paragraph. | Its HTML has **no** `<mark>` or extra elements: Chrome paints the highlight. | [ ] | [ ] |

| 14b.19 | Narrator on (Ctrl+Win+Enter). Click a highlight so the note card opens. Narrator off. | Narrator reads the card ("Add a note", the quoted words) and the note box's label; focus is in the note box. | [ ] | [ ] |
| 14b.20 | Narrator on. Popup → **Flag a problem on this page**, Tab to a link, **Enter**. Narrator off. | Narrator reads the "Flag a problem" card, then "What's the problem here?" and the choices. **Esc**. | [ ] | [ ] |

> **State after phase 14b:** some highlights and flags saved (harmless; Delete everything removes them).

---

## Phase 14c — Read aloud (M8.5) — 15 min

Uses the build from phase 13 (or `npm run build:dev`; reload AdaptLens on
`chrome://extensions` after building). Keep `npm run samples` running.
Automation **Only when I ask**. Turn your speakers on.

**Alt+Shift+R** means hold Alt and Shift and press R.

**Before you start, check your voices.** Windows Settings → Time & language →
Speech → *Manage voices*. At least one voice must be installed (Windows usually
has "Microsoft David/Zira" for English). AdaptLens only uses these on-device
voices; the "Google …" voices Chrome also offers send text to Google and are
never used.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 14c.0 | Open the dense article. Select a sentence with the mouse. | The toolbar shows **Highlight**, **Add note**, **Read aloud**. Click **Read aloud**: the sentence is read, the toolbar goes away and does not come back. Press **Esc**. | [ ] | [ ] |
| 14c.1 | Select the first two paragraphs with the mouse. Press **Alt+Shift+R**. | Reading starts within a second. A **Read aloud** card appears bottom-right: "Sentence 1 of N", Back / Pause / Next / Stop, Speed, Pitch, Voice, **Try voice**. The sentence being read has a light teal background with a teal underline; the rest of the selection does not. | [ ] | [ ] |
| 14c.2 | Listen to two sentences. | The highlight moves to each sentence as it is read. Long sentences are read in a few parts at commas; no part is cut off mid-word. If the sentence is below the window, the page scrolls to it. | [ ] | [ ] |
| 14c.3 | Open the **Voice** list. | Only voices installed on this computer, under language headings, e.g. "English (United States)" → "Microsoft Zira". The page's language comes first. **No "Google …" voices.** | [ ] | [ ] |
| 14c.4 | Choose another voice, then Speed **1.5×**, then Pitch **Lower (−25 %)**. | Each change applies at once: the current sentence is read again with the new voice / speed / pitch. | [ ] | [ ] |
| 14c.4a | Click **Try voice**. Then click **Play**. | Reading pauses (button says **Play**) and a short sample plays: "Hello, I am …". Play goes back to the sentence you were on. | [ ] | [ ] |
| 14c.5 | Click **Pause**, wait 3 s, click **Play**. | Pause stops speech; the button says **Play**; the highlight stays. Play reads the paused sentence again from its start. | [ ] | [ ] |
| 14c.6 | Click **Next**, then **Back**. | Moves one sentence forward / back; the highlight follows. | [ ] | [ ] |
| 14c.7 | Press **Esc** (click on the page first if focus is elsewhere). | Speech stops at once; the card and the highlight disappear. The page looks exactly as before (text unchanged, nothing left behind). | [ ] | [ ] |
| 14c.8 | Reload the page, select a sentence, press **Alt+Shift+R**. | The voice, 1.5× speed and lower pitch from 14c.4 are remembered. | [ ] | [ ] |
| 14c.9 | Keyboard: while it reads, click elsewhere on the page so nothing is selected, then press **Alt+Shift+R**. Press Tab a few times, then Enter on **Pause**, then **Stop**. | Alt+Shift+R moves focus to **Pause** in the card (focus ring visible). Every control works with Tab, Enter and the arrow keys (lists). Stop closes the card. | [ ] | [ ] |
| 14c.10 | Screen reader on. Start reading, then Pause and Stop with the keyboard. | The card is announced as "AdaptLens read aloud". "Paused" and "Stopped" are announced; the sentence counter is **not** announced on every sentence (it would talk over the voice). Turn the screen reader off. | [ ] | [ ] |
| 14c.11 | Popup → Reader view **On**. In the reader's top bar, click **Read aloud**. | The article is read from its title. The highlight shows inside reader view. | [ ] | [ ] |
| 14c.12 | Select one paragraph in reader view and press **Alt+Shift+R**. | Reading restarts from the selected paragraph. | [ ] | [ ] |
| 14c.13 | While it reads in reader view, press **Alt+Shift+R**, Tab through the card to its last control and press Tab again. | Alt+Shift+R reaches the card; Tab after the last control goes back into reader view (it is a modal dialog). | [ ] | [ ] |
| 14c.14 | Press **Esc** once, then **Esc** again. | First Esc stops reading (card gone, reader view still open). Second Esc closes reader view. | [ ] | [ ] |
| 14c.15 | Start reading again in reader view, then click **Close reader view**. | Speech stops with it; no card left. | [ ] | [ ] |
| 14c.16 | Popup → **Pause on localhost**. Select text and press **Alt+Shift+R**. Then resume. | Nothing happens while paused (no card, no speech). | [ ] | [ ] |
| 14c.17 | Start reading, then go to another page in the same tab. | Speech stops when you leave the page. | [ ] | [ ] |
| 14c.18 | *(Only if you can test it)* On a computer, or a second Chrome profile on Windows, where all Windows voices are removed: select text, **Alt+Shift+R**. | A card says read aloud needs a voice installed on this computer and that AdaptLens never sends text to an online voice, with where to add one. Nothing is spoken. **OK** closes it. | [ ] | [ ] |
| 14c.19 | Service worker console (phase 14D) → `chrome.storage.local.get('readAloud')`. | `{ readAloud: { rate: 1.5, pitch: 0.75, voiceURI: "…" } }`. Nothing else was stored about what you read. | [ ] | [ ] |

> **State after phase 14c:** nothing on, not paused, automation **Only when I
> ask**.

---

## Demo phase — guardrails and final checks (before the 22 Dec presentation)

Uses a fresh release build (`npm run build`, then reload AdaptLens on
`chrome://extensions`). Keep `npm run samples` running. Automation **Only when
I ask**, nothing on.

### D1 Feature switches (Developer section)

The Developer section is hidden from normal users. To open it, open the
dashboard (popup → **Open dashboard**), click the address bar, add
`#developer` to the end of the address and press Enter.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| D1.1 | Open the dashboard normally and scroll to the end. | The last section is **About**. There is no Developer section and no link to it in the section menu. | [ ] | [ ] |
| D1.2 | Add `#developer` to the dashboard address and press Enter. | A **Developer** section appears at the end: "Every feature is on. This is also the demo profile: every feature tested solid.", the buttons **Use the demo profile** and **Turn every feature on**, and a table of 16 features (a tick box, its name, what it does, and "Solid"). | [ ] | [ ] |
| D1.3 | Open the dense article in another browser tab. Popup → Reading ruler **On**. Back on the dashboard, untick **Reading ruler**. | The ruler disappears from the article at once. The line at the top of the section says "Custom: some features are switched off." | [ ] | [ ] |
| D1.4 | Open the popup on the article. | Reading ruler is not in the list at all. | [ ] | [ ] |
| D1.5 | Tick **Reading ruler** again. | The ruler comes back on the article by itself (it was still switched on for all tabs). | [ ] | [ ] |
| D1.6 | Untick **Flag a problem** and **Highlights and notes**. Open the popup on the article. | The "Notes and problems" box is gone. Selecting text on the page shows no toolbar. Your saved highlights are not drawn, but the dashboard still lists them. | [ ] | [ ] |
| D1.7 | Click **Use the demo profile**. | Only the features marked "Solid" are ticked. Today every feature is Solid, so every box is ticked and the line says "Every feature is on. This is also the demo profile…". | [ ] | [ ] |
| D1.8 | Click **Turn every feature on**. | Every box is ticked; the line says "Every feature is on." | [ ] | [ ] |

> **State after D1:** every feature on (or the demo profile, if you are about
> to present), nothing else changed.

### D2 Calm failure messages

Real failures are hard to cause by hand, so the automated tests cover them
(`tests/unit/guard.test.ts`: a failing apply is undone, a failing button closes
its card, speech stops). By hand, check the messages people can meet:

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| D2.1 | Open http://localhost:5500/ (the list of sample pages). Popup → Reader view **On**. | Nothing opens on the page. The popup shows one plain line: "No article found on this page." No error card, no grey overlay left on the page. | [ ] | [ ] |
| D2.2 | Use AdaptLens normally for a minute on the dense article (switch two adaptations on and off, highlight a word, read a sentence aloud). | No "Couldn't do that on this page." card appears. If one does, write down what you did just before it in the notes table. | [ ] | [ ] |

### D3 Waiting and cancelling

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| D3.1 | On the dense article, select a paragraph, press **Alt+Shift+R** and straight away **Esc**. Wait 3 seconds. | Nothing is read and no Read aloud card appears afterwards. (If reading had already started, Esc stops it and the card goes, as in 14c.7.) | [ ] | [ ] |
| D3.2 | Open the popup on the dense article, switch Reading profile on and off. | Each click answers at once. You never see a spinner or a "Loading…" that stays. | [ ] | [ ] |
| D3.3 | Dashboard → **Export all my data**. | A file is saved within a second and the line under the buttons says "Exported all your data." | [ ] | [ ] |

### D4 Restore this page (the panic button)

**Alt+Shift+Z** means hold Alt and Shift and press Z.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| D4.1 | On the dense article, switch on Reading profile, Focus mode, Reading ruler and Low-vision mode in the popup. Highlight a few words (select, Alt+Shift+H). Select a paragraph and press **Alt+Shift+R** so it is being read aloud. | The page is magnified and changed; the words are highlighted; speech is playing with the Read aloud card bottom-right. | [ ] | [ ] |
| D4.2 | Click once on the page text, then press **Alt+Shift+Z**. | At once: speech stops, the Read aloud card and every other AdaptLens card disappear, the highlight is gone, the page is back to its normal size and look. Console check (see "Words used") prints `null`. | [ ] | [ ] |
| D4.3 | Open the popup. | Every adaptation shows **Off**. | [ ] | [ ] |
| D4.4 | Open the dashboard → Highlights and notes. | Your highlight is still listed (restoring hides it on the page, it does not delete it). Reload the article: the highlight is drawn again. | [ ] | [ ] |
| D4.5 | On the article, switch Reader view **On** and Reading ruler **On** in the popup. In the popup, click **Restore this page**. | Reader view closes, the ruler goes, and the popup says "Page restored. Every adaptation is off and AdaptLens cards are closed." Both toggles show **Off**. | [ ] | [ ] |
| D4.6 | Keyboard only: open the popup with the keyboard (Alt+Shift+A is for page cards, so click the AdaptLens icon once), press **Tab** until **Restore this page** has the focus ring, press **Enter**. | Same result as D4.5. Screen reader (if on) announces "Page restored…". | [ ] | [ ] |
| D4.7 | Switch Reading ruler **On** again. | It works as before: restoring did not switch AdaptLens off. | [ ] | [ ] |

### D5 Final checks on the presenting laptop (Monday)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| D5.1 | Fresh install: delete `dist/`, run `npm run build`, create a new Chrome profile, load `dist/` as an unpacked extension. | Onboarding opens by itself; consent works; the popup says "Active". | [ ] | [ ] |
| D5.2 | On the presenting laptop, set its real screen resolution and Windows scaling (Settings → System → Display), Chrome zoom 100 %. Open the popup, the dashboard and the dense article. | Nothing is cut off or overlapping; cards stay inside the window; the popup has no sideways scroll bar. | [ ] | [ ] |
| D5.3 | Windows light mode, then dark mode (Settings → Personalisation → Colours). Repeat D5.2 quickly. | Every surface is readable in both. | [ ] | [ ] |
| D5.4 | Run the demo script with the keyboard only (no mouse). | Every scene can be done; the focus ring is always visible. | [ ] | [ ] |
| D5.5 | Narrator on (Ctrl+Win+Enter) for one step: accept a suggestion with the keyboard. | The suggestion and the toast are announced. Narrator off. | [ ] | [ ] |
| D5.6 | Dashboard#developer → **Use the demo profile**. Press **Alt+Shift+Z** on the article. | Only solid features are on; the page is clean and ready. | [ ] | [ ] |



## Phase A — Hard-parts map (feature A) — 10 min

Uses a fresh build (`npm run build`, reload AdaptLens on `chrome://extensions`),
`npm run samples` running, automation **Only when I ask**, nothing on, feature
panel off. Browser window about 1100 × 750 (not full screen on a large
monitor, so the pages scroll).

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| A.1 | Open the dense article. Wait 2 seconds. | At the right edge, just left of the scroll bar, there are **3 thin, pale teal lines** (marks). The ends of the text lines beside them are still readable. Nothing else on the page changed. | [ ] | [ ] |
| A.2 | Hover the second mark. | The mark gets wider and full teal. A small card appears to its left: "Hard part 2 of 3" and the reason, e.g. "Long sentences and long words". Moving the pointer away hides the card and the mark goes thin again. | [ ] | [ ] |
| A.2a | Double-click the last word of a text line right beside a mark, in the gap between two marks. | The word is selected as usual: the rail does not get in the way of the page. | [ ] | [ ] |
| A.3 | Scroll to the top. Click the **third** mark. | The page scrolls so that paragraph sits near the top of the window; it is tinted light teal for about a second and a half, then the tint goes. | [ ] | [ ] |
| A.4 | Keyboard only: click once on the page's empty margin, press **Ctrl+Home**, then **Tab**. | The first mark widens, gets a teal focus ring and its card shows the reason. **Tab** again moves to the second mark. **Esc** hides the card; the focus ring stays. | [ ] | [ ] |
| A.5 | With the second mark focused, press **Enter**. | The page scrolls to that part. The focus ring stays on the mark, so **Tab** goes straight to the next one. | [ ] | [ ] |
| A.6 | Narrator on (Ctrl+Win+Enter). Tab to a mark, press Enter. Narrator off. | Narrator says something like "Hard part 1 of 3: long sentences and long words. Go to it, button", and after Enter "Moved to hard part 1 of 3…". | [ ] | [ ] |
| A.7 | Open http://localhost:5500/long-article.html (the long guide). | Several marks along the rail, spread over the page; the plain sections have none. | [ ] | [ ] |
| A.8 | Click the first mark and leave the page still for about 10 seconds. | That mark turns **grey** (read). The others stay teal. Hovering the grey one still shows its reason. | [ ] | [ ] |
| A.9 | Popup → Research tools → **Show the feature panel on pages** on. | The panel (top right) has a **Hard parts** list with the same parts. Clicking one scrolls there. Panel off again. | [ ] | [ ] |
| A.10 | Popup → Focus mode **On**, then **Off**. | The marks move a little if the layout changed, and are still beside their paragraphs. | [ ] | [ ] |
| A.11 | Open http://localhost:5500/ (the list of samples). | No rail at all (no hard parts on this page). | [ ] | [ ] |
| A.12 | On the dense article press **Alt+Shift+Z**. | The rail disappears with everything else. Reload: it comes back. | [ ] | [ ] |
| A.13 | Dashboard → address ending `#developer` → untick **Hard-parts map**. Look at the dense article. Tick it again. | The rail disappears at once and comes back when ticked. | [ ] | [ ] |

**Early help before a hard part** (needs the suggestions on):

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| A.14 | Dashboard → **Reset what AdaptLens learned**. Popup → **Suggest changes**. Open the long guide, stay at the very top and wait about 40 seconds without scrolling. | After about 35 seconds a suggestion card appears bottom-right (a new user's offers wait until the page has been open 30 s). Its "Why" line says **"A hard part is coming up (…)"**. | [ ] | [ ] |
| A.15 | Click **Not now**. Open the dashboard → "What AdaptLens did and why". | The latest lines say AdaptLens suggested it because a hard part was coming up, and that you dismissed it. | [ ] | [ ] |
| A.16 | Popup → **Make changes for me**. Reload the long guide, wait 30 seconds at the top. | Nothing is ever switched on by itself because of a hard part ahead: at most a suggestion card appears. Popup back to **Only when I ask**. | [ ] | [ ] |

**On-device AI status (feature B, step 0)** — in your normal Chrome, not Playwright:

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| A.17 | Load the fresh build in Chrome. Dashboard → **On-device AI** (section menu). | One **Status** line, never stuck on "Checking…". On a laptop that already has Gemini Nano it says "Ready. Gemini Nano runs on this device…". Write the status you see in the notes table. | [ ] | [ ] |
| A.18 | Only if it says the model has not been downloaded yet: click **Download the model**. | "Downloading: …%" counts up (Chrome downloads it once, a few GB); at the end the status says "Ready". | [ ] | [ ] |
| A.19 | Open `chrome://on-device-internals` in a new tab. | The **Model status** tab shows the model ready (a version number and no error). | [ ] | [ ] |

> **State after phase A:** automation **Only when I ask**, feature panel off,
> nothing on, every feature ticked in the Developer section.

---

## Phase B — Explain this (feature B) — 15 min

Same setup as phase A, in your normal Chrome (it has Gemini Nano). Open the
dense article and **wait 5 seconds** before the first step (AdaptLens loads
the model in the background).

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| B.1 | Double-click the word **sedimentation** (paragraph 1). | The toolbar shows **Highlight, Add note, Read aloud, Explain**. | [ ] | [ ] |
| B.2 | Click **Explain**. | The toolbar goes; the Explain card opens right under the word, at once. It shows **sedimentation** *noun*, a one-line meaning and "Definition from WordNet 3.1." Below: **Depth** (Simple / Normal / Detailed) and **Explain more**. | [ ] | [ ] |
| B.3 | Click **Explain more**. | A small teal lens appears with "Reading the paragraph…"; its ring draws itself round while it works. Within about a second the line says "Writing…" and the explanation writes itself in above it, word by word. When it is finished the lens and the line go. Under it: "AI-generated, may be wrong." and **Read aloud**, **Copy**, **Save as note**, and a box **Ask a follow-up question**. | [ ] | [ ] |
| B.4 | Click **Simple**. | A new, shorter, plainer explanation is written in its place: at most 2 short sentences (40 words). **Normal** is about 80 words, **Detailed** about 160; none goes past its limit. | [ ] | [ ] |
| B.4a | Double-click **filtration**, then **pathogen**, then **cognition**, each time press **Alt+Shift+E**. | Each one shows a definition from WordNet (all 82,000 words are now included). | [ ] | [ ] |
| B.4b | Windows Settings → Accessibility → Visual effects → **Animation effects off**. Open the card on a sentence. Turn animation effects back on. | No moving lens: only the line "Reading the paragraph…" then "Writing…". | [ ] | [ ] |
| B.5 | Click **Read aloud**. | The explanation is read out; the read-aloud card appears bottom-right. Press **Esc** twice (stop reading, close the card). | [ ] | [ ] |
| B.6 | Select the whole first sentence of paragraph 2 with the mouse, click **Explain**. | No definition (it is a sentence); the explanation starts by itself. | [ ] | [ ] |
| B.7 | In **Ask a follow-up question** type `why does that matter?` and press **Enter**. | Your question appears in bold under the explanation, and the answer is written in below it. | [ ] | [ ] |
| B.8 | Click **Save as note**, then **Close**. Open the dashboard → Highlights and notes. | The button said "Saved as note". The sentence is highlighted blue on the page; the dashboard lists it with a note starting "Explained by Gemini Nano (AI-generated, may be wrong)". | [ ] | [ ] |
| B.9 | Keyboard only: select a word with **Shift+arrow keys** (click at the start of a word first), press **Alt+Shift+E**. | The card opens and has a teal focus ring. **Tab** goes to Close, then the depth (arrow keys change it), then the buttons. **Esc** closes the card and the word is still selected. | [ ] | [ ] |
| B.10 | Popup → Reader view **On**. Select a word inside reader view, press **Alt+Shift+E**, then **Explain more**. | The card opens on top of reader view. Under the answer, **Save as note** is greyed out with "Notes can only be saved on the page itself." Pressing it does nothing. **Esc** closes only the card; reader view stays. Close reader view. | [ ] | [ ] |
| B.11 | Press **Alt+Shift+E** with nothing selected. | One line bottom-right: "Select a word or a passage first, then press Explain." | [ ] | [ ] |
| B.12 | Open the card on a word, then press **Alt+Shift+Z**. | The card closes with everything else. | [ ] | [ ] |
| B.13 | Dashboard `#developer` → untick **Explain this**. Select a word. | No **Explain** button; Alt+Shift+E does nothing. Tick it again. | [ ] | [ ] |
| B.14 | Narrator on. Open the card on a word, click **Explain more**. Narrator off. | Narrator reads the card's title and the word, then says "Explaining…" and "Explanation ready." | [ ] | [ ] |
| B.15 | Dashboard → **About**. Click **WordNet licence**. | The Princeton WordNet 3.1 licence opens in a new view. | [ ] | [ ] |

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| B.17 | Failure paths that cannot be caused by hand: a model that never answers and one that fails. The automated tests check the exact lines: "Gemini Nano didn't start answering within 8 seconds." and "Explain more didn't work this time." (`tests/e2e/explain.spec.ts`). Text that is not English: step 11.14 (optional, real site). | Phase 15 passes. | [ ] | [ ] |

**First use after a while** (cold model). Do this once, right after starting
Chrome:

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| B.16 | Restart Chrome. Open the dense article and **at once** (within 2 s) select a sentence and press **Alt+Shift+E**. | The lens turns with "Loading on-device model…" for up to about 10–15 seconds, then "Reading the paragraph…", then the explanation comes. No error. Write the time you counted in the notes. | [ ] | [ ] |

---

## Phase C — Requests in your own words (feature C) — 10 min

Same setup. Open the **cluttered** sample, click once in the page.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| C.1 | Press **Alt+Shift+K**. | A box "Ask AdaptLens" opens in the middle, with the cursor in it, and a list of 11 actions under it. | [ ] | [ ] |
| C.2 | Press **↓** three times, then **↑** once. Press **Tab**. | A teal outline moves through the list; the cursor stays in the box. Tab does not leave the box. | [ ] | [ ] |
| C.3 | Type `this is too cluttered`, press **Enter**. | The box closes. Focus mode or reader view comes on; the corner card says "… is on for this tab, because you asked: "this is too cluttered"." | [ ] | [ ] |
| C.4 | Click **Undo** on that card. | The page is back as it was. | [ ] | [ ] |
| C.5 | Alt+Shift+K, type `reader view` (exact name), Enter. Then Alt+Shift+K again. | Reader view opens. The list now starts with **Recently used: Reader view**. | [ ] | [ ] |
| C.6 | Type `undo that`, Enter. | Reader view closes; a line says "Undid reader view." | [ ] | [ ] |
| C.7 | Alt+Shift+K, type `hmm`, Enter. | "Did you mean…?" with three guesses and "None of these"; the first is outlined. | [ ] | [ ] |
| C.8 | Press **↓** to "Calmer, dimmer colours", Enter. Dashboard → Export all my data, open the file. | Migraine-friendly mode comes on. The file's `commands.examples` has `"text": "hmm", "intent": "too-bright"`. Popup → Restore this page. | [ ] | [ ] |
| C.9 | Select a sentence, Alt+Shift+K, type `read this to me`, Enter. | That sentence is read aloud. Esc stops it. | [ ] | [ ] |
| C.10 | Double-click a word, Alt+Shift+K, type `explain this`, Enter. | The Explain card opens on that word. | [ ] | [ ] |
| C.11 | Alt+Shift+K, type `make the text bigger`, Enter; then Alt+Shift+K, `restore the page`, Enter. | Low-vision mode comes on, then everything goes off with "Page restored. Every adaptation is off." | [ ] | [ ] |
| C.12 | Alt+Shift+K, then **Esc**. Alt+Shift+K, then click outside the box. | Both times the box closes and the page is unchanged. | [ ] | [ ] |
| C.13 | Dashboard `#developer` → untick **Command box**. Press Alt+Shift+K on the page. | Nothing opens. Tick it again. | [ ] | [ ] |
| C.14 | Narrator on. Alt+Shift+K, press ↓ twice. Narrator off. | Narrator says "Ask AdaptLens, combo box" and reads each highlighted action. | [ ] | [ ] |

| C.15 | Alt+Shift+K, look at the top of the box. | "Ask AdaptLens" with a small grey **Beta** next to it (plain text, no box around it). Dashboard → About says the command box is in beta and understands more ways of asking as phrases are added. | [ ] | [ ] |
| C.16 | Alt+Shift+K, type `the grey text is hard to see`, Enter. Undo. | Low-vision mode comes on, "because you asked". Undo turns it off. | [ ] | [ ] |
| C.17 | Alt+Shift+K, type `set a timer`, Enter. Esc. Then Alt+Shift+K, `timer laga do`, Enter. Esc. Then Alt+Shift+K, `timer ra set kon`, Enter. | Each time the Study session to-do list opens with the cursor in **Add a task**; Esc closes it. | [ ] | [ ] |
| C.18 | Alt+Shift+K, type `Focus mode`, Enter. Alt+Shift+K again and look at the list. Type `focus mode`, Enter. Then turn the reading ruler on the same way and type `ruler off`; then `ruler off` once more. | Focus mode comes on. The list shows **Focus mode (on)**, "On here. Enter turns it off." Typing its name again switches it off: "Focus mode is off." `ruler off` switches the ruler off; the second time: "The reading ruler isn't on here." `focus mode band karo` works the same. | [ ] | [ ] |

## Phase T — Appearance: themes (after C) — 10 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| T.1 | Open the dashboard. Find **Appearance** (also in the left menu). | Three themes, each with a small preview card (Aa, grey text, a coloured "On"): **Ink & Teal** (ticked), Reading Room, Ink Blue. Under them: **Light** (ticked), Dark, Match system. | [ ] | [ ] |
| T.2 | Click **Reading Room**. | The dashboard turns green-accented at once (links, buttons, ticked rows). Nothing else changes. | [ ] | [ ] |
| T.3 | Click **Dark**. Open the popup on a web page. | The dashboard turns dark at once; the popup is dark with green buttons too. | [ ] | [ ] |
| T.4 | On the dense article: hover a hard-parts mark; press Alt+Shift+K; select a word and press Alt+Shift+E. | The mark, its card, the command box and the Explain card are all dark with green accents. The page itself stays as it was. | [ ] | [ ] |
| T.5 | Click **Ink Blue**, then **Light**. Turn on the reading ruler from the popup; look at the toolbar badge. | Everything is light with deep blue accents. The badge is dark blue ("you"); after AdaptLens changes something itself it is blue-ish in the accent colour. | [ ] | [ ] |
| T.6 | Turn on **Migraine-friendly mode** and open the command box. | The page dims; AdaptLens's own cards are dark whatever the theme. Turn migraine mode off. | [ ] | [ ] |
| T.7 | Keyboard only on Appearance: Tab to the themes, use the arrow keys; Tab to Light/Dark. | Arrows move between themes and apply each at once; a clear focus ring is visible in every theme. | [ ] | [ ] |
| T.8 | **Match system**, then Windows Settings → Personalisation → Colours → Dark, and back. | AdaptLens follows Windows. Set Appearance back to **Ink & Teal, Light**. | [ ] | [ ] |
| T.9 | Dashboard → Export all my data; open the file. Then Delete everything, set up again. | The file's `settings` has `"theme"` and `"colourMode"`. After Delete everything the dashboard is Ink & Teal, light. | [ ] | [ ] |
| T.10 | Onboarding (after Delete everything), step 3. | Under "How much should AdaptLens do", "How AdaptLens looks" with the same small picker; choosing a theme changes the onboarding page at once. | [ ] | [ ] |

**Every card in dark.** Appearance → **Ink & Teal**, **Dark** for T.11–T.17;
back to **Light** after T.18. Everything must be easy to read: light text on
dark, a visible focus ring, no white boxes.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| T.11 | Popup on the dense article: Reading profile, Reading ruler and Low-vision mode **On**, look at the popup; **Pause on localhost**, look, **Resume on localhost**; then **Restore this page**. | The popup is dark, its settings rows readable; the "Paused" note and the "Page restored…" line are readable. (The page's own colours come from the adaptations, not from the theme.) | [ ] | [ ] |
| T.12 | Popup → **Suggest changes**; dashboard → reset the learning; reload the dense article and wait for a suggestion; **Turn on**. Then popup → Focus mode **On** → Timed session **15 minutes**. | The suggestion card, the toast and the countdown card are dark with teal accents. Undo; Focus mode **Off**; popup → **Only when I ask**. | [ ] | [ ] |
| T.13 | Reader view **On**. | Reader view keeps its own calm cream reading page (a reading layout, not an AdaptLens card). **Esc**. | [ ] | [ ] |
| T.14 | Select words (the toolbar shows); **Highlight**; click the highlight (note card). Then popup → **Flag a problem on this page**, click a paragraph. | Toolbar, note card and flag card are dark. Highlight colours stay as they are (yellow, green, blue, pink). **Esc**. | [ ] | [ ] |
| T.15 | Select a sentence, **Alt+Shift+R**. | The Read aloud card is dark; the sentence highlight is still easy to see. **Esc**. | [ ] | [ ] |
| T.16 | Long guide: Alt+Shift+K → `start studying`, add a task, **Start**; leave the tab for 20 s and come back; **Done**. Then scroll two-thirds down, wait 10 s and reload. | The to-do list, the countdown, the nudge, the next-task card and "Continue where you left off?" are all dark. Popup → **End session**. | [ ] | [ ] |
| T.17 | Narrator on, still dark: Alt+Shift+K, ↓ twice, **Esc**. Narrator off. | The same announcements as in light (C.14): the theme only changes colours. | [ ] | [ ] |
| T.18 | Repeat T.12 and T.15 quickly in **Ink Blue**, **Dark**. Then set **Ink & Teal**, **Light**. | Blue accents, everything readable. | [ ] | [ ] |

**Phrases to try** (write any that go wrong in the notes, with what happened):
`too much going on`, `I keep losing my place`, `the words are too small`,
`it's too bright`, `make it easier to read`, `go back`.

---

## Phase E — Study sessions (feature E) — 15 min

Setup: release or dev build (E.16 needs the dev build), `npm run samples`
running, every feature on (Developer section), automation **Only when I ask**,
Appearance **Ink & Teal, Light**. Open the **long** sample
(`long-article.html`), click once in the page.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| E.1 | Press **Alt+Shift+K**, type `start studying`, Enter. | A card "Study session" bottom-right: "No tasks yet.", the cursor in "Add a task". | [ ] | [ ] |
| E.2 | Type `Read about soil, 15 min`, Enter. Type `Make notes on section 2`, Enter. | Two tasks in a list, each with a checkbox, Start and Remove: "Read about soil, 15 minutes" and "Make notes on section 2". "Added: …" under the box; the cursor stays in the box. | [ ] | [ ] |
| E.3 | Click **Start** next to "Read about soil". | The list closes. Focus mode is on; the countdown card says "Task: Read about soil", "Focus: 14:59 left", with **Done** and **Stop focus session**. | [ ] | [ ] |
| E.4 | Scroll down a little and read for 10 s. Switch to another tab (Ctrl+Tab) for **20 seconds**, then come back. | Within a few seconds a card above the countdown: "Lost the thread? You were on 'Read about soil'." and "Why: you were away from this tab for a while." Buttons: Back to it, Not now. | [ ] | [ ] |
| E.5 | Scroll far down, then click **Back to it**. | The page scrolls back to the paragraph you were on and tints it for a moment. | [ ] | [ ] |
| E.6 | Click **Done** on the countdown card. | The countdown goes. A card: "Done: Read about soil." "Next: Make notes on section 2?" with Start next (focused) and Not now. | [ ] | [ ] |
| E.7 | Press **Enter**. | The countdown comes back: "Task: Make notes on section 2", about 25 minutes. | [ ] | [ ] |
| E.8 | Switch tabs for 20 s again, come back, click **Not now** on the nudge. Then switch away and back a few more times within 5 minutes. | The nudge closes, and does not come back for at least 5 minutes. | [ ] | [ ] |
| E.9 | Click **Stop focus session**. Open the popup. | The countdown goes. The popup's Study session box says "1 task still to do." with Open my task list and End session. | [ ] | [ ] |
| E.10 | Popup → **End session**. Reload the page, Alt+Shift+K → `start studying`. | The unfinished task is still on the list ("Make notes on section 2"); "Read about soil" is ticked and struck through. | [ ] | [ ] |
| E.11 | Dashboard → **Study sessions**. | The tasks are listed (finished ones struck through); "Clear 1 finished task" removes the done one. | [ ] | [ ] |
| E.12 | On the long sample, scroll to about two-thirds down, wait 10 s, click in the address bar and press Enter (reload from the top). No session needed. | After a second or two, a small card bottom-right: "Continue where you left off?" with "About 60 % down" and the first words. **Continue** takes you there. | [ ] | [ ] |
| E.13 | Keyboard only: open the list, Tab through it, Space on a checkbox, Esc. | Checkbox, Start and Remove for each task, then the box, Add, End session and Close, in order with a clear focus ring; Space ticks the task; Esc closes the card. | [ ] | [ ] |
| E.14 | Narrator on: start a task, and wait at the countdown. | Narrator says "…: timer started, 15 minutes left." once and does not read the time every second. The nudge is read without moving your focus. | [ ] | [ ] |
| E.15 | Failure path: Developer section → untick **Focus mode**. On the long guide, Alt+Shift+K → `start studying` → Enter. Then tick **Focus mode** again. | No list opens; a line bottom-right says "Study sessions use focus mode, which is switched off." | [ ] | [ ] |
| E.16 | Time up (dev build only, the release build has no 1-minute timer): Alt+Shift+K → `start studying` → type `Quick check, 1 min` → Enter → **Start**. Wait one minute. | When the countdown reaches 0: "Time is up on “Quick check”." and "Is it done?" with **Done** (focused) and **Keep it for later**. Click **Keep it for later**: the task stays unticked on the list. | [ ] | [ ] |
| E.17 | Open the list again (Alt+Shift+K → `start studying`). Click **Remove** next to "Quick check". Then press **Enter** in the empty "Add a task" box. Then **End session**. | The task disappears. The empty line is not added; the card says "Type a task first, like "Read chapter 3, 25 min"." | [ ] | [ ] |
| E.18 | Resume card with the keyboard and Narrator: Narrator on, repeat E.12. When "Continue where you left off?" appears, press **Tab** until **Continue** has the focus ring, then **Enter**. Narrator off. | Narrator reads "Continue where you left off?" when the card appears, without moving your focus. Tab reaches Continue and Not now; Enter scrolls there. | [ ] | [ ] |
| E.19 | Failure path: on the long guide stay near the top (less than 15 % down), wait 10 s, reload. On the dense article (a short page) scroll to the bottom, wait 10 s, reload. | No "Continue where you left off?" card either time: a place is only offered from 15 % down, and only on long pages. | [ ] | [ ] |

## Phase 15 — Automated tests (before every commit)

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run test:e2e
```

```powershell
python ml/train.py --selftest
```

| # | Expected | W | F |
|---|---|---|---|
| 15.1 | Typecheck: no output. | [ ] | [ ] |
| 15.2 | Unit tests: 365 passed (38 files). On a busy laptop the reader-view test "declines a page too big to extract quickly" can hit its 5-second limit; run `npx vitest run tests/unit/reader-view.test.ts` alone and it passes. | [ ] | [ ] |
| 15.3 | E2E: 91 passed (it includes the undo check, and after every test the "Restore this page" check). | [ ] | [ ] |
| 15.4 | train.py: "selftest passed". | [ ] | [ ] |
| 15.5 | `python ml/train_intents.py --selftest` (needs scikit-learn, `pip install -r ml/requirements.txt`): "selftest passed". | [ ] | [ ] |
| 15.6 | Before the demo only: `npx playwright test -c playwright.demo.config.ts` (after `npm run build`): 9 passed, with "Act 1: suggestion after" 10–16 s and "Act 2" / "Act 3: applied by itself after" about 10 s. | [ ] | [ ] |
| 15.7 | Before the demo only, needs internet: `npx playwright test -c playwright.demo-sites.config.ts`: 4 passed (Wikipedia and the Guardian: hard-part marks, reader view suggested, focus mode from the command box, reader view with the article; act 2 on Wikipedia and act 3 on the Guardian applied by themselves). | [ ] | [ ] |

What they cover:
- `npm test` (Vitest + jsdom): storage, messages, every adaptation's
  apply/undo on every sample, SPA observer, shared adaptations, focus timing,
  M3 signals and labelling, M4 classifier/rules/smoothing/categories, M5 bandit
  (sampling, learning a simulated user, cold start), every controller rule,
  explanations, tab-only adaptations, M6 badge, activity log, reset, export,
  delete, M7 sanitising of corrupted storage, the sampler's bad-input guard,
  message/option checks, HTML-only guard, fail-safe, adaptive analysis
  interval, browser-zoom remember/restore/release.
- `npm run test:e2e` (Playwright with the real extension): consent, every
  adaptation from the popup, SPA, cross-tab, feature panel, labelling export,
  undo exactness, suggestion → accept → toast → Undo learned, blocking,
  automation levels, automatic change with explanation, pause/resume, popup
  Undo, badge colour, onboarding steps, dashboard view/unblock/forget/resume,
  export, reset, delete everything, the dashboard side menu marking the current
  section, M7 browser zoom (and not counted as the reader zooming), bad option
  values, corrupted storage, text and SVG files, extension reload restoring open
  pages.
- M8: anchoring highlights again (context, repeated words, changed pages), flag selectors, sanitising annotations;
  E2E highlight → reload → note → dashboard delete, flag pick/Esc/dashboard, pause, toolbar setting.
- M8.5 read aloud: sentence splitting, local voices only, the no-voice card, pause/next/back, reader view, Esc.
- Feature A: paragraph scoring, which paragraphs are marked, joining neighbours, the rail's names and tooltip,
  the controller's "hard part ahead" rules (suggest only, never apply); E2E marks → scroll, keyboard, long page
  under 30 ms with no long task, "read", the panel list, no rail without hard parts, flag off, Restore, and an
  early suggestion with its reason.
- Feature B: WordNet lookup, depth word limits, the English check, the prompt; E2E definition, Explain more with a
  stand-in model, follow-up question, Save as note, reader view, nothing selected, model unavailable, the
  8-second and failure messages, flag off.
- Feature C: the intent classifier against scikit-learn's numbers, requests through the bandit (prior, learning per
  request, blocked, already on) and the controller (any level, paused), the action list, storage sanitising; E2E
  combobox keyboard, type → intent → adaptation → Undo learned, exact action and recent first, "undo", "Did you
  mean…?" stored, "None of these", restore, explain via the box, flag off.
- Themes: every text and border colour pair meets its contrast minimum in all 3 themes × light and dark, no
  hard-coded colours outside the allowed files, settings sanitising; E2E a theme applies at once to the
  dashboard and the page cards, export carries it, Delete everything resets it, migraine mode keeps cards dark.
- Feature E (study sessions): drift score, the nudge decision ("Not now" makes nudges rarer), task lines with
  times, next task, timer announcements, storage sanitising; E2E command box → task timer → drift nudge → Back to
  it → Done → next task; popup start, Not now, Stop keeps the task, export, Delete everything; resume reading after
  a reload.
- `npm run check:sites` (phase 14E): 13 real sites; writes
  `docs/breakage-report.md`. Not part of `test:e2e` (needs the internet).
- Every E2E test fails on any `chrome-extension://` or `AdaptLens:` error.
- E2E needs a normal terminal. First time only: `npx playwright install chromium`.

Training after the pilot (team):

```powershell
python ml/train.py ml/data/pilot/*.json
```

Prints accuracy against the "always guess" baseline and writes
`ml/weights.json`; after `npm run build` the panel's Model row says `trained`.

---

## Steps only a human can check

The steps below were **not** clicked through by the automated check of
19 Dec, because a test browser cannot do them. Everything else in the quick
smoke test and phases E, T and 12 was clicked through with Playwright on the
sample pages.

| Why | Steps |
|---|---|
| Narrator speaking out loud | 1.6, 3.22, 3.35, 4.3, 6.18, 8.21, 12.5, 14b.19, 14b.20, 14c.10, A.6, B.14, C.14, D4.6, D5.5, E.14, E.18, T.17 |
| Real Windows settings (dark mode, animation effects, display scaling, voices) | 4.4, 4.5, B.4b, D5.2, D5.3, T.8, 14c.3, 14c.18 |
| Gemini Nano (the test browser has none) | B.3–B.8, B.10, B.14, B.16, A.17–A.19, 11.13 |
| Real tab switching and leaving the window (the tests simulate it) | 6.6, E.4, E.8, S.9, T.16 |
| Closing and reopening Chrome; Chrome's own menus and prompts | 3.20 (caret browsing), 3.39, 13.1, D5.1 |
| Looking: colours, layout, motion, sharpness | 1.2, 3.1–3.6, 3.24–3.29g, 11.2–11.7, T.11–T.18 |
| Real sites (need internet, can change) | 7.6, 8.19, 10.5, 11.1–11.18, 14.16–14.17, S.16–S.20 |
| Waiting minutes (the tests shorten the timers) | 3.16, 8.8, E.16 |

---

## Notes and failures

| Step | Who | What happened |
|---|---|---|
| 1.10 | W | "Alt shift A did not work." Answer (19 Dec): correct behaviour; Alt+Shift+A only jumps to a suggestion card or toast while one is showing. The step now says so. |
| 2.1 | W | "Pause on local host was not there." Answer (19 Dec): the button names the site you opened; on http://127.0.0.1:5500 it says "Pause on 127.0.0.1". The step now says so. |
| 4.4 | W | "don't understand". Step rewritten in four numbered parts. |
| | | |
