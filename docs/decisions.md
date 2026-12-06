# Decisions

Why each technique was chosen. Sections for `user-model.ts`, `classifier.ts`,
`bandit.ts` and `controller.ts` are added in M4–M5: what it does, why this
technique, the maths in plain words, and its limits.

## M1 — scaffold

- **Vite + CRXJS.** CRXJS reads `manifest.json` directly and bundles the
  content script, service worker and pages, so the manifest stays the single
  source of truth for entry points.
- **Consent gate in the content script, not dynamic registration.** A content
  script declared in the manifest runs from install. Registering it only after
  consent (`chrome.scripting.registerContentScripts`) would need separate host
  permissions. Instead the script checks `settings.consented` first and does
  nothing until it is true, which gives the README's "only after onboarding
  consent" behaviour with the minimal permission set.
- **Messages are validated at runtime** (`isMessage`) because Chrome types
  messages as `any`; the service worker never trusts their shape.
- **Sample pages are served over `http://localhost:5500`**, not `file://`,
  because content scripts skip `file://` pages unless the user enables
  "Allow access to file URLs".
- **E2E tests use Playwright's bundled Chromium.** Branded Chrome 137+ ignores
  `--load-extension`, so it cannot load the unpacked build in tests.
