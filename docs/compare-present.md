# Presenting AdaptLens: without vs with

How to show every AdaptLens feature by putting the **same page** side by
side: once in plain Chrome and once with AdaptLens. Each scene says what to
load, what the audience sees without the extension, what to do with it, what
to say, and what to do if it fails. The running order is in section 3, the
checklist in section 1 and the emergency fixes in section 6.

**Want every big moment to happen on cue?** Use the story version,
`docs/compare-present-dramatic.md`: it loads a reader's history first (reader
view on the dense article, the dyslexia font switched on by itself in act 2)
and is rehearsed by `npx playwright test -c playwright.demo.config.ts`. This
file stays the reference for every scene.

Rule of thumb for the whole presentation: **show the page first, then the
change, then the reason.** AdaptLens is not "a dark mode" or "a font
switcher". What makes it different is that it notices when reading gets hard,
offers or makes the right change for *this* person, says why, and learns from
Undo.

Two habits that prevent almost every live problem:

1. **Before every scene: Alt+Shift+Z, then F5.** Restore clears anything left
   from the scene before; the reload starts the page fresh (it also brings back
   the hard-parts map and resets the "3 suggestions per page" limit).
2. **Click once in the page text before any Alt+Shift shortcut.** The
   shortcuts only reach the page when the page has the keyboard focus, not
   the address bar or the popup.

Use the **sample pages** (`http://localhost:5500/...`) for every scene. They
work without internet and look the same every time. Real sites are optional
extras, marked as such.

---

## 1. Checklist

### The night before (30 min)

| ✓ | Do this | Why |
|---|---|---|
| [x] | `git switch main`, `git pull --ff-only origin main`, then `npm install` | The latest code, the right dependencies. |
| [x] | `npm run build`. Then `chrome://extensions` → AdaptLens → reload (↻). | The release build: the popup title has **no "(dev build)"** tag. |
| [ ] | Two Chrome profiles. **Without**: no extensions at all. **With**: AdaptLens only (switch off every other extension). | Other extensions can add their own UI, shortcuts or errors. |
| [ ] | `chrome://extensions/shortcuts` → AdaptLens shows **Alt+Shift+E** and **Alt+Shift+K**. | If another extension took a key, Chrome leaves it blank. Set it here. |
| [ ] | Dashboard → **On-device AI** says **Ready**. | "Explain more" needs Gemini Nano. Not ready: see scene 1c "If this fails". |
| [ ] | Windows Settings → Time & language → Speech → at least one voice (Microsoft David or Zira). | Read aloud only uses voices on the laptop. |
| [ ] | If an Urdu or Farsi keyboard is installed: Settings → Time & language → Typing → Advanced keyboard settings → **Input language hot keys** → "Between input languages" → **Not assigned**. | Otherwise **Left Alt+Shift switches the keyboard language** and the next thing you type comes out in Urdu or Farsi letters. Type Roman Urdu and Roman Farsi in the demo. |
| [ ] | Windows: **Do not disturb** on; close chat apps; plug in the charger. | No pop-ups over the demo, no battery saver slowing the laptop down. |
| [ ] | Rehearse the whole running order (section 3) twice, scene 7 three times. | Scene 7 depends on scrolling back clearly. |
| [ ] | Record a backup video of the full run (Win + Alt + R in Xbox Game Bar), and copy `dist/` to a USB stick. | If the laptop or projector fails, you still have something to show. |

### 15 minutes before

