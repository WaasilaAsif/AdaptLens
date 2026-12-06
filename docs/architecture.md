# Architecture

> Stub. Filled in at M7 with the component diagram and data flow.

## Runtime contexts (M1)

| Context | Entry | Can do | Cannot do |
|---|---|---|---|
| Content script | `src/content/index.ts` | Read and restyle the page, observe interaction | Call `chrome.action`, open extension pages |
| Service worker | `src/background/service-worker.ts` | Badge, open onboarding, route messages | Touch the DOM; keep state in memory (MV3 can stop it at any time) |
| Extension pages | `src/popup`, `src/dashboard`, `src/onboarding` | React UI over `chrome.storage.local` | — |

All three talk through the typed messages in `src/shared/messages.ts` and share
state through `src/shared/storage.ts` (`chrome.storage.local` only).

The content script is registered on `<all_urls>` but stays inert until
`settings.consented` is true (set by onboarding). Pages already open when
consent is given start immediately via `chrome.storage.onChanged`.
