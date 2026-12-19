# M8 — annotations

Highlights, notes and "Flag a problem". Started by `src/content/index.ts` while
AdaptLens runs on a page (consented, not paused).

| File | Role |
|---|---|
| `anchor.ts` | Text-quote anchoring: stores the words plus 32 characters of context, finds the best match again |
| `highlights.ts` | Draws highlights with the CSS Custom Highlight API (no DOM changes); hit-testing for clicks |
| `toolbar.ts` | Selection toolbar (Highlight / Add note) and the note card |
| `flagger.ts` | Element picker (mouse or keyboard) and the "What's the problem?" form |
| `index.ts` | Wires them to storage (`annotations` key), re-anchors after page re-renders |

Design reasons and limits: `docs/decisions.md`, section M8.
