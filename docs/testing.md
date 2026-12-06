# AdaptLens — manual test plan

Covers everything built so far (M1 scaffold, M2 interventions, shared adaptations
across tabs, placeholder icon). Add a section per milestone as features land.

Each test has an ID so you can note results in a PR or in `milestones.md`
(e.g. "FM-04 fails on Reddit: sidebar not hidden"). Tick **Pass / Fail / Note**.

---

## 0. Setup (do this first, every test session)

**Use a clean Chrome profile with no other extensions.** Other extensions
(ad blockers, dark-mode, grammar tools) change pages too and make results
impossible to judge. Create one once: Chrome profile menu → **Add** → continue
without an account; use that profile only for AdaptLens testing.

1. In a terminal at the repo root: `npm run build:dev` (a development build:
   same as the release build plus test conveniences such as a 1-minute focus
   session; the popup title says "(dev build)"). Use `npm run build` when you
   want to test exactly what will ship.
2. In a second terminal: `npm run samples`. Leave it running.
   Sample pages: http://localhost:5500/ (dense article, cluttered page, SPA).
3. Chrome → `chrome://extensions` → **Developer mode** on.
   - First time: **Load unpacked** → `D:\AdaptLens\dist`.
   - After every rebuild: click the **reload** icon on the AdaptLens card,
     then reload any open test tabs (old tabs keep the old content script).
4. Pin the extension: puzzle-piece icon in the toolbar → pin AdaptLens.
5. To start from a clean state (fresh install, no consent, nothing saved):
   **Remove** the extension and **Load unpacked** again.
   Reloading the extension keeps its storage; removing it clears it.

**Troubleshooting:** `Failed to fetch dynamically imported module` (or any red
error mentioning `chrome-extension://`) in a page's console means the extension
was not reloaded after a build. Click **reload** on the AdaptLens card in
`chrome://extensions`, then reload the tab. (Builds now use stable file names,
so this should no longer break pages, but reload after every build anyway:
Chrome only re-reads the manifest and service worker on reload.)

Useful while testing:
- **Page console:** F12 → Console on the test page (content-script logs).
- **Service worker console:** `chrome://extensions` → AdaptLens → "service worker" link.
- **Popup console:** right-click the toolbar icon → **Inspect popup**.
- **See what AdaptLens changed:** F12 → Elements. Look for
  `<style data-adaptlens-style="…">`, `data-adaptlens-*` attributes and
  `<adaptlens-ui>` elements. After everything is switched off there must be none.

---

## 1. Install, consent and icon (M1)

| ID | Steps | Expected |
|---|---|---|
| IN-01 | Fresh install (remove + load unpacked). | An onboarding tab opens by itself. |
| IN-02 | Look at the toolbar and `chrome://extensions`. | Blue rounded-square icon with a white magnifier, at all sizes (toolbar, extensions page, `chrome://extensions/shortcuts`). |
| IN-03a | Before clicking anything in onboarding, open http://localhost:5500/dense-article.html, F12 → Console. | **Positive check first:** "AdaptLens loaded, waiting for consent" appears, and there are **no** red errors mentioning `chrome-extension://` or "Failed to fetch dynamically imported module". If the line is missing, the content script did not load: stop and fix that before going on (see Troubleshooting). |
| IN-03 | Same page and console. | **No** "AdaptLens active" message. Page unchanged. |
| IN-04 | Click the toolbar icon. | Popup says **"Not set up yet."**, has **Finish setup**, shows "Background service: connected". |
| IN-05 | Read the onboarding page. | It explains what each permission is for (read pages, storage, active tab, scripting) and says there are no network requests. |
| IN-06 | Click **Turn on AdaptLens**. | Confirmation text appears. The already-open article tab logs "AdaptLens active" **without reloading**, and still no `chrome-extension://` errors. |
| IN-07 | Open each sample page. | Each logs "AdaptLens active" once. No errors from `chrome-extension://` in the console. |
| IN-08 | Popup after consent. | "Active on this browser.", five adaptation rows with On/Off buttons. |
| IN-09 | Popup → **Open dashboard**. | Dashboard opens and shows the settings (`"consented": true`). |
| IN-10 | F12 → Network on a sample page, reload, use several adaptations. | No requests from AdaptLens to any website. Font files load only from `chrome-extension://`. |

---

## 2. Adaptations stay on across tabs

All adaptations except reader view are saved once and apply to **every** tab.