| ✓ | Do this |
|---|---|
| [ ] | Start the sample server in a terminal: `npm run samples` (leave the terminal open, minimised). Check http://localhost:5500 opens. |
| [ ] | **With** profile, dashboard: onboarding done, **no reading needs ticked**. **Reset what AdaptLens learned.** Then add `#developer` to the dashboard address → **Use the demo profile**. |
| [ ] | Dashboard → Appearance: **Ink & Teal, Light** (the most readable on a projector). |
| [ ] | Popup → **Suggest changes**. Popup → Research tools → **Show the feature panel on pages** on. Labelling mode off. |
| [ ] | Warm up Gemini Nano: open the dense article, double-click a word → **Explain** → **Explain more**, wait for the answer, Esc. (A cold model takes about 10 s; warm, the first word comes in 0.3 s.) |
| [ ] | Prepare scene 7, **but don't run it yet**: `chrome://extensions` → AdaptLens → **service worker** → Console. Paste the snippet from `docs/testing.md` phase 9 (`const fav = 'reading-ruler';`) and **do not press Enter**. Leave that window open behind Chrome. (Running it now would stop scene 1's suggestion: it says every change was undone when the reader is only "maybe" struggling.) |
| [ ] | Open the tabs in order, in both windows: `dense-article.html`, `long-article.html`, `cluttered.html`. Plus a blank tab (for scene 1e). |
| [ ] | Windows side by side: Without on the left (Win + ←), With on the right (Win + →). Both at 100 % zoom; 125 % if the back of the room can't read the cards. |
| [ ] | Pin the AdaptLens icon so the badge is visible. |
| [ ] | Close every Explain card, toast and timer: **Alt+Shift+Z** on each tab. |

---

## 2. Scenes

Each scene: load the same address in both windows, describe the left, then
act in the right. Times are for the right-hand part only.

### Scene 1: a hard article; AdaptLens notices and suggests (the core idea)

**Load:** http://localhost:5500/dense-article.html in both. Right window:
click once in the text, then wait. **Level:** Suggest changes.

| Without | With AdaptLens |
|---|---|
| A wall of text: lines run the full width of the window, long sentences, no help. Nothing happens however long you struggle. | After 10–20 s a card appears **bottom-right**: "Try …? It gives … Why: this page looks hard to read", with **Turn on / Not now / Don't suggest this**. The feature panel (top-right) shows page difficulty over 60 % and the Decision row explains the choice. |
| — | Click **Turn on** (or **Alt+Shift+A**, then Enter): the page changes. A toast says what changed and offers **Undo**. The toolbar badge shows "1". |

**Say:** "AdaptLens measured the page as it loaded: line length,
readability, clutter. It decided this page looks hard and *offered* help. It
didn't take over or steal the keyboard. Everything is computed on this laptop."

**Timing:** 45–60 s.

**If this fails:** no card after 30 s → read the Decision row aloud (it
always says why it is waiting), then Alt+Shift+Z, F5, click in the text. Still
nothing → "below suggest bar": dashboard → Reset what AdaptLens learned, F5.

### Scene 2: Undo is learned

**Continue** in the right window from scene 1.

| Without | With AdaptLens |
|---|---|
| (no equivalent) | Click **Undo** on the toast: the page goes back exactly. Open the dashboard → **What AdaptLens did and why**: "Suggested … because this page looks hard to read", "You turned on …", "You undid …". **What AdaptLens has learned** shows 1 undone for that adaptation on "sites like this". |

**Say:** "Every Undo is a lesson. Next time, on this kind of site, that
adaptation is less likely to be offered. The user can see, and reset,
everything it learned."

**Timing:** 30–40 s.

**If this fails:** the toast closed by itself (15 s) → popup → **Last change
by AdaptLens** → Undo. Same result.

### Scene 1b: the hard-parts map

**Load:** the dense article (Alt+Shift+Z, F5), then `long-article.html`.

| Without | With AdaptLens |
|---|---|
| The reader only finds out a paragraph is hard once they are stuck in it. | Thin marks at the right edge of the page (they widen when you point at one). Hover one: "Hard part 2 of 3", "Long sentences and long words". Click it: the page jumps there and the paragraph is tinted for a moment. |
| — | On the long guide, the marks sit only beside the dense, technical paragraphs. Stay on one part for about 10 s: its mark turns grey (read). |
| — | Keyboard: Tab from the top of the page reaches the first mark; Enter jumps there. |

**Say:** "AdaptLens scores every paragraph from sentence length, word length
and how tightly the text is packed, and marks the hardest parts of *this*
page. It's a map, so you can plan: skip ahead, or slow down when you get
there. Screen-reader users get the same list as buttons."

**Timing:** 40 s.

**If this fails:** no marks after 3 s → F5 (Alt+Shift+Z hides them until a
reload). Still nothing → dashboard `#developer`: is **Hard-parts map** ticked?
If not, skip the scene.

### Scene 1c: Explain this

**Load:** the dense article (warmed up in the checklist).

