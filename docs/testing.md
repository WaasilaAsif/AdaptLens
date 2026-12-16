# AdaptLens — manual test script (M1–M7)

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

Times: the whole script takes about **2.5–3 hours**. Phases 1–5 ≈ 60 min,
6–7 ≈ 25 min, 8–10 ≈ 35 min, 11–13 ≈ 30 min, 14–15 ≈ 30 min.

---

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
| **Adaptations** (5 On/Off buttons) | Popup | All Off | Every phase switches off what it switched on, so the next one starts clean. |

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
| 0.1 | Terminal 1 at `D:\AdaptLens`: `npm install` (first time only), then `npm run build:dev`. | Ends with "built in …", no errors. A `dist` folder exists. | [x] | [ ] |
| 0.2 | Terminal 2: `npm run samples`. **Leave it running** for the whole script. | Prints that it serves `http://localhost:5500`. http://localhost:5500/ lists 5 samples: dense article, cluttered page, SPA, plain text file, SVG image. | [x] | [ ] |
| 0.3 | In the test profile: `chrome://extensions` → **Developer mode** on. If AdaptLens is already there, **Remove** it. | No AdaptLens card. | [x] | [ ] |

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
| 1.5 | Back on the onboarding tab, read "What it can access, and why". | Four permissions explained in plain words: read and change pages, storage, active tab, scripting. Says it makes no network requests and has no account. | [x] | [ ] |
| 1.6 | Keyboard only: press Tab until **Turn on AdaptLens** is focused (visible focus ring), press Enter. | Step 2 "Your reading needs". Focus is on the heading (a screen reader reads it). Message: "AdaptLens is on…". | [Y] | [ ] |
| 1.7 | Switch to the article tab (don't reload). | Console now also says "AdaptLens active". | [x] | [ ] |
| 1.8 | Back in onboarding step 2: **tick nothing.** Click **Next**. | Step 3 "How much should AdaptLens do on its own?" with three choices; **Suggest changes** is selected. | [x] | [ ] |
| 1.9 | Click **Back**, then **Next** again. | Back shows step 2, Next returns to step 3. | [x] | [ ] |
| 1.10 | Select **Only when I ask**, click **Next**. | Step 4: where to find things (toolbar, badge colours, Alt+Shift+A, dashboard). | [X] | [ ] |
| 1.11 | Click **Open the dashboard**. | Dashboard opens. "How much AdaptLens may do" shows **Only when I ask** selected. Close the dashboard and the onboarding tab. | [x] | [ ] |


> Alt shift A did not work
> **State after phase 1:** set up; automation = **Only when I ask**; no reading
> needs; no adaptations; research tools off.

---

## Phase 2 — Popup, page states and badge basics (M1, M6) — 5 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 2.1 | On the dense article, open the popup. | Title "AdaptLens (dev build)", "Active on this browser.", "This page: running", five rows with Off buttons, "Pause on localhost", the three automation choices, "Research tools", "Open dashboard". | [x] | [ ] |
| 2.2 | Hover the toolbar icon. | Tooltip "AdaptLens: nothing changed on this page". No badge number. | [x] | [ ] |
| 2.3 | Open `chrome://extensions` in a tab and open the popup there. | "This page: not adapted" and a note that browser pages can't be changed. No Reload button. Reader view's button is disabled. | [x] | [ ] |
| 2.4 | Open the dense article in a tab. On `chrome://extensions` click AdaptLens's **reload** icon. Go back to the article tab and open the popup. | "AdaptLens isn't running on this page — reload the tab" with a **Reload tab** button. | [x] | [ ] |
| 2.5 | Click **Reload tab**. Open the popup again. | The tab reloaded, the popup closed. Now "This page: running", no warning. | [x] | [ ] |

> **State:** unchanged from phase 1.
>Pause on local host was not there
---

## Phase 3 — The five adaptations, by hand (M2) — 35 min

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
| 3.10 | Focus mode **On**. | Both sidebars, all yellow "Sample advert" boxes and the "Wait!" promo disappear. The article stays. | [x] | [ ] |
| 3.11 | Scroll down. | The dark header scrolls away (it no longer sticks). | [x] | [ ] |
| 3.12 | Tick **Hide sticky headers completely**, then untick. | Header disappears; comes back (unstuck) when unticked. | [x] | [ ] |
| 3.13 | Timed session → **15 minutes**. | Bottom-left pill: "Focus: 14:59 left", counting down. | [x] | [ ] |
| 3.14 | Look at tab 1 (dense article). | Same countdown, same time left. | [x] | [ ] |
| 3.15 | Tab to **Stop focus session** (visible focus ring), press Enter. | Focus mode ends in **both** tabs; popup shows Off. | [x] | [ ] |
| 3.16 | Timed session → **1 minute (dev build only)**, Focus mode **On**, wait 60 s. | When time is up focus mode ends in every tab by itself; popup Off. | [x] | [ ] |
| 3.17 | Set Timed session back to **No timer**. Check the page. | Everything hidden is back; console check `null`. | [x] | [ ] |

### 3C Reading ruler (dense article)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.18 | Reading ruler **On**, move the mouse over the text. | The page is dimmed above and below a clear band ~1.5 lines tall that follows the mouse. | [x] | [ ] |
| 3.19 | Press Tab repeatedly. | The band jumps to the focused link. | [x] | [ ] |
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

### 3E Reader view (dense article; this tab only) (All done by W x it i am lazy)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.30 | Reader view **On**. | Full-screen cream dialog "Reader view by AdaptLens" with the article title and text in a large, readable font. | [ ] | [ ] |
| 3.31 | Scroll inside it; press Tab repeatedly. | The dialog scrolls, the page behind doesn't. Focus stays inside the dialog. | [ ] | [ ] |
| 3.32 | Switch to tab 2. | Tab 2 has **no** reader view (by design, per page). | [ ] | [ ] |
| 3.33 | Back to tab 1, press **Esc**. | Dialog closes; focus returns; popup shows Off. | [ ] | [ ] |
| 3.34 | On again → click **Close reader view**. | Same as 3.33. | [ ] | [ ] |
| 3.35 | Screen reader on, open reader view. Close it, turn the screen reader off. | Announced as a dialog named after the article title. | [ ] | [ ] |
| 3.36 | Open http://localhost:5500/ (the index) and try Reader view **On**. | Popup says "No article found on this page."; nothing changes. | [ ] | [ ] |

### 3F Single-page app and persistence (all tested x it )

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 3.37 | Open http://localhost:5500/spa.html. Reading profile + Focus mode **On**. | Profile applied; yellow advert hidden. | [ ] | [ ] |
| 3.38 | Click "Sleep cycles", "Habits", "Basics"; then wait 5 s (it re-renders itself, "Render #" changes). | Profile stays; the new advert is hidden every time without flashing. | [ ] | [ ] |
| 3.39 | Close Chrome completely (all windows), open it again (test profile), open the SPA sample. | Both are still on. Badge **2**. | [ ] | [ ] |
| 3.40 | Both **Off**, then click a SPA button. | Advert visible; nothing re-applied; no badge. | [ ] | [ ] |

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
| 4.4 | Windows Settings → dark mode on. Open the popup and dashboard. Turn dark mode back to what you use. | Readable in dark mode; good contrast. | [dont understand] | [ ] |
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
| 6.1 | Tick **Show the feature panel on pages** on the dense article. | Panel "AdaptLens features (debug)" bottom-left, a Prediction box on top (Struggling now, Page difficulty, Site category, Model, Decision) and 14 rows with numbers. | [x] | [ ] |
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
| 6.13 | Dense article: scroll and read ~10 s. | Bottom-right: "Is this section hard to read?" with **Yes**, **No**, **Not now**; focus on Yes. | [ ] | [ ] |
| 6.14 | Click **Yes**. | Closes. Popup → Research tools: "1 saved." | [ ] | [ ] |
| 6.15 | Next question: press **Escape**. | Closes, count unchanged. | [ ] | [ ] |
| 6.16 | Next question: ignore it for 30 s. | It goes by itself; count unchanged. | [ ] | [ ] |
| 6.17 | Leave the mouse alone for over 30 s, or switch tabs. | No questions while you're away. | [ ] | [ ] |
| 6.18 | Screen reader on when a question appears. Turn it off. | Announced as a dialog; Tab moves between the three buttons. | [ ] | [ ] |
| 6.19 | Answer **No** to one more question. | Count 2. | [ ] | [ ] |
| 6.20 | **Turn Labelling mode off now** (untick) while a question is showing, if one is. | The question disappears; no more questions. | [ ] | [ ] |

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
| 8.3 | Click **Turn on**. | The card goes; that adaptation appears on the page; a toast bottom centre: "… is on for this tab. You can undo it here or from the AdaptLens toolbar button." with **Undo**, **Don't do this on sites like this**, **OK**. | [ ] | [ ] |
| 8.4 | Hover the toolbar icon; look at the badge. | Badge **1**, **purple**; tooltip "AdaptLens: 1 adaptation on (1 by AdaptLens on this tab)". | [ ] | [ ] |
| 8.5 | Open the cluttered page in a second tab. | That adaptation is **not** on there (AdaptLens's own changes are for one tab). Close tab 2. | [ ] | [ ] |
| 8.6 | On tab 1, hover over the toast for 20 s, then move away. | It stays while hovered, hides a few seconds after you leave. | [ ] | [ ] |
| 8.7 | Open the popup. | That row shows **On** and "Switched on by AdaptLens for this tab only. Keep on in all tabs". At the top: "Last change by AdaptLens: …" with **Undo**. | [ ] | [ ] |
| 8.8 | Close the popup and **wait 70 s** without switching it off. | Nothing visible (it is counted as **kept** in the background; phase 11 shows it). | [ ] | [ ] |
| 8.9 | Popup → **Keep on in all tabs**. | The "this tab only" note goes; badge turns **blue**; a new tab of the cluttered page has it too. | [ ] | [ ] |
| 8.10 | Switch that adaptation **Off** in the popup. | Off in every tab; no badge. | [ ] | [ ] |

### 8B Undo, "Not now", "Don't suggest"

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 8.11 | Reload the dense article, wait for a card, **Turn on**, then click **Undo** in the toast. | The page goes back exactly (console check `null`); no badge. | [ ] | [ ] |
| 8.12 | Reload, wait for a card, **Turn on**, close the toast with **OK**. Open the popup and click **Undo** next to "Last change by AdaptLens". | The change goes; the "Last change" line disappears. | [ ] | [ ] |
| 8.13 | **Reset the learning** so the next steps have offers left: dashboard → **Reset what AdaptLens learned…** → **Yes, reset**. Close the dashboard. | "AdaptLens forgot what it learned." | [ ] | [ ] |
| 8.14 | Reload the dense article, wait for a card, press **Escape**. | The card closes (counts as "Not now"). Decision row soon says "cooling down (… s left)", about 5 minutes. | [ ] | [ ] |
| 8.15 | Reload, wait for a card. Note which adaptation it offers, click **Don't suggest this on sites like this**. | The card closes. | [ ] | [ ] |
| 8.16 | Reload 3–4 more times, accepting nothing (click **Not now** each time). | The blocked adaptation from 8.15 is **never** offered again. (If the Decision row says "below suggest bar", AdaptLens has run out of good offers: that's expected after several "no"s.) | [ ] | [ ] |

### 8C When AdaptLens holds back

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 8.17 | **Reset the learning** again (as in 8.13). Reload the dense article, then within 10 s open the page console (F12) and run `document.body.insertAdjacentHTML('afterbegin','<textarea id="t"></textarea>'); t.focus()`. Click into the new box and keep typing for 30 s. | No card while you type; Decision row "wait: you are typing". Reload the page afterwards (removes the box). | [ ] | [ ] |
| 8.18 | Reload; look at the panel in the first 10 s. | Decision "wait: page just opened". | [ ] | [ ] |
| 8.19 | Open a YouTube video and let it play, with the feature panel on. Watch the Decision row for a minute. Close the tab. | It never suggests while the video plays; when it gives numbers the bar is higher ("… below suggest bar 0.6x" instead of 0.35–0.5). | [ ] | [ ] |
| 8.20 | Reload the dense article; while a card is showing, popup → **Only when I ask**. | The card disappears at once. Decision "wait: automation level: manual …". | [ ] | [ ] |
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
const ids = ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'reader-view'];
const arms = (favKept) => Object.fromEntries(ids.map((id) => [id, id === fav && favKept ? { kept: 30, undone: 0 } : { kept: 0, undone: 30 }]));
const { userModel: m = { version: 2, traits: [], options: {} } } = await chrome.storage.local.get('userModel');
await chrome.storage.local.set({ userModel: { ...m, version: 2, blocked: {}, preferences: { 'other/struggling': arms(true), 'other/maybe': arms(false) } } });
'done: ' + fav
```

Later steps paste it again with a different `fav` (change only the third line).

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 9.1 | Paste the snippet, press Enter. | Prints `'done: reading-ruler'`. | [ ] | [ ] |
| 9.2 | Popup → **Make changes for me**. | Selected. | [ ] | [ ] |
| 9.3 | Make the window narrow (half the screen). Open the dense article. Wait 15 s: no card should appear. | Decision "wait: … below suggest bar" (the page's look alone is never enough for an automatic change). | [ ] | [ ] |
| 9.4 | Act out struggling: **End**, wait 1 s, **Home**, wait 1 s, repeat; move the mouse now and then; select a sentence. Keep going until something happens (usually 20–60 s). | Struggling now reaches **struggling**. The reading ruler switches on **by itself** and a toast says "AdaptLens turned on the reading ruler on this tab because …", naming real signals (e.g. "you scrolled back to re-read several times", "the lines are very long"). Badge purple. | [ ] | [ ] |
| 9.5 | Click **Undo** in the toast. | The ruler goes; page exact (console check `null`). | [ ] | [ ] |
| 9.6 | Paste the snippet again with `const fav = 'reader-view';` (reader view becomes the favourite). Reload the dense article and repeat 9.4. | Reader view is **only suggested** (a card), never switched on by itself, because it replaces how the page is shown. Click **Don't suggest this on sites like this** (phase 12 unblocks it). | [ ] | [ ] |
| 9.7 | Learned choice: on the cluttered page popup → Reading profile **On**, preset **Dyslexia-friendly**, then **Off**. | Dashboard → "Your remembered choices": Reading profile: "dyslexia friendly" preset. | [ ] | [ ] |
| 9.8 | Paste the snippet again with `const fav = 'reading-profile';`. Reload the dense article and repeat 9.4. | AdaptLens turns on the reading profile by itself **with the OpenDyslexic font** (your remembered choice). Click **OK** on the toast, then popup → Reading profile **Off**. | [ ] | [ ] |
| 9.9 | Popup → **Suggest changes**. | Selected. | [ ] | [ ] |

> **State after phase 9:** automation **Suggest changes**; no adaptations on;
> remembered choice: Dyslexia-friendly profile; reader view blocked on "other"
> sites; learned counts from the test snippet. Window back to full width.

---

## Phase 10 — Pause on a site (M5, M6) — 5 min

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 10.1 | Open the cluttered page and the dense article (two tabs). Popup → Reading ruler **On**. | Ruler in both tabs; badge **1** blue. | [ ] | [ ] |
| 10.2 | Popup → **Pause on localhost**. | Popup: "Paused: AdaptLens does nothing on this site…", button now **Resume on localhost**. In both tabs: ruler gone, feature panel gone; console check `null`. Badge **II** grey; tooltip "AdaptLens: paused on this site". | [ ] | [ ] |
| 10.3 | Try Reader view **On** in the popup (the one adaptation sent straight to the page). | Refused: "AdaptLens is paused on this site." | [ ] | [ ] |
| 10.4 | Reload one of the tabs. Watch it for 60 s. | Console "AdaptLens paused on this site". No card, no panel, nothing applied. | [ ] | [ ] |
| 10.5 | Open https://en.wikipedia.org/wiki/Reading in a new tab. | Ruler **is** on there; other sites aren't paused. | [ ] | [ ] |
| 10.6 | Back on a localhost tab: popup → **Resume on localhost**. | Ruler and feature panel come back in both localhost tabs; badge **1** blue. | [ ] | [ ] |
| 10.7 | Reading ruler **Off**. Pause localhost again (needed for phase 12, step 12.6). | Badge **II**. | [ ] | [ ] |

> **State after phase 10:** localhost **paused**; nothing on; automation
> **Suggest changes**.

---

## Phase 11 — Real sites (smoke test) — 15 min

Automation stays **Suggest changes** (if a card appears, click **Not now**).
For each site switch every adaptation **On, look, Off** one at a time, and
note anything that breaks the layout, hides the article, misses obvious ads
or doesn't come back after Off.

| # | Site | Expected | W | F |
|---|---|---|---|---|
| 11.1 | A BBC News article (https://www.bbc.com/news, open any story) | Article readable with each adaptation; focus mode hides most clutter; reader view finds the article; Off restores it. | [ ] | [ ] |
| 11.2 | MDN, https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p | Code stays monospace; icons stay icons with the reading profile; Off restores. | [ ] | [ ] |
| 11.3 | A Reddit post with comments | Usable with each adaptation; Off restores. | [ ] | [ ] |
| 11.4 | https://en.wikipedia.org/wiki/Dyslexia | Reading profile and ruler work on a long article; reader view works. | [ ] | [ ] |
| 11.5 | https://www.gov.uk/help/accessibility-statement and https://www.nhs.uk/conditions/dyslexia/ with **Low-vision mode** at 150 % and 200 %. | The sites switch to their narrow layout; **no sideways scrolling** (this broke before M7). Off: original size. | [ ] | [ ] |

Notes:

---

## Phase 12 — Dashboard (M6) — 10 min

Popup → **Open dashboard**.

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 12.1 | Read "What AdaptLens has learned". | Tables per kind of site and level, e.g. "Sites like this, when reading seemed hard", with Kept / Undone / Chance you keep it (bar + percent). The test history from phase 9 shows (e.g. 30 kept). | [ ] | [ ] |
| 12.2 | Read "What AdaptLens did and why". | Newest first, each with date and time, e.g. "localhost: Turned on by itself easier-to-read text because …", "You blocked reader view", "You undid the reading ruler", "You said "Not now" to …", "Suggested … because this page looks hard to read". Site **name only** (no full addresses). | [ ] | [ ] |
| 12.3 | "Never offered": "Reader view on sites like this" (from 9.6). Click **Unblock**. | It disappears ("Nothing blocked."). | [ ] | [ ] |
| 12.4 | "Your remembered choices": click **Forget** on the reading profile. | It disappears. | [ ] | [ ] |
| 12.5 | Screen reader on the dashboard, then off. | Headings in order; tables have captions and column headers; buttons say what they act on (e.g. "Forget choice for Low-vision mode"). | [ ] | [ ] |
| 12.6 | "Paused sites": **Resume** next to localhost. | It disappears ("None…"); localhost tabs get the feature panel back; badge empty. | [ ] | [ ] |
| 12.7 | "Labelled reading data" → **Export JSON**. | `adaptlens-labels-YYYY-MM-DD.json` downloads with 2 samples, 14 `featureNames`, hostname only, no page text. | [ ] | [ ] |
| 12.8 | **Export all my data**. Open the file in a text editor. | `adaptlens-data-YYYY-MM-DD.json` with `settings`, `userModel`, `adaptations`, `activity`, `labels`. No page text or full web addresses. | [ ] | [ ] |
| 12.9 | **Reset what AdaptLens learned…** → **Cancel**. | Nothing changes; the tables are still there. | [ ] | [ ] |
| 12.10 | **Reset what AdaptLens learned…** → **Yes, reset**. | "Nothing learned yet…", activity "Nothing yet.", remembered choices "None yet". Automation level still **Suggest changes**; labelled data still 2. | [ ] | [ ] |
| 12.11 | **Delete answers…** → **Delete** (labelled data). | Count 0. | [ ] | [ ] |
| 12.12 | Open the dense article in another tab and switch Focus mode **On** (popup). Back on the dashboard: **Delete everything…** → **Yes, delete everything**. | The dashboard turns into onboarding step 1. The article tab is back to normal at once (console check `null`, panel gone). Popup: "Not set up yet." | [ ] | [ ] |

> **State after phase 12:** AdaptLens is **not set up** (all data deleted).

---

## Phase 13 — Release build (5 min)

| # | Do this | Expected | W | F |
|---|---|---|---|---|
| 13.1 | Terminal 1: `npm run build`. `chrome://extensions` → **Remove** AdaptLens → **Load unpacked** `dist`. Go through onboarding (Turn on → Next → Next). | Popup title without "(dev build)". | [ ] | [ ] |
| 13.2 | Popup → Focus mode → Timed session menu; Research tools → Ask every. | No "1 minute" option; no "10 seconds" option. | [ ] | [ ] |
| 13.3 | Open the dense article, F12 → Network, use AdaptLens for a minute (switch something on and off). | No requests from AdaptLens; fonts load only from `chrome-extension://`. | [ ] | [ ] |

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
| 15.2 | Unit tests: 181 passed. | [ ] | [ ] |
| 15.3 | E2E: 39 passed (it includes the undo check). | [ ] | [ ] |
| 15.4 | train.py: "selftest passed". | [ ] | [ ] |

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
  export, reset, delete everything, M7 browser zoom (and not counted as the
  reader zooming), bad option values, corrupted storage, text and SVG files,
  extension reload restoring open pages.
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

## Notes and failures

| Step | Who | What happened |
|---|---|---|
| | | |