| ID | Steps | Expected |
|---|---|---|
| ST-01 | Open the dense article and the cluttered page in two tabs. In tab 1, popup → Reading profile **On**. | Both tabs change immediately, without reloading. |
| ST-02 | Open a **new** tab with the SPA sample. | It already has the reading profile. Popup shows it as On. |
| ST-03 | In any tab, change the profile's Line spacing. | Every tab updates. |
| ST-04 | Switch it **Off** in any tab. | It turns off in every tab. |
| ST-05 | Turn on Focus mode + Low-vision mode, close Chrome completely, reopen, open a sample page. | Both are still on (saved in storage). Badge shows **2**. |
| ST-06 | Open reader view in tab 1, then switch to tab 2. | Tab 2 has **no** reader view (it is per page by design). |
| ST-07 | On a `chrome://` page (e.g. `chrome://extensions`), open the popup. | "This page: not adapted" and a message that browser pages cannot be changed (no Reload button). Shared toggles still work (they apply to other tabs); Reader view is disabled. |
| ST-07b | Open a sample page, then reload AdaptLens in `chrome://extensions` (this disconnects the old script in that tab). Open the popup on that tab. | "AdaptLens isn't running on this page — reload the tab" with a **Reload tab** button. Clicking it reloads the tab and closes the popup; opening the popup again shows "This page: running". |
| ST-07c | Popup on a normal sample page. | "This page: running", no warning. |
| ST-08 | Badge on each tab. | Shows the number of adaptations active on that tab (blank when 0). |

---

## 3. Reading profile (M2)

Use the dense article first, then repeat RP-01, RP-06 and RP-07 on the cluttered page.

| ID | Steps | Expected |
|---|---|---|
| RP-01 | Reading profile **On** (default "Comfortable"). | Atkinson Hyperlegible font, more line spacing, slightly wider letter/word spacing, paragraphs at most ~72 characters wide. |
| RP-02 | Preset → **Spacious**. | Noticeably more line and word spacing, narrower lines (~65 ch). |
| RP-03 | Preset → **Dyslexia-friendly**. | OpenDyslexic font, line spacing 2, cream background with dark grey text. |
| RP-04 | Font menu: try each (Page font, Atkinson, OpenDyslexic, Verdana, Georgia). | Font changes each time; "Page font" keeps the site's own font. Bold text still bold. |
| RP-05 | Line spacing menu: 1.4 → 2.4. | Spacing follows the choice. |
| RP-06 | Soft contrast on/off. | On: cream background, dark grey text, blue links. Off: page colours back. |
| RP-07 | On a page with code blocks or icon fonts (e.g. MDN docs). | Code stays monospace. Icons stay icons (no random letters). |
| RP-08 | Switch **Off**. | Page looks exactly as before. Elements panel: no `data-adaptlens` style or attribute left. |

---

## 4. Focus mode (M2)

Use the cluttered page.

| ID | Steps | Expected |
|---|---|---|
| FM-01 | Focus mode **On**. | Both sidebars, all yellow "Sample advert" boxes and the bottom-right "Wait!" promo disappear. The article stays. |
| FM-02 | Scroll down. | The dark header **scrolls away** with the page (it no longer sticks to the top). |
| FM-03 | Tick **Hide sticky headers completely**. | Header disappears entirely. Untick → it comes back (unstuck). |
| FM-04 | The video on the page. | Paused (it had autoplay). Its controls still work if you press play. |
| FM-05 | Timed session → **15 minutes**, with focus mode on. | A dark pill at the bottom left counts down "Focus: 14:59 left". |
| FM-06 | Open another sample page in a new tab. | Same countdown (same end time) in that tab too. |
| FM-07 | Click **Stop focus session** in either tab. | Focus mode ends in **all** tabs; popup shows Off. |
| FM-08 | Dev build only (`npm run build:dev`): Timed session → **1 minute (dev build only)**, focus mode on, open a second sample tab, wait a minute. | When the time is up, focus mode ends in every tab by itself and the popup shows Off. (The 1-minute option does not exist in `npm run build`.) |
| FM-09 | Keyboard: Tab to the Stop button. | It gets a visible focus ring and works with Enter/Space. |
| FM-10 | Switch **Off**. | Everything hidden comes back; page exactly as before. Paused video stays paused (deliberate). |

---

## 5. Reading ruler (M2)

| ID | Steps | Expected |
|---|---|---|
| RR-01 | Ruler **On**, move the mouse over the article. | Page is dimmed above and below a clear band that follows the mouse, about 1.5 lines tall. |
| RR-02 | Press Tab repeatedly (keyboard only). | Band jumps to the focused link/button. |
| RR-03 | Press F7 (caret browsing), move the caret with arrow keys. | Band follows the caret line. |
| RR-04 | Click links and select text through the ruler. | Everything still clickable/selectable (ruler is click-through). |
| RR-05 | Screen reader (NVDA or Narrator) over the page. | The ruler is never announced. |
| RR-06 | Switch **Off**. | Dimming gone, page exactly as before. |

---

## 6. Low-vision mode (M2)

| ID | Steps | Expected |
|---|---|---|
| LV-01 | Low-vision **On** (default). | White text on black, page magnified to 150 %, links light blue and underlined. Images still in their own colours. |
| LV-02 | Colours → Black on white, Yellow on black. | Colours change accordingly. |
| LV-03 | Magnification 100 % → 250 %. | Page zooms; text re-wraps to the window (no sideways scrolling for normal text). |
| LV-04 | Press Tab through links. | Thick, clearly visible focus outline on each. |
| LV-05 | Together with Reading profile on. | Low-vision colours win (no mixed colour schemes). |
| LV-06 | Switch **Off**. | Original colours and size; page exactly as before. |

