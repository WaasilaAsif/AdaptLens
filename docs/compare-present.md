# Presenting AdaptLens: without vs with

How to show what AdaptLens does by putting the **same page** side by side:
once in plain Chrome and once with AdaptLens. Each scene says what to load,
what the audience sees without the extension, what they see with it, and what
to say. A timed demo script and a list of screenshots are at the end.

Rule of thumb for the whole presentation: **show the page first, then the
change, then the reason.** AdaptLens is not "a dark mode" or "a font switcher".
What makes it different is that it notices when reading gets hard, offers or
makes the right change for *this* person, says why, and learns from Undo.

---

## 1. Set up two browsers side by side (15 min before)

| | Left window: **Without** | Right window: **With AdaptLens** |
|---|---|---|
| Chrome profile | A profile with **no extensions** (e.g. "Plain") | The test profile with AdaptLens loaded (release build: `npm run build`) |
| Window | Left half of the screen (Win + ←) | Right half (Win + →) |
| Zoom | 100 % | 100 % |

In the **With** window:
1. Onboarding done; **no reading needs ticked** (so the audience sees the
   default behaviour). Dashboard → **Reset what AdaptLens learned** so earlier
   testing doesn't show.
2. Popup → **Suggest changes**.
3. Popup → Research tools → **Show the feature panel on pages** on for scenes
   1 and 7 (it makes the "intelligence" visible). Turn it off for the other
   scenes so it doesn't clutter the screenshots.
4. Labelling mode **off**.
5. Start the sample server: `npm run samples` (keep the terminal minimised).
6. Pin the AdaptLens icon so the badge is visible.
7. Dashboard with `#developer` at the end of its address → **Use the demo
   profile**, so only features that tested solid can appear
   (`docs/demo-readiness.md`).
8. Before each scene, press **Alt+Shift+Z** on the page (or popup → **Restore
   this page**) so it starts clean.

Check the projector: the teal/blue badge and the toast must be readable
from the back of the room. If not, zoom both windows to 125 %.

---

## 2. Scenes

Each scene: load the same address in both windows, describe the left, then
act in the right.

### Scene 1 — A hard article: AdaptLens notices and suggests (the core idea)

**Load:** http://localhost:5500/dense-article.html in both windows. In the
right window click once in the text, then wait.

| Without | With AdaptLens |
|---|---|
| A wall of text: lines run the full width of the window, long sentences, no help. Nothing happens however long you struggle. | Within ~10–20 s a small card appears at the bottom: "Try …? It gives … · Why: This page looks hard to read", with **Turn on / Not now / Don't suggest this**. The feature panel shows *Page difficulty* over 60 % and the *Decision* row explains the choice. |
| — | Click **Turn on**: the page changes (for example easier-to-read text: a clearer font, more spacing, shorter lines). A toast says what changed and offers **Undo**. The toolbar badge turns **teal** with "1". |

**Say:** "AdaptLens measured the page as it loaded: line length, readability,
clutter. It decided this page looks hard and *offered* help. It didn't take
over, and it didn't steal the keyboard focus. Nothing left the computer."

### Scene 1b — The hard-parts map: where the page gets hard, before you get there

**Load:** http://localhost:5500/dense-article.html in both (right window: from
scene 1, after Undo or Alt+Shift+Z), then
http://localhost:5500/long-article.html in both.

| Without | With AdaptLens |
|---|---|
| The reader only finds out a paragraph is hard once they are stuck in it. | Three thin, pale teal marks at the right edge (they widen when you point at them). Hover one: a small card says "Hard part 2 of 3" and "Long sentences and long words". Click it: the page jumps there and the paragraph is tinted for a moment. |
| — | On the long guide, the marks sit only beside the dense, technical paragraphs; the plain sections have none. Stay on one part for about 10 s: its mark turns grey (read). |
| — | Keyboard: Tab from the top of the page lands on the first mark; Enter jumps there. |

**Say:** "AdaptLens scores every paragraph from sentence length, word length
and how tightly the text is packed, the same measures it uses for the whole
page, and marks the hardest parts of *this* page. It's a map, so you can plan:
skip ahead, or slow down when you get there. Every mark says why the part is
hard, and screen-reader users get the same list as buttons."