| Without | With AdaptLens |
|---|---|
| The reader meets "sedimentation", opens a new tab, searches, loses their place. | Double-click the word → **Explain** on the small toolbar: a card under it with a one-line meaning (WordNet, 82,000 words) at once. **Explain more**: the lens draws itself with "Reading the paragraph…", then the explanation streams in, in the context of this paragraph. |
| A long sentence stays hard. | Select a sentence → **Alt+Shift+E**. Switch the depth to **Simple**: two short sentences at most. Ask a follow-up: "why does that matter?". |

**Say:** "Like the AI in Chrome, but right next to the text and with
nothing sent anywhere: the definition comes from a word list inside the
extension, the explanation from Gemini Nano running on this laptop. The depth
is learned per kind of site, with the same bandit that picks adaptations. It
says plainly that the answer is AI-generated and may be wrong."

**Timing:** 60–75 s.

**If this fails:** "Loading on-device model…" for more than 10 s → keep
talking, it's a cold start. "Explain more needs Chrome's on-device model…" →
show the definition only and say the explanation needs Gemini Nano (dashboard →
On-device AI says why). Card stuck → Alt+Shift+Z.

### Scene 1d: ask in your own words (English, Urdu, Farsi)

**Load:** `cluttered.html` in both. Right window: click in the text.

| Without | With AdaptLens |
|---|---|
| The reader has to know that "focus mode" exists, where it is, and what it is called. | **Alt+Shift+K**, type `this is too cluttered`, Enter. Focus mode comes on (or, about one time in three for a new user, reader view: both answer "cluttered"); the toast says "because you asked: "this is too cluttered"". **Undo** on the toast. |
| Every tool has its own menu, in English only. | **Alt+Shift+K**, type `ads hatao please` (Roman Urdu) → the same request. Undo. Then `text bara karo` → bigger text (low-vision mode: white on black, 150 %). Then `undo`. |
| — | For Farsi: `safha besyar roshan ast` (the page is too bright) → migraine-friendly mode (dim, warm colours). `bargard` → undo. |
| Switching something off means finding its menu again. | **Alt+Shift+K** → `focus mode off` (or `focus mode band karo`, or just its name `focus mode` again): it switches off and says "Focus mode is off." The list marks what is on: "Focus mode (on): On here. Enter turns it off." |
| A request the tool doesn't understand fails silently. | Type `hmm` → "Did you mean…?" with three guesses. Pick one with the arrow keys: it runs, and the phrase is kept on this laptop as a training example. |

**Say:** "The reader says what's wrong in their own words, in English, Urdu
or Farsi; a small classifier on the laptop works out what they mean. It
doesn't switch features on directly: the request goes through the same bandit
and controller as everything else. 'Too cluttered' can mean focus mode or
reader view, and AdaptLens learns which one this person keeps. When it isn't
sure, it asks instead of guessing."

**Timing:** 45–60 s.

**Phrases checked against the trained model** (each one acts straight away;
use these, not new wordings, on stage):

| Language | Phrase | Does |
|---|---|---|
| English | `this is too cluttered`, `read this to me`, `make the text bigger`, `more contrast`, `it's too bright`, `explain this`, `i keep losing my place`, `set a timer`, `undo`, `restore the page` | focus mode / read aloud / bigger text / contrast / migraine / explain / ruler / study / undo / restore |
| Roman Urdu | `ads hatao please`, `text bara karo`, `roshni bohat ziada hai`, `iska matlab kia hai`, `focus karna hai`, `timer laga do`, `wapis kardo`, `sab kuch pehle jaisa kar do` | declutter / bigger text / too bright / explain / focus / study / undo / restore |
| Roman Farsi | `safha besyar roshan ast`, `matn ra kalan kon`, `in ra baram bekhan`, `hama pop up ha ra band kon`, `timer ra set kon`, `bargard` | too bright / bigger text / read aloud / declutter / study / undo |
| Switching off (any language) | an adaptation's name when it is on (`focus mode`), `turn off focus mode`, `ruler off`, `close reader view`, `stop reading`, `focus mode band karo`, `ruler hatao`, `focus mode ra khamosh kon` | that one adaptation off (or reading aloud stops) |

