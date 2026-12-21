# Presenting AdaptLens as a story (the dramatic version)

A copy of `compare-present.md` rebuilt around one storyline, so every big
moment happens **on cue** instead of "whenever the bandit feels like it".

**Why it needs a story.** On a fresh install AdaptLens knows nothing about the
reader, so it tries things (often the reading ruler) and learns from what is
kept or undone. That's correct, but it takes days of use, and a demo has 12
minutes. So before the talk you load the **history of one reader**, Sana, with
a console snippet. The extension's code is not changed at all: the snippet only
writes the same counts AdaptLens would have learned by itself after weeks of
use. Everything that happens on stage is AdaptLens's real behaviour given that
history.

| File | When | What it does |
|---|---|---|
| `demo/act-1.js` | 15 min before the talk | Sana's history: keeps **reader view** when a page looks hard; keeps **dyslexia-friendly text** when really struggling; "too cluttered" → **focus mode**; "losing my place" → **reading ruler**. Level: Suggest changes. Feature panel on. |
| `demo/act-2.js` | Just before act 2 | "A week later": no more suggestions just because a page looks hard, only help when Sana really struggles; level **Make changes for me**. |
| `demo/after-demo.js` | After the talk | Back to normal: Suggest changes, panel off, demo history forgotten. |

All three are pasted into the **service worker console** (section 1). The
storyline is rehearsed automatically by `tests/demo/demo-story.spec.ts`: run
it the night before (section 1); it must say **7 passed**.