---

## 7. Reader view (M2)

| ID | Steps | Expected |
|---|---|---|
| RV-01 | Dense article → Reader view **On**. | Full-screen cream dialog: "Reader view by AdaptLens", article title, the article text in a large readable font. |
| RV-02 | Scroll inside the dialog. | The dialog scrolls; the page behind does not. |
| RV-03 | Press Tab repeatedly. | Focus moves between the Close button and links inside the dialog only (never to the page behind). |
| RV-04 | Press **Esc**. | Dialog closes; focus returns to where it was. Popup shows Off. |
| RV-05 | Open again → click **Close reader view**. | Same as RV-04. |
| RV-06 | Reader view on a page with no article (e.g. http://localhost:5500/ index). | Popup shows "No article found on this page."; nothing changes on the page. |
| RV-07 | Screen reader on the open dialog. | Announced as a dialog with the article title as its name. |

---

## 8. Single-page app (M2)

Use http://localhost:5500/spa.html.

| ID | Steps | Expected |
|---|---|---|
| SPA-01 | Reading profile + Focus mode **On**. | Profile applied; yellow "Sample advert" hidden. |
| SPA-02 | Click "Sleep cycles", "Habits", "Basics" (the page rebuilds its content each time). | Profile stays; the new ad is hidden every time, without flashing. |
| SPA-03 | Wait 5 s (the page re-renders itself; "Render #" changes). | Same as SPA-02. |
| SPA-04 | Switch both **Off**, then re-render. | Ad visible again; nothing re-applied. |

---

## 9. Undo exactness (all interventions) — automated

```powershell
npm run check:undo
```

Turns every adaptation on and off in several option variants (3 profile
variants, both header modes, ruler, 2 low-vision variants, reader view) on the
dense article and the cluttered page, compares the page's outerHTML before and
after, and prints one line per variant (`identical` / `DIFFERENT` / `skipped`).
For a difference it shows where the HTML first differs and any AdaptLens
markers left behind. It also runs inside `npm run test:e2e`.

Real pages (PowerShell; the test browser fetches them, the extension does not):

```powershell
$env:UNDO_URLS="https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p,https://www.bbc.com/news"; npm run check:undo
```

Pages that change their own HTML while idle (live tickers, rotating ads) are
flagged in the report as noisy; a difference there is not necessarily ours.
To check one adaptation by hand: F12 → Elements → right-click `<html>` → Copy
outerHTML before and after, and diff them.

---

## 10. Popup and keyboard accessibility (WCAG 2.2)

| ID | Steps | Expected |
|---|---|---|
| KB-01 | Open the popup, use only **Tab / Shift+Tab / Space / Enter / arrow keys**. | Every button, menu and checkbox can be reached and used. |
| KB-02 | Watch the focus while tabbing. | Always a visible red focus ring. |
| KB-03 | Screen reader on the popup. | Each On/Off button is announced with its name and as "toggle button, pressed / not pressed". Menus and checkboxes have labels. |
| KB-04 | Windows dark mode (or Chrome dark theme) on, open popup and dashboard. | Readable in dark mode; text contrast still good. |
| KB-05 | Zoom the popup (Ctrl + scroll is not available; instead set Chrome's default zoom to 150 % in settings). | Popup still usable, nothing cut off. |

---

## 11. Real sites (quick smoke test; full breakage list is M7)

Try each adaptation on, then off, on: a news site, MDN docs, Reddit.
Note anything that breaks layout, hides the article, misses obvious ads, or
does not come back after Off.

| ID | Site | Notes |
|---|---|---|
| RS-01 | News site (e.g. bbc.com/news article) | |
| RS-02 | MDN (developer.mozilla.org, any reference page) | |
| RS-03 | Reddit (a post with comments) | |

---

## 12. Automated tests (run before every commit)

```powershell
npm run typecheck
npm test
npm run test:e2e
npm run check:undo
```

- `npm test`: unit tests (Vitest + jsdom) — storage, messages, every
  intervention's apply/undo on every sample page, focus heuristics, reader view
  sanitising, SPA observer, shared adaptations, focus-session timing.
- `npm run test:e2e`: builds, then drives Playwright's Chromium with the
  extension loaded: consent flow, every intervention from the real popup on
  every sample, SPA re-renders, keyboard use of reader view, adaptations
  across tabs, stopping a focus session in all tabs.
- Every E2E test fails if any page logs an error from `chrome-extension://`,
  "Failed to fetch dynamically imported module" or an `AdaptLens:` error, and
  each page load waits for the content script's own log line (a positive check
  that it started, not just that nothing changed).
- E2E needs a normal terminal (it cannot launch a browser from Claude's
  sandboxed shell). First time only: `npx playwright install chromium`.