Avoid `make it easier to read`: the model is unsure (49 %) and asks
"Did you mean…?" instead. That's fine to show on purpose, not by accident.

**If this fails:** nothing opens on Alt+Shift+K → click in the page text
first, or check `chrome://extensions/shortcuts`. Letters come out in Urdu
script → the keyboard language switched (checklist): press Win + Space back to
English. A wrong guess → Undo on the toast and say "this is exactly what the
bandit learns from". "Explain" says select first → select a word, then ask.

### Scene 1e: study sessions (a to-do list, a timer, a nudge back)

**Load:** `long-article.html` in the right window. Click in the text.

| Without | With AdaptLens |
|---|---|
| A timer app, a list on paper and willpower; nothing notices when attention goes. | **Alt+Shift+K** → `set a timer` (or `timer laga do`), Enter: the to-do list opens with the cursor in **Add a task**. Type `Read about soil, 15 min`, Enter. Type `Make notes on section 2`, Enter. Click **Start: Read about soil**: focus mode comes on, the timer card (bottom-right) shows "Task: Read about soil" and the countdown. |
| Coming back from another tab, the reader has lost their place. | Scroll down a little. Switch to the blank tab for **20 s** (use the time to talk), come back: "Lost the thread? You were on 'Read about soil'." **Back to it** scrolls to the paragraph you were on. |
| Finishing a task means deciding what next. | **Done** on the timer card: "Done: Read about soil. Next: Make notes on section 2?" → **Start next** (it has the focus: Enter works). |

**Say:** "The coach uses signals AdaptLens already measures: coming back
after being away, tab switches, idle time, no progress down the page. The
nudge goes through the same controller as a suggestion, and 'Not now' counts
as undo, so a person who doesn't want nudges gets fewer."

**Timing:** 60–90 s.

**If this fails:** no nudge after coming back → wait 5 s (it checks every few
seconds), else say what it would show and click **Done**. `set a timer` opens
nothing → type `Start studying` (the exact name always works). Afterwards:
Alt+Shift+Z to end the session and switch focus mode off.

### Scene 3: the adaptations, one by one (popup)

A quick tour: each adaptation on and off from the popup, 10–20 s each. Show
the page, switch it on, say one line, switch it off (the page goes back
exactly).

| Adaptation | Load | What the audience sees | One line to say |
|---|---|---|---|
| **Focus mode** | `cluttered.html` | Sidebars, adverts and the "Wait!" promo disappear; a playing video pauses; the header no longer follows you down. The article is untouched and fills the space. | "It only hides things; it never deletes or rewrites the page's text. Off restores the page exactly; we check that on every build." |
| **Reading ruler** | dense article | The page is dimmed except a band about 1.5 lines tall that follows the mouse, the keyboard focus or the text cursor. | "For people who lose their place. It follows the keyboard too." |
| **Reading profile** | dense article | Preset **Dyslexia-friendly**: OpenDyslexic, line spacing 2, wider letter and word spacing, shorter lines, a soft background. Switch to **Comfortable**: Atkinson Hyperlegible. | "Fonts are inside the extension, nothing is downloaded. The preset you pick is remembered for when AdaptLens applies it itself." |
| **Low-vision mode** | dense article | White on black, 150 % browser zoom with the text re-wrapping, underlined links, a thick focus outline when you press Tab. | "Images keep their colours, and the focus outline is one you can actually see." |
| **Migraine-friendly mode** | dense article | Dim warm colours (no pure white or black), a warm tint, dimmed images, every animation stopped. Show **Colours: Soft light** and the **Warm tint** slider. AdaptLens's own cards go dark too. | "For light sensitivity and migraines: less glare, no motion." |
| **Reader view** | dense article | A full-screen reader with only the title and text. **Esc** closes it and returns you to where you were. | "Never applied by itself, only suggested, because it replaces how the page is shown." |

Optional, mention only: focus mode's **Timed session** (15 / 25 / 45 min):
a countdown card bottom-right, the same in every tab, ends by itself.

**Timing:** 90–120 s for all six; 45 s if you show focus mode, migraine and
reader view only.

**If this fails:** reader view says "No article found on this page" → you
are on the index or the cluttered page; use the dense article. Anything odd →
Alt+Shift+Z.