**If this fails:** no rail on the dense article after 3 s → press Alt+Shift+Z
and reload the tab (Restore hides the rail until a reload). Still nothing →
dashboard `#developer`: is **Hard-parts map** ticked? If not, skip the scene.

**Optional, needs about 40 s:** on the long guide with **Suggest changes** and
a fresh learned model, wait at the top: the suggestion card says "Why: A hard
part is coming up (…)". "AdaptLens can offer help *before* you reach the hard
part, but only ever as a suggestion, never by itself."

### Scene 1c — Explain this: a word, then a passage, at your level

**Load:** the dense article in both. Open it about 10 s before the scene (the
model loads in the background).

| Without | With AdaptLens |
|---|---|
| The reader meets "sedimentation", opens a new tab, searches, loses their place. | Double-click the word → **Explain**: a card right under it with a one-line meaning (WordNet, 82,000 words), at once. **Explain more**: the AdaptLens lens draws itself with "Reading the paragraph…", then "Writing…" as Gemini Nano explains it in the context of this paragraph, on this laptop. |
| A long sentence stays hard. | Select the sentence → **Alt+Shift+E**: it explains straight away. Switch to **Simple**: two short sentences at most. Ask a follow-up: "why does that matter?". |

**Say:** "Like the AI in Chrome, but right next to the text and with nothing
sent anywhere: the definition comes from a word list inside the extension,
and the explanation from Gemini Nano, which runs on this laptop. The depth is
learned: if I keep switching to Simple on this kind of site, it starts at
Simple next time. That's the same bandit that learns which adaptation to
offer. And it says plainly that the answer is AI-generated and may be wrong."

**Timing:** 60–75 s.

**If this fails:** the card says "Loading on-device model…" for more than 10 s →
keep talking, it is the first use after a restart; open the card once before
the demo to warm it up. "Explain more needs Chrome's on-device model…" → show
the definition only and say the explanation needs Gemini Nano (dashboard →
On-device AI shows why). Card stuck or odd → **Alt+Shift+Z**, carry on.

### Scene 1d — Ask in your own words

**Load:** the cluttered page in both.

| Without | With AdaptLens |
|---|---|
| The reader has to know that "focus mode" exists, where it is, and what it is called. | **Alt+Shift+K**, type `this is too cluttered`, Enter. Focus mode (or reader view, whichever this reader keeps) comes on, and the toast says "because you asked: "this is too cluttered"". **Undo** on the toast. |
| Every tool has its own menu. | **Alt+Shift+K**, type `read this to me` → the article is read aloud. Type `undo` or `restore the page` → done. Typing an action's name (`Reader view`) works too, and recently used actions are at the top. |
| A request the tool doesn't understand fails silently. | Type `hmm` → "Did you mean…?" with three guesses. Pick one with the arrow keys: it runs, and the phrase is kept on this laptop as a new training example. |

**Say:** "The reader says what's wrong in their own words; a small classifier
on the laptop works out what they mean. It doesn't switch the feature on
directly: the request goes through the same bandit and controller as
everything else. 'Too cluttered' can mean focus mode or reader view, and
AdaptLens learns which one this person keeps. When it isn't sure, it asks
instead of guessing."

**Timing:** 40–60 s.

**If this fails:** nothing opens on Alt+Shift+K → click into the page first
(the shortcut needs the page focused), or check `chrome://extensions/shortcuts`.
A wrong guess → Undo on the toast, and say that this is what the bandit
learns from. Anything odd → **Alt+Shift+Z**.

### Scene 1e — Study sessions: a to-do list, a timer, and a nudge back

| Without | With AdaptLens |
|---|---|
| A timer app, a list on paper and willpower; nothing notices when attention goes. | Alt+Shift+K → `start studying` → type `Read about soil, 15 min`, Enter → **Start**: focus mode on, the countdown shows the task. |
| Coming back from another tab, the reader has lost their place. | Switch tabs for 20 s, come back: "Lost the thread? You were on 'Read about soil'." **Back to it** scrolls to the paragraph. |
| Finishing a task means deciding what next. | **Done** on the countdown: "Next: Make notes on section 2?" → **Start next**. |