**Be open about it on stage** (examiners like this, it isn't a weakness):
"Learning this live takes weeks, so we've loaded a month of Sana's history.
What you'll see is how AdaptLens behaves for *Sana*. A different reader would
get different help." If asked "is it staged?": "The history is; the
behaviour isn't. Undo anything and it learns from that too, live."

---

## The four moments the audience should remember

1. **Hands off.** You don't touch anything. Ten seconds later AdaptLens says
   "Try reader view?"; one click and the wall of text becomes a clean page.
   Then it reads the article aloud.
2. **Say it your way.** "ads hatao please" (Urdu) and the clutter vanishes.
   "safha besyar roshan ast" (Farsi) and the page dims to warm colours.
3. **A week later.** You struggle (scroll back up to re-read), and AdaptLens
   switches the whole page to the dyslexia font **by itself**, and says why.
4. **One key puts it all back.** Alt+Shift+Z; the Network tab shows nothing
   left the laptop.

---

## 1. Setup

### The night before (30 min)

Everything in `compare-present.md` section 1 "The night before" (build, two
Chrome profiles, shortcuts, Gemini Nano ready, voices, input-language hot keys
off, Do not disturb, backup video). Then rehearse the story automatically:

```powershell
npm run build
```

```powershell
npx playwright test -c playwright.demo.config.ts
```

It opens its own Chrome, plays both acts and prints how long each moment
took, ending with **7 passed** (about 1 minute). Anything else: don't present
the story; use `compare-present.md` instead and tell the team.

Rehearse the live run twice yourself, act 2 three times.

### 15 minutes before

| ✓ | Do this |
|---|---|
| [ ] | Terminal: `npm run samples`, leave it open, minimised. http://localhost:5500 opens. |
| [ ] | `chrome://extensions` → AdaptLens → reload (↻). |
| [ ] | **With** profile, dashboard: onboarding done, **no reading needs ticked**. Add `#developer` to the dashboard address → **Use the demo profile**. Appearance: **Ink & Teal, Light**. |
| [ ] | Warm up Gemini Nano: dense article → double-click a word → **Explain** → **Explain more**, wait for the answer, Esc. |
| [ ] | **Load act 1.** `chrome://extensions` → AdaptLens → click the blue **service worker** link → **Console** tab. Open `demo/act-1.js` in Notepad, Ctrl+A, Ctrl+C, paste in the console, Enter. It must print **"Act 1 ready…"**. |
| [ ] | First paste ever in that console? Chrome refuses and asks you to type `allow pasting`: type it, Enter, then paste again. |
| [ ] | Leave that console window open behind Chrome, with `demo/act-2.js` open in Notepad next to it. **Don't run act 2 yet.** |
| [ ] | Open the tabs in both windows: `dense-article.html`, `long-article.html`, `cluttered.html`, and a blank tab. |
| [ ] | Without on the left (Win + ←), With on the right (Win + →). 100 % zoom (125 % for a big room). Pin the AdaptLens icon. |
| [ ] | **Alt+Shift+Z, then F5** on every right-hand tab. |

**From now on, don't** press "Reset what AdaptLens learned", don't tick
reading needs, and don't rerun onboarding: each one replaces Sana's history.
If it happens anyway, paste act 1 again and F5.

Two habits, as always: **Alt+Shift+Z then F5 before each scene**, and **click
once in the page text before any Alt+Shift shortcut**.

---

## 2. The show

### Opening (30 s): the wall of text

**Left window**, dense article. Scroll slowly.

**Say:** "This is Sana's reading for tomorrow. Sana has dyslexia. Long
lines, long sentences, sidebars. Plain Chrome sees nothing wrong. Let's give
Sana AdaptLens."

---

### ACT 1: AdaptLens knows Sana

#### Scene 1. Hands off (60 s), moment 1

**Right window**, dense article: **F5**, click once in the text, then put
your hands up, away from the laptop.

**Say while waiting:** "I'm not touching anything. AdaptLens has just
measured this page: line length, sentence length, readability, clutter. Watch
the bottom-right corner."

| At | Audience sees |
|---|---|
| about 10 s | The card: **"Try reader view? It gives just the article in a clean layout."** with **Why: this page looks hard to read**, and **Turn on / Not now / Don't suggest this**. |
| Click **Turn on** | The page becomes a full-screen reader: title and text only, comfortable width. |
| Click **Read aloud** in the reader's top bar | A voice reads the article; the sentence being read is highlighted and the page follows it. |
| **Esc** | Reading stops. A second **Esc** closes reader view; you're back where you were. |

**Say:** "It offered, it didn't take over, and it said why. And why reader
view? Because on pages like this, Sana always keeps reader view. A different
reader would be offered something else. The voice is installed on this laptop;
nothing went online."

**Point at the feature panel** (top-right), Decision row: "suggest: benefit
… ≥ suggest bar". "Its reasoning, live: how likely Sana is to struggle here,
times how likely Sana keeps this change."

**If it fails:**
- No card after 20 s → read the Decision row aloud, then Alt+Shift+Z, F5,
  click in the text, hands off again.
- The card offers the **ruler** (or something else) → act 1 isn't loaded:
  paste it again, F5.
- "No article found on this page" → you're not on the dense article.

#### Scene 2. The hard-parts map (30 s)

**Right window**, dense article (Alt+Shift+Z, F5), then `long-article.html`.

| Audience sees |
|---|
| Thin marks at the right edge. Hover one: "Hard part 2 of 3: long sentences and long words". Click: the page jumps there and the paragraph glows briefly. On the long guide, marks sit only beside the dense, technical paragraphs. |

**Say:** "AdaptLens warns Sana *before* Sana gets stuck: a map of where this
page gets hard, and why."

**If it fails:** no marks → F5. Still none → skip.

A reader view card may appear on these pages too after 10 s: that's
AdaptLens being consistent with Sana's history. Click **Not now**.

#### Scene 3. Explain this (60 s)

**Right window**, dense article.

| Audience sees |
|---|
| Double-click "sedimentation" → **Explain**: a one-line meaning at once (the dictionary inside the extension). **Explain more**: the explanation streams in, in the context of this paragraph, from Gemini Nano on this laptop. Switch to **Simple**. Ask "why does that matter?". |

**Say:** "No new tab, no search, nothing sent anywhere. It even learns how
much detail Sana likes."

**If it fails:** "needs Chrome's on-device model" → show the definition only
and say the explanation needs Gemini Nano. Stuck → Alt+Shift+Z.

#### Scene 4. Say it your way (75 s), moment 2

**Right window**, `cluttered.html`, click in the text. Every line below:
**Alt+Shift+K**, type, **Enter**. Use **exactly** these phrases (each one is
rehearsed).

| Type | Audience sees |
|---|---|
| `this is too cluttered` | Adverts, sidebars and the "Wait!" pop-up vanish (focus mode). Toast: "because you asked". |
| `focus mode band karo` | Focus mode switches off: "Focus mode is off." |
| `ads hatao please` | The clutter vanishes again, from Urdu. |
| `bargard` | Undone, from Farsi. |
| `safha besyar roshan ast` | The page dims to warm, soft colours (migraine-friendly mode). |
| `wapis kardo` | Undone, from Urdu. |
| `text bara karo` | White on black, 150 % bigger (low-vision mode). |
| `undo` | Back to normal. |
| `i keep losing my place` | The reading ruler: the page dims except the line under the mouse. Alt+Shift+Z. |
| `hmm` | "Did you mean…?" with three guesses. Esc. |

**Say:** "Sana doesn't need to know what 'focus mode' is called, or where it
is. English, Urdu or Farsi, a small model on the laptop works out what Sana
means; when it isn't sure, it asks instead of guessing. And 'too cluttered'
gives focus mode because that's what Sana keeps."

**If it fails:** nothing opens → click in the page text. Urdu letters appear →
Win + Space back to English. A wrong guess → Undo on the toast: "and that's
exactly what it learns from".

#### Scene 5. Study session (60 s)

**Right window**, `long-article.html`, click in the text.

| Do | Audience sees |
|---|---|
| Alt+Shift+K → `timer laga do` | The to-do list opens. |
| Type `Read about soil, 15 min` Enter, `Make notes on section 2` Enter, click **Start: Read about soil** | Focus mode on, timer card bottom-right. |
| Scroll a little, switch to the blank tab for 20 s (keep talking), come back | "Lost the thread? You were on 'Read about soil'." **Back to it** scrolls to the paragraph. |
| **Done** → **Start next** | The next task starts. Then Alt+Shift+Z. |

**Say:** "When Sana drifts, it nudges Sana back to the exact task and place.
Say 'Not now' and the nudges come less often."

**If it fails:** no nudge after 5 s → say what it would show, click **Done**.

#### Scene 6. Highlights and notes (30 s, optional)

Dense article: select a sentence → **Highlight**; another → **Add note** →
"exam!" → Save. F5: both come back. "The page's text is never changed."

---

### ACT 2: a week later (moment 3)

**Switch to the console window** (Alt+Tab). Paste `demo/act-2.js`, Enter. It
prints **"Act 2 ready"**. Back to Chrome.

**Say while doing it:** "A week has passed. Sana trusts AdaptLens now and
has let it make changes by itself." Open the popup: it shows **Make changes
for me**. Close the popup.

**Right window**: Win + ← (half screen, so the page scrolls a lot), dense
article, **F5**, click once in the text. **Wait 10 s** ("it waits for the
page to settle"), then:

**Press End, count one, Home, count one** and repeat for 10–20 s. Say:
"Sana is stuck. Reading down, jumping back up to re-read, again and again."

| Audience sees |
|---|
| The feature panel: **Struggling now** climbs to **struggling**. |
| The **whole page switches by itself** to the dyslexia-friendly font, wide spacing, shorter lines, a soft background. |
| The toast: **"AdaptLens turned on easier-to-read text on this tab because you…"**, with **Undo**. |

Stop scrolling. Let it land (3 s of silence works).

**Say:** "Nobody clicked anything. It acted by itself only because two things
were true at once: Sana's own behaviour showed struggle, and it had learned
this is what Sana keeps. Without both, it only suggests, or stays quiet."

Click **Undo** straight away (the toast fades after 15 s): the page goes back exactly. "And if it's wrong, one click,
and that undo is learned."

Popup → **Suggest changes** (so nothing else happens by itself).

**If it fails:**
- Nothing after 30 s → read the Decision row aloud.
  - "page just opened" → keep going.
  - "you are typing" → click in the text.
  - "cooling down" → F5, wait 10 s, start again.
- The window is full width → Win + ← first (End/Home must move the page a long way).
- It suggests instead of acting → act 2 wasn't run (the popup shows Suggest changes): paste it, F5.

---

### Finale (60 s), moment 4

| Do | Audience sees |
|---|---|
| Popup: turn on **Focus mode** and **Low-vision mode** | Big change. |
| **Alt+Shift+Z** | Everything AdaptLens did is undone at once. "The panic button." |
| F12 → **Network**, use AdaptLens for a moment | Only the page's own files and `chrome-extension://` files. "Nothing left this laptop." F12 to close. |
| Dashboard → **What AdaptLens has learned** | Sana's history (the numbers we loaded plus today's undos). "Sana can see all of it, reset it, export it or delete it." |
| Dashboard → Appearance: **Reading Room**, then **Dark**, then back | The whole UI follows. |

**Say:** "Everything you saw ran on this laptop. No account, no server, no
analytics. Sana is in charge of how much it does, and can take all of it
back with one key."

**Close:** the comparison slide (`compare-present.md` section 4).

---

## 3. Running order

### Full, about 12 minutes

| Time | Part | Page |
|---|---|---|
| 0:00–0:30 | Opening | left: dense |
| 0:30–1:30 | Scene 1: hands off, reader view, read aloud | dense |
| 1:30–2:00 | Scene 2: hard-parts map | dense, long |
| 2:00–3:00 | Scene 3: Explain | dense |
| 3:00–4:15 | Scene 4: own words, 3 languages | cluttered |
| 4:15–5:15 | Scene 5: study session | long |
| 5:15–5:45 | Scene 6: highlights (optional) | dense |
| 5:45–7:15 | **Act 2**: it acts by itself | dense, half screen |
| 7:15–8:15 | Finale | any + dashboard |
| 8:15–9:00 | Comparison slide, questions | slide |

That leaves about 3 minutes spare for questions or a slow moment. With time
left over, show the popup's adaptations one by one (`compare-present.md`
scene 3) before act 2.