### Scene 11: read aloud

**Load:** the dense article. Speakers on, volume checked.

| Without | With AdaptLens |
|---|---|
| The reader reads it all themselves, or copies it into another app. | Select the first paragraph → **Read aloud** on the toolbar (or **Alt+Shift+R**). The sentence being read is highlighted and the page scrolls with it. The card bottom-right: "Sentence 1 of N", Back / Pause / Next / Stop, Speed, Pitch, Voice, Try voice. Change **Speed** to 1.5×: it applies at once. **Esc** stops. |
| — | Reader view **On** → **Read aloud** in its top bar: the article is read from its title, highlighted inside reader view. Esc stops reading; a second Esc closes reader view. |

**Say:** "Only voices installed on this laptop are used; Chrome's online
'Google' voices would send the text to Google, so AdaptLens never offers
them. Your speed, pitch and voice are remembered."

**Timing:** 30–45 s.

**If this fails:** no sound → check the volume and the projector audio; the
highlight still moves, so say what it does. "No voice on this computer" →
skip and mention the checklist step.

### Scene 12: highlights, notes and flagging a problem

**Load:** the dense article.

| Without | With AdaptLens |
|---|---|
| Notes go in another app, separate from the text. | Select a sentence → **Highlight** (or **Alt+Shift+H**): yellow. Select another → **Add note** → type "check this for the exam" → pick green → Save. Click the highlight later: the note opens. **F5**: the highlights come back. |
| A barrier on a site is reported, if at all, in an email nobody reads. | Popup → **Flag a problem** → point at a part of the page (or Tab to it) → click it → choose **Text is too small** → **Save flag**. |
| — | Dashboard → **Highlights and notes** (by page) and **Flagged problems** (by site). |

**Say:** "The page's text is never changed: highlights are drawn by the
browser over the text and found again after a reload. Flags collect the
barriers a person meets, per site, for an accessibility audit later. All of
it stays on this laptop."

**Timing:** 40–60 s.

**If this fails:** the toolbar doesn't appear → select again with the mouse
and let go (it appears on release). Highlights missing after F5 → wait a
second (they are re-found once the page settles).

### Scene 7: it acts by itself only once it has learned (automatic mode)

**Before the scene** (10 s, can be done while talking): in the service
worker console prepared in the checklist, press **Enter** (it prints
"done: reading-ruler"). Popup → **Make changes for me**. Feature panel on;
right window half screen.

**Load:** the dense article (Alt+Shift+Z, F5).

| Without | With AdaptLens |
|---|---|
| Struggle: press End, Home, End, Home… (scrolling back to re-read). Nothing happens. | The panel's "Struggling now" climbs over a few updates to **struggling**. AdaptLens switches the reading ruler on **by itself**. The toast: "AdaptLens turned on the reading ruler on this tab because you scrolled back to re-read several times and …". Undo is right there. |

**Say:** "The level of initiative is the user's choice: *Only when I ask*,
*Suggest changes*, or *Make changes for me*. Even on the highest level it
acts by itself only when two things are true: the reader's own behaviour shows
they are struggling, and it has learned that this person keeps this change.
We gave it that history beforehand, because learning it live takes several
sessions."

**Timing:** 60–70 s.

**If this fails:** nothing within 60 s → read the Decision row aloud (e.g.
"cooling down", "you are typing"), then F5 and End/Home more firmly in a
narrow window. Still nothing → say what would happen and show scene 1's
suggestion instead. **Afterwards:** popup → **Suggest changes** again.

### Scene 9: respecting the user (pause, restore, privacy, keyboard)

**In the right window:**

| Without | With AdaptLens |
|---|---|
| (no equivalent) | Turn on two adaptations, then press **Alt+Shift+Z**: everything AdaptLens did on the page is undone at once. "The panic button." |
| — | Popup → **Pause on localhost**: every change disappears on that site, the badge shows a grey **II**, and AdaptLens stops measuring there. Other sites are unaffected. **Resume** afterwards. |
| — | F12 → Network, use AdaptLens for a moment: the only entries are the page's own files and `chrome-extension://` files read from inside AdaptLens itself (fonts). Nothing goes to any server. |
| — | Dashboard → **Export all my data**: one JSON file with everything AdaptLens keeps (settings, learned counts, activity with site names only). Point at **Delete everything**, but **don't click it** (it switches AdaptLens off and needs onboarding again). |
| — | Everything works from the keyboard: show `cheat.md` or say the shortcuts (Alt+Shift+Z / A / K / E / H / R, Esc). |

