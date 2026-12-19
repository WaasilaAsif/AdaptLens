# Design review: AdaptLens's own UI themes

Demo phase, after feature C (2026-12-19). The violet accent is gone. The reader picks
how AdaptLens itself looks (popup, dashboard, onboarding, on-page cards, rail,
Explain loader): three themes, each light or dark, or "Match system". Light is the
default. Pages the reader visits keep their own look; adaptations (low vision,
migraine, reader view, reading profile, ruler) and the reader's highlight colours
are content, not theme, and do not change.

## How it is built

- `src/shared/theme.ts` holds the owner's base colours (background, text, accent per
  theme and mode) and derives every other colour from them: card surface, quiet
  text, borders, soft accent tints and their hover, the "you" colour (your own
  changes, badge), danger, the running dot, the note mark. Quiet text and borders
  are found by searching for the lightest mix of text into background that still
  passes (4.6:1 for quiet text against paper, card and soft tint; 3.1:1 for borders).
- `node scripts/build-themes.mjs` writes the token block in `src/shared/page.css`
  (between `themes:start` and `themes:end`). A unit test fails if it is out of date.
- Cards on pages get the same tokens through `TOKENS_CSS` (`hostThemeCss()`); each
  shadow host carries `data-theme` and `data-mode`. Migraine-friendly mode forces
  the dark set on AdaptLens's own cards, so they don't glare over a dimmed page.
- The toolbar badge uses the theme's light accent (AdaptLens changed it) and "you"
  colour (you changed it), with white text.
- A unit test (`tests/unit/theme.test.ts`) fails on any hex or rgb colour in `src/`
  outside `theme.ts`, the adaptations and the reader's highlight colours.

## Contrast, every theme × mode

All pairs are checked in `tests/unit/theme.test.ts` (22 pairs per theme × mode,
plus the badge and the rail). Text needs 4.5:1; borders, focus rings and the
running dot need 3:1. **None of the owner's base colours failed, so none were
changed.** Two derived things were adjusted:

- **Rail marks at rest:** 60 % opacity → **75 %**. At 60 % the teal reached only
  2.7:1 on a white page; at 75 % every light theme reaches at least 3.6:1.
- **Dashboard highlight swatches** ("Highlights and notes"): the semi-transparent
  yellow/green/blue/pink turned muddy in dark mode with light text. They are now the
  same colours as solid fills with dark text (≥ 9.8:1), so they look the same in
  every theme.

| Theme | Mode | Text / paper | Quiet text / card | Accent / paper | Button text / accent | Text / soft tint | "You" / card | Danger / card | Border / card | Mark text / mark |
|---|---|---|---|---|---|---|---|---|---|---|
| Ink & Teal | light | 14.88 | 5.42 | 5.69 | 6.04 | 13.49 | 5.79 | 6.43 | 3.36 | 11.38 |
| Ink & Teal | dark | 14.25 | 6.99 | 8.58 | 8.58 | 8.27 | 7.46 | 9.13 | 3.17 | 11.38 |
| Reading Room | light | 14.46 | 5.27 | 5.76 | 6.29 | 13.42 | 5.73 | 6.36 | 3.39 | 11.40 |
| Reading Room | dark | 14.25 | 7.15 | 9.01 | 9.01 | 8.10 | 7.46 | 9.13 | 3.17 | 11.40 |
| Ink Blue | light | 15.25 | 5.45 | 8.01 | 8.66 | 13.76 | 6.18 | 6.38 | 3.33 | 9.83 |
| Ink Blue | dark | 14.25 | 6.99 | 8.20 | 8.20 | 8.29 | 9.24 | 9.13 | 3.17 | 9.83 |

## Impeccable check

`impeccable detect` on the Explain card, hard-parts rail and command box (their
shadow HTML, dumped from a real page) flagged one problem before the theme work:
cramped padding in the Explain card's depth control. Fixed (patch C-06); a rerun
was clean.

## Screenshots

Taken by a temporary Playwright spec (deleted afterwards) on the built extension,
dense sample article, 1280 × 800. Files in `docs/screenshots/themes/`, named
`<theme>-<mode>-<surface>.png`. The rail crop shows the page's own colours around
the mark; only the mark and its card follow the theme.

### Ink & Teal

