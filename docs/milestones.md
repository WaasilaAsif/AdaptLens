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
- `tests/e2e` and `playwright.config.ts` are not type-checked by `npm run typecheck` (they need `@types/node`, pending approval).
- E2E tests cannot launch Chromium from the sandboxed assistant shell; run `npm run test:e2e` in a normal terminal.