### Short, about 6 minutes

Opening, scene 1, scene 4 (first four phrases only), act 2, finale (Alt+Shift+Z
and Network only).

### Order rules (don't swap these)

- **Act 1 before everything.** Scene 1 needs it.
- **Act 2 only at act 2.** Afterwards nothing is suggested just because a
  page looks hard, so every act 1 scene must come before it.
- After act 2: popup → **Suggest changes**.
- Never click **Reset what AdaptLens learned** or **Delete everything** during
  the talk.

---

## 4. If something goes wrong live

| Problem | Quick fix |
|---|---|
| Anything odd on the page | **Alt+Shift+Z**, F5, carry on. |
| The console says `chrome.storage` is undefined | You pasted into the **page's** console (F12). Use the **service worker** console from `chrome://extensions`. |
| The console refuses the paste | Type `allow pasting`, Enter, paste again. |
| Scene 1 offers the ruler, not reader view | Act 1 isn't loaded (or was reset): paste act 1, F5. |
| No card at all | Read the Decision row aloud, then F5. |
| Changes happen by themselves in act 1 | Act 2 was run too early: paste act 1 again (it sets Suggest changes), F5. |
| A shortcut does nothing | Click in the page text first. |
| Urdu or Farsi letters when typing | Win + Space back to English. |
| Sample pages don't load | Restart `npm run samples`. |
| Extension seems dead | `chrome://extensions` → reload (↻). That keeps Sana's history. F5 the page. |
| Laptop or projector fails | Play the backup video. |

---

## 5. After the demo

In the same service worker console, paste `demo/after-demo.js`, Enter:
"Back to normal". (Same as dashboard → Reset what AdaptLens learned plus
popup → Suggest changes and the feature panel off.)