| Surface | Light | Dark |
|---|---|---|
| Dashboard (top) | ![Ink & Teal light, Dashboard (top)](screenshots/themes/ink-teal-light-dashboard.png) | ![Ink & Teal dark, Dashboard (top)](screenshots/themes/ink-teal-dark-dashboard.png) |
| Dashboard, Appearance | ![Ink & Teal light, Dashboard, Appearance](screenshots/themes/ink-teal-light-dashboard-appearance.png) | ![Ink & Teal dark, Dashboard, Appearance](screenshots/themes/ink-teal-dark-dashboard-appearance.png) |
| Popup | ![Ink & Teal light, Popup](screenshots/themes/ink-teal-light-popup.png) | ![Ink & Teal dark, Popup](screenshots/themes/ink-teal-dark-popup.png) |
| Command box (Beta label) | ![Ink & Teal light, Command box (Beta label)](screenshots/themes/ink-teal-light-command-box.png) | ![Ink & Teal dark, Command box (Beta label)](screenshots/themes/ink-teal-dark-command-box.png) |
| Toast | ![Ink & Teal light, Toast](screenshots/themes/ink-teal-light-toast.png) | ![Ink & Teal dark, Toast](screenshots/themes/ink-teal-dark-toast.png) |
| Selection toolbar | ![Ink & Teal light, Selection toolbar](screenshots/themes/ink-teal-light-selection-toolbar.png) | ![Ink & Teal dark, Selection toolbar](screenshots/themes/ink-teal-dark-selection-toolbar.png) |
| Explain card | ![Ink & Teal light, Explain card](screenshots/themes/ink-teal-light-explain-card.png) | ![Ink & Teal dark, Explain card](screenshots/themes/ink-teal-dark-explain-card.png) |
| Hard-parts rail, mark hovered | ![Ink & Teal light, Hard-parts rail, mark hovered](screenshots/themes/ink-teal-light-rail.png) | ![Ink & Teal dark, Hard-parts rail, mark hovered](screenshots/themes/ink-teal-dark-rail.png) |

### Reading Room

| Surface | Light | Dark |
|---|---|---|
| Dashboard (top) | ![Reading Room light, Dashboard (top)](screenshots/themes/reading-room-light-dashboard.png) | ![Reading Room dark, Dashboard (top)](screenshots/themes/reading-room-dark-dashboard.png) |
| Dashboard, Appearance | ![Reading Room light, Dashboard, Appearance](screenshots/themes/reading-room-light-dashboard-appearance.png) | ![Reading Room dark, Dashboard, Appearance](screenshots/themes/reading-room-dark-dashboard-appearance.png) |
| Popup | ![Reading Room light, Popup](screenshots/themes/reading-room-light-popup.png) | ![Reading Room dark, Popup](screenshots/themes/reading-room-dark-popup.png) |
| Command box (Beta label) | ![Reading Room light, Command box (Beta label)](screenshots/themes/reading-room-light-command-box.png) | ![Reading Room dark, Command box (Beta label)](screenshots/themes/reading-room-dark-command-box.png) |
| Toast | ![Reading Room light, Toast](screenshots/themes/reading-room-light-toast.png) | ![Reading Room dark, Toast](screenshots/themes/reading-room-dark-toast.png) |
| Selection toolbar | ![Reading Room light, Selection toolbar](screenshots/themes/reading-room-light-selection-toolbar.png) | ![Reading Room dark, Selection toolbar](screenshots/themes/reading-room-dark-selection-toolbar.png) |
| Explain card | ![Reading Room light, Explain card](screenshots/themes/reading-room-light-explain-card.png) | ![Reading Room dark, Explain card](screenshots/themes/reading-room-dark-explain-card.png) |
| Hard-parts rail, mark hovered | ![Reading Room light, Hard-parts rail, mark hovered](screenshots/themes/reading-room-light-rail.png) | ![Reading Room dark, Hard-parts rail, mark hovered](screenshots/themes/reading-room-dark-rail.png) |

### Ink Blue

| Surface | Light | Dark |
|---|---|---|
| Dashboard (top) | ![Ink Blue light, Dashboard (top)](screenshots/themes/ink-blue-light-dashboard.png) | ![Ink Blue dark, Dashboard (top)](screenshots/themes/ink-blue-dark-dashboard.png) |
| Dashboard, Appearance | ![Ink Blue light, Dashboard, Appearance](screenshots/themes/ink-blue-light-dashboard-appearance.png) | ![Ink Blue dark, Dashboard, Appearance](screenshots/themes/ink-blue-dark-dashboard-appearance.png) |
| Popup | ![Ink Blue light, Popup](screenshots/themes/ink-blue-light-popup.png) | ![Ink Blue dark, Popup](screenshots/themes/ink-blue-dark-popup.png) |
| Command box (Beta label) | ![Ink Blue light, Command box (Beta label)](screenshots/themes/ink-blue-light-command-box.png) | ![Ink Blue dark, Command box (Beta label)](screenshots/themes/ink-blue-dark-command-box.png) |
| Toast | ![Ink Blue light, Toast](screenshots/themes/ink-blue-light-toast.png) | ![Ink Blue dark, Toast](screenshots/themes/ink-blue-dark-toast.png) |
| Selection toolbar | ![Ink Blue light, Selection toolbar](screenshots/themes/ink-blue-light-selection-toolbar.png) | ![Ink Blue dark, Selection toolbar](screenshots/themes/ink-blue-dark-selection-toolbar.png) |
| Explain card | ![Ink Blue light, Explain card](screenshots/themes/ink-blue-light-explain-card.png) | ![Ink Blue dark, Explain card](screenshots/themes/ink-blue-dark-explain-card.png) |
| Hard-parts rail, mark hovered | ![Ink Blue light, Hard-parts rail, mark hovered](screenshots/themes/ink-blue-light-rail.png) | ![Ink Blue dark, Hard-parts rail, mark hovered](screenshots/themes/ink-blue-dark-rail.png) |

## Not covered here (F)

The full surface list for F (onboarding steps, every dashboard section, note card,
flag form, suggestion chip, focus timer, feature panel, read-aloud card, reader
view) gets the before/after pass in F, using the same themes.