**Say:** "All learning happens on the device. There is no account, no server
and no analytics. The user can pause it, undo all of it, export it or delete
it."

**Timing:** 45–60 s.

### Scene 13: themes

Dashboard → **Appearance**: switch **Ink & Teal → Reading Room → Ink Blue**,
then **Dark**. The popup, dashboard and every card on the page follow. Back to
**Ink & Teal, Light**.

**Say:** "Comfort is personal, so AdaptLens's own look is too. Every colour
pair is contrast-checked."

**Timing:** 15–20 s.

---

## 3. Running order

### Full run, about 12 minutes (every feature)

| Time | Scene | Page | Core idea |
|---|---|---|---|
| 0:00–0:40 | Problem | Left: dense article, cluttered page | "Reading here is hard work, and the right help differs from person to person." |
| 0:40–1:40 | 1 | dense | Notices, suggests, says why, applies on Turn on. |
| 1:40–2:15 | 2 | dense + dashboard | Undo; what it learned. |
| 2:15–2:55 | 1b | dense, long | Hard-parts map. |
| 2:55–4:05 | 1c | dense | Explain: definition, Explain more, Simple, a follow-up. |
| 4:05–5:00 | 1d | cluttered | Own words: English, Urdu, Farsi; "Did you mean…?". |
| 5:00–6:20 | 1e | long | `set a timer` → tasks → nudge → done → next. |
| 6:20–8:00 | 3 | cluttered, dense | Focus mode, ruler, profile, low vision, migraine, reader view. |
| 8:00–8:40 | 11 | dense | Read aloud. |
| 8:40–9:30 | 12 | dense + dashboard | Highlights, notes, flag a problem. |
| 9:30–10:40 | 7 | dense | Automatic mode. |
| 10:40–11:30 | 9 | any | Restore, pause, no network, export, keyboard. |
| 11:30–11:50 | 13 | dashboard | Themes. |
| 11:50–12:30 | Close | slide | Comparison table (section 4). |

### Short run, about 8 minutes