**Say:** "The coach uses signals AdaptLens already measures: coming back after
being away, tab switches, idle time, no progress down the page. The nudge goes
through the same controller as a suggestion, and 'Not now' counts as undo, so a
person who doesn't want nudges gets fewer."

**Timing:** 60–90 s (the 20 s away can be spent on the comparison slide).

**If this fails:** no nudge after coming back → wait 5 s (it needs a tick or
two), then say what it would show and click **Done**. Nothing opens → click into
the page first. Anything odd → **Alt+Shift+Z**.

### Scene 2 — Undo is learned

**Continue in the right window** from scene 1.

| Without | With AdaptLens |
|---|---|
| (no equivalent) | Click **Undo** on the toast: the page goes back exactly. Open the dashboard → "What AdaptLens did and why": "Suggested … because this page looks hard to read", "You turned on …", "You undid …". "What AdaptLens has learned" now shows 1 undone for that adaptation on "sites like this". |

**Say:** "Every Undo is a lesson. The next time, on this kind of site, that
adaptation is less likely to be offered. The user can see, and reset,
everything it learned."

### Scene 3 — A cluttered page: focus mode

**Load:** http://localhost:5500/cluttered.html in both. (Real-site
alternative: a news article with ads and sidebars.)

| Without | With AdaptLens (popup → Focus mode On) |
|---|---|
| Two sidebars, yellow adverts, a video player, a "Wait!" promo box in the corner, a header that follows you down the page. | Sidebars, adverts and the promo disappear; any playing video is paused; the header scrolls away. The article is untouched. |
| — | Optional: Timed session → 15 minutes: a countdown pill appears. Open another tab: same countdown. |

**Say:** "Focus mode only hides things; it never deletes or rewrites the
page's text. Switching it off restores the page exactly. We check this
automatically on every build."

### Scene 4 — Losing your place: the reading ruler

**Load:** https://en.wikipedia.org/wiki/Dyslexia in both.

| Without | With AdaptLens (popup → Reading ruler On) |
|---|---|
| Long paragraphs; easy to skip or repeat a line. | The page is dimmed except a band about 1.5 lines tall that follows the mouse, the keyboard focus or the text cursor. Links still work through it. |

**Say:** "This is for people who lose their place while reading. It also
follows the keyboard, so it works without a mouse."

### Scene 5 — Dyslexia-friendly text

**Load:** https://en.wikipedia.org/wiki/Dyslexia (or the dense article) in both.

| Without | With AdaptLens (popup → Reading profile On → preset Dyslexia-friendly) |
|---|---|
| The site's font and spacing. | OpenDyslexic font, line spacing 2, wider letter and word spacing, shorter lines, cream background with dark grey text. |
| — | Switch the preset to **Comfortable**: Atkinson Hyperlegible, moderate spacing. Show the popup's font and spacing menus. |

**Say:** "Fonts are bundled inside the extension, so no font is downloaded
from the internet. The preset you pick is remembered; when AdaptLens later
applies a reading profile by itself, it uses *your* choice."

### Scene 6 — Low vision

**Load:** https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p in both.

| Without | With AdaptLens (popup → Low-vision mode On) |
|---|---|
| Small grey text on white, thin focus outlines. | White on black (or yellow on black), 150 % magnification with the text re-wrapping, underlined links, a thick focus outline when tabbing. Code blocks stay monospace. |

**Say:** "Images keep their colours, and pressing Tab shows a focus outline
you can actually see."

### Scene 7 — It acts by itself only once it has learned (automatic mode)

Doing this live needs a learned history. Before the presentation, paste the
phase 9 snippet from `docs/testing.md` (with `const fav = 'reading-ruler';`)
into the service worker console, and set the popup to **Make changes for me**.
Feature panel **on**, window narrow (half screen).

**Load:** http://localhost:5500/dense-article.html in both.

