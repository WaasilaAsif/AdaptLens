# Milestones log

## M1 — Scaffold (2026-12-06)

**Built**
- Vite 8 + CRXJS 3 + TypeScript (strict) + React 19 project; folder structure as in README.
- MV3 manifest with `storage`, `activeTab`, `scripting` and a content script on `<all_urls>`.
- Typed messages (`PING`, `CONTENT_READY`, `SET_BADGE`) with runtime validation; service worker routing.
- Typed `chrome.storage.local` helpers with defaults and change listener.
- Content script gated on onboarding consent; logs `AdaptLens active`.
- Popup (status + background check), dashboard placeholder, minimal onboarding with consent.
- Sample pages (dense article, cluttered page, SPA) and a no-dependency local server.
- Vitest unit tests (messages, storage) and a Playwright E2E test that loads the unpacked build.

**Known issues**
- Placeholders only for sensing, interventions, intelligence and in-page UI.
- Onboarding is minimal; stated needs and full permission explanations come in M6.
- E2E tests cannot launch Chromium from the sandboxed assistant shell; run `npm run test:e2e` in a normal terminal.

## M2 — Interventions (2026-12-06)

**Built**
- Intervention contract and registry; shared DOM helpers (stylesheets, root flags, shadow hosts, markers).
- Reading profile: font (bundled Atkinson Hyperlegible Next / OpenDyslexic, or system fonts), letter/word
  spacing, line height, max line width, soft contrast; presets Comfortable / Spacious / Dyslexia-friendly.
- Focus mode: hides sidebars, ads, floating overlays; unsticks sticky headers (option: hide); pauses
  autoplay; optional 15/25/45-minute timed session with a Stop button.
- Reading ruler following mouse, keyboard focus and caret. Low-vision mode: 3 high-contrast themes,
  100–250 % magnification, strong focus outlines.
- Reader view (Readability) in a modal shadow-root dialog; clear message when no article is found.
- MutationObserver re-applies interventions after SPA re-renders.
- Popup: on/off per intervention with options; badge shows the number of active adaptations.
- Tests: 50 unit tests (jsdom) incl. exact-undo on every sample; 12 E2E tests driving the real popup.

**Known issues**
- Focus-mode heuristics are rule-based; obfuscated ad markup will be missed (real-site check in M7).
- jsdom does not support `position: sticky`; sticky headers are tested in Chromium (E2E) only.
- Extension resources are web-accessible, so sites could detect the extension (see decisions.md).

### M2 follow-up (2026-12-06)
- Adaptations (all but reader view) are saved and stay on in every tab, including new ones; changes apply live.
- Focus timer uses a shared end time; Stop / timeout ends focus mode in all tabs.
- Placeholder toolbar icon (16/32/48/128 px) from `scripts/make-icons.mjs`.
- `docs/testing.md`: full manual test plan.
- Tests: 56 unit tests, 14 E2E tests.

### Hardening after owner testing (2026-12-06)
- Fixed: pages failed with "Failed to fetch dynamically imported module" after a rebuild (stable build file names; see decisions.md).
- E2E fails on any extension error and positively checks the content script loaded (also before consent).
- Popup pings the page: "This page: running", or explains why not, with a Reload tab button when the script is missing.
- `npm run build:dev`: adds a 1-minute focus session for testing; absent from `npm run build`.
- `npm run check:undo`: automated undo-exactness report on samples and optional real URLs.
- Tests: 58 unit, 19 E2E.