Keep 1, 2, 1b, 1c, 1d (English and one Urdu phrase), 1e, 7, 9. In scene 3
show focus mode and migraine only (30 s). Say one line each for read aloud,
highlights and themes while the timer in scene 1e runs ("you'll also find …
in the dashboard").

### Order rules (don't swap these)

- Scene 1 must come **before** the scene 7 snippet is run, and while the
  level is **Suggest changes**.
- Scene 7 sets **Make changes for me**: set it back to **Suggest changes**
  right after, or later scenes may get automatic changes.
- Scene 9's Pause: **Resume** before anything else.
- Never click **Delete everything** during the talk.

---

## 4. Comparison table (one slide)

| | Plain Chrome | Chrome's own tools (zoom, Reading mode) | A "static settings" extension | **AdaptLens** |
|---|---|---|---|---|
| Changes the page for readability | No | Partly: zoom, a separate reading panel | Yes, always the same change | Yes: reading profile, focus mode, ruler, low vision, migraine-friendly, reader view |
| Notices when reading gets hard | No | No | No | **Yes**: scrolling back, dwell time, zoom, selections, page difficulty, per paragraph |
| Chooses which change helps *this* person | — | — | No: the user must know what they need | **Yes**: learns from what you keep and undo, per kind of site |
| Explains why | — | — | — | **Yes**, in plain words, every time |
| Ask in your own words | No | No | No | **Yes**, in English, Urdu or Farsi; asks "Did you mean…?" when unsure |
| Explains words and passages next to the text | No | Separate AI panel | No | **Yes**, on-device: a definition at once, Gemini Nano for more, at a learned depth |
| Reads aloud with the place highlighted | Separate menu, online voices | — | Some | **Yes**, on-device voices only |
| Highlights, notes, flagging barriers | No | No | Some | **Yes**, the page text untouched |
| A study to-do list with a timer per task, and a nudge when attention drifts | No | No | No | **Yes**: names the task, takes you back; learns if you don't want it |
| User controls how much it does by itself | — | — | — | **Yes**: three levels, pause per site, Alt+Shift+Z undoes everything |
| Undo is exact | — | — | Varies | **Yes**, checked automatically on every build |
| Its own look | — | — | Fixed | Three themes, light, dark or match system |
| Data leaves the device | — | Varies | Varies | **Never** (no network requests) |

Use the wording carefully: we have not measured reading speed or
comprehension yet. That is the user study (no extension vs static settings vs
AdaptLens; reading time, comprehension, NASA-TLX, SUS). Present the table as
*capabilities*, not as measured results. If asked about the command box's
accuracy: about 64 % on phrases it has never seen (5-fold cross-validation,
476 phrases in three languages), which is why it asks "Did you mean…?" when
it isn't sure and learns from the answer. It is labelled **Beta**.

---

## 5. Screenshots to capture (before / after pairs)

Take each pair at the same window size and scroll position. Save them in
`docs/screenshots/`:

| File names | Page | "After" state |
|---|---|---|
| `01-dense-before.png`, `01-dense-suggestion.png`, `01-dense-after.png` | Dense article | Suggestion card; then after Turn on with the toast |
| `01b-dense-hardparts.png`, `01b-dense-hardparts-hover.png`, `01b-long-hardparts.png` | Dense article; long guide | Marks; hover card on mark 2; one mark grey (read) |
| `01c-explain-definition.png`, `01c-explain-answer.png` | Dense article | Definition of "sedimentation"; after Explain more |
| `01d-command-urdu.png` | Cluttered page | Command box with `ads hatao please` and the toast |
| `01e-study-list.png`, `01e-study-nudge.png` | Long guide | To-do list with two tasks; the "Lost the thread?" nudge |
| `02-cluttered-before.png`, `02-cluttered-focus.png` | Cluttered page | Focus mode on |
| `03-ruler.png`, `04-dyslexia-profile.png`, `05-lowvision.png`, `05b-migraine.png` | Dense article | Each adaptation on |
| `06-reader.png`, `11-read-aloud.png` | Dense article | Reader view; read aloud with the sentence highlighted |
| `12-highlights.png`, `12-flag.png` | Dense article | Two highlights and a note; the flag form |
| `07-auto-toast.png` | Dense article (narrow) | Automatic change toast + feature panel "struggling" |
| `09-badges.png`, `10-dashboard-learned.png`, `10-dashboard-activity.png` | Toolbar; dashboard | Badge states; learned table; activity log |

Windows: Win + Shift + S for a region. For a full page, F12 → Ctrl+Shift+P →
"Capture full size screenshot".

---

## 6. If something goes wrong live

| Problem | Quick fix |
|---|---|
| Anything looks wrong on the page (stuck card, odd layout, speech won't stop) | **Alt+Shift+Z** (or popup → **Restore this page**), then F5. Carry on with the next scene. |
| A shortcut does nothing | Click in the page text first (focus was in the address bar or popup). |
| Typed text comes out in Urdu or Farsi letters | Win + Space back to English (the keyboard language switched; see checklist). |
| A feature misbehaves repeatedly | Dashboard `#developer` → untick it. It disappears at once; skip that scene. |
| No suggestion appears | Read the panel's Decision row aloud, then F5. "Below suggest bar" → dashboard → Reset what AdaptLens learned. Was the scene 7 snippet run early? Then Reset and F5. |
| Changes happen by themselves when they shouldn't | The level is still **Make changes for me** from scene 7: popup → **Suggest changes**. |
| Explain card says "Loading on-device model…" | Cold start after a Chrome restart: wait up to 10 s and keep talking. |
| The command box picks the wrong thing | Undo on the toast; "this is what it learns from". Use a phrase from the scene 1d table. |
| Sample pages don't load | The `npm run samples` terminal was closed: start it again. |
| Popup says "isn't running on this page" | Click **Reload tab**. |
| The whole extension seems dead | `chrome://extensions` → AdaptLens → reload (↻), then F5 on the page. |
| Laptop, projector or Chrome fails | Play the backup video. |