| Without | With AdaptLens |
|---|---|
| Struggle: press End, Home, End, Home… (scrolling back to re-read). Nothing happens. | The panel's *Struggling now* climbs over a few updates to **struggling**. AdaptLens switches the reading ruler on **by itself**. The toast says "AdaptLens turned on the reading ruler on this tab because you scrolled back to re-read several times and …". Undo is right there. |

**Say:** "The level of initiative is the user's choice: *Only when I ask*,
*Suggest changes*, or *Make changes for me*. Even on the highest level it
only acts by itself when two things are true: the reader's own behaviour
shows they are struggling, and it has learned that this person keeps this
change. Reader view is never applied automatically, only suggested."

**Fallback:** if nothing happens within 60 s, read the Decision row aloud.
It always says why AdaptLens is waiting (e.g. "cooling down", "you are
typing"). Then reload the tab and try again.

### Scene 8 — Reader view

**Load:** a BBC News article in both.

| Without | With AdaptLens (popup → Reader view On) |
|---|---|
| Article split by adverts, related links and banners. | A full-screen, cream reader dialog with only the title and text in a large font. Esc closes it and returns you to where you were. |

### Scene 9 — Respecting the user: pause and privacy

**In the right window**:

| Without | With AdaptLens |
|---|---|
| (no equivalent) | Popup → **Pause on [site]**: every change disappears on that site, the badge shows a grey **II**, and AdaptLens stops measuring there. Other sites are unaffected. |
| — | F12 → Network while using AdaptLens: no requests from the extension. |
| — | Dashboard → **Export all my data**: one JSON file with everything AdaptLens keeps (settings, learned counts, activity with site names only). **Delete everything** wipes it and every tab returns to normal at once. |

**Say:** "All learning happens on the device. There is no account, no
server and no analytics."

---

## 3. Comparison table (one slide)

| | Plain Chrome | Chrome's own tools (zoom, Reading mode) | A "static settings" extension (fixed font/contrast) | **AdaptLens** |
|---|---|---|---|---|
| Changes the page for readability | No | Partly: zoom, a separate reading panel | Yes, always the same change | Yes: profile, focus, ruler, low vision, reader view |
| Notices when reading gets hard | No | No | No | **Yes**: scrolling back, dwell time, zoom, selections, page difficulty |
| Chooses which change helps *this* person | — | — | No: the user must know what they need | **Yes**: learns from what you keep and undo, per kind of site |
| Explains why | — | — | — | **Yes**, in plain words, every time |
| Ask for help in your own words | No | No | No | **Yes**: "this is too cluttered" → the right adaptation, learned per person; asks "Did you mean…?" when unsure |
| User controls how much it does by itself | — | — | — | **Yes**: three levels, pause per site |
| Undo is exact | — | — | Varies | **Yes**, checked automatically on every build |
| A study to-do list with a timer per task, and a nudge when attention drifts | No | No | No | **Yes**: names the task, takes you back to where you were; learns if you don't want it |
| Its own look | — | — | Fixed | **Comfort is personal: pick your theme** (three themes, light, dark or match system) |
| Data leaves the device | — | — | Varies | **Never** (no network requests) |

Use the wording above carefully: we have not measured reading speed or
comprehension yet. That is the user study (no extension vs static settings vs
AdaptLens; reading time, comprehension, NASA-TLX, SUS). Present the table as
*capabilities*, not as measured results.

---

## 4. An 8-minute demo script

| Time | Scene | What happens on screen |
|---|---|---|
| 0:00–0:45 | Problem | Left window: the dense article and the cluttered page. "Reading here is hard work, and the right help differs from person to person." |
| 0:45–2:00 | Scene 1 | Right window: AdaptLens suggests, says why, and applies on Turn on. Purple badge. |
| 2:00–2:40 | Scene 2 | Undo; the dashboard shows what was learned. |
| 2:40–3:20 | Scene 1b | Hard-parts map: hover a mark for the reason, click to jump; long guide shows marks only at the dense parts. |
| 3:20–4:20 | Scene 1c | Explain: definition of "sedimentation", Explain more, a sentence at Simple, one follow-up. |
| 4:20–5:00 | Scene 1d (replaces 3) | Cluttered page: Alt+Shift+K "this is too cluttered" → focus mode with the reason; Undo; "hmm" → "Did you mean…?". |
| 5:00–6:10 | Scene 7 | Automatic mode: act out struggling; AdaptLens applies the ruler with a reason. |
| 6:10–6:40 | Scene 6 or 8 | Low vision on MDN, or reader view on BBC (pick one). |
| 6:40–7:20 | Scene 9 | Pause (grey II), Network tab empty, export file. |
| 7:20–7:50 | Close | Comparison table; what's next (spoken requests, session summaries). |

Rehearse scene 7 twice beforehand: it depends on scrolling back clearly
(End/Home in a narrow window works reliably).

---

## 5. Screenshots to capture (before / after pairs)

Take each pair at the same window size and scroll position. Save them in
`docs/screenshots/` (create the folder) with these names:

| File names | Page | "After" state |
|---|---|---|
| `01-dense-before.png`, `01-dense-suggestion.png`, `01-dense-after.png` | Dense article | Suggestion card visible; then after Turn on with the toast |
| `02-cluttered-before.png`, `02-cluttered-focus.png` | Cluttered page | Focus mode on |
| `03-wiki-before.png`, `03-wiki-ruler.png` | Wikipedia "Dyslexia" | Reading ruler on |
| `04-wiki-dyslexia-profile.png` | Wikipedia "Dyslexia" | Dyslexia-friendly preset |
| `05-mdn-before.png`, `05-mdn-lowvision.png` | MDN `<p>` page | Low-vision mode, Tab focus on a link |
| `06-bbc-before.png`, `06-bbc-reader.png` | BBC article | Reader view open |
| `07-auto-toast.png` | Dense article (narrow) | Automatic change toast + feature panel showing "struggling" |
| `01b-dense-hardparts.png`, `01b-dense-hardparts-hover.png`, `01b-long-hardparts.png` | Dense article; long guide | Rail with 3 marks; hover card on mark 2; long guide with one mark turned grey (read) |
| `01c-explain-definition.png`, `01c-explain-answer.png`, `01c-explain-followup.png` | Dense article | Card with the definition of "sedimentation"; after Explain more; after one follow-up |
| `08-popup.png`, `08-popup-lastchange.png` | Popup | Normal (now with **Restore this page** above Pause); then with "Last change by AdaptLens" |
| `09-badges.png` | Toolbar | Blue "1", teal "1", grey "II" (three crops) |
| `10-dashboard-learned.png`, `10-dashboard-activity.png` | Dashboard | Learned table; activity log |
| `11-onboarding-permissions.png` | Onboarding step 1 | Permission explanations |

Windows: Win + Shift + S for a region. For a full page, F12 → Ctrl+Shift+P →
"Capture full size screenshot".

---

## 6. If something goes wrong live

| Problem | Quick fix |
|---|---|
| Anything looks wrong on the page (stuck card, odd layout, speech won't stop) | Press **Alt+Shift+Z** (or popup → **Restore this page**): everything AdaptLens did on the page is undone at once. Then carry on with the next scene. |
| A feature misbehaves repeatedly | Dashboard `#developer` → untick it. It disappears from the popup and the page at once; skip that scene. |
| No suggestion appears | Read the panel's Decision row aloud, then reload the tab (resets cooldowns and the 3-per-page limit). If it says "below suggest bar", reset what AdaptLens learned on the dashboard. |
| Explain card says "Loading on-device model…" | First use after a Chrome restart: wait up to 10 s and keep talking. Warm it up before the demo by explaining one word. |
| Sample pages don't load | The `npm run samples` terminal was closed: start it again. |
| Popup says "isn't running on this page" | Click **Reload tab**. |
| A real site looks different from rehearsal | Real sites change daily. Switch to the matching sample page. |
| Automatic mode doesn't fire | Check the popup says **Make changes for me** and the window is narrow, then do End/Home more firmly. Or show scene 1 (suggestion) instead and explain. |
