# M8.5 — read aloud

Select text and click **Read aloud** on the selection toolbar, press **Alt+Shift+R**, or click **Read aloud** in reader view.
The why, the maths and the limits are in `docs/decisions.md` (M8.5).

| File | Does |
|---|---|
| `index.ts` | Lifecycle (`startReadAloud` / `stopReadAloud`), shortcut, selection (also inside reader view), glue. |
| `sentences.ts` | Selection → flat text → sentences → DOM Ranges over the original text nodes. |
| `voices.ts` | On-device voices only (`localService === true`); picks one for the page language. |
| `player.ts` | One utterance per sentence; pause / speed / voice / skip; ignores events from cancelled utterances. |
| `highlight.ts` | Current sentence via the CSS Custom Highlight API (page or reader-view shadow root). |
| `controls.ts` | Bottom-right controls card and the "no on-device voice" card. |
| `settings.ts` | Remembered speed and voice, sanitised. |

The selection toolbar's button is wired in `features/annotations/index.ts` (`onReadAloud`).
