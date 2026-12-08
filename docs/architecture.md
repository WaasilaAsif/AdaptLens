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

## Interventions (M2)

```
popup ──TOGGLE_INTERVENTION──▶ content/index.ts ──▶ interventions/registry.ts ──▶ profiles | focus-mode | reading-ruler | low-vision | reader-view
  ▲                               │   │                                           (each: apply / undo / refresh)
  └──── state (active, options) ──┘   ├──SET_BADGE──▶ service worker (badge)
                                      └──starts/stops──▶ interventions/observer.ts (MutationObserver → refresh)
```

Files added beyond the README tree: `interventions/contract.ts` (shared contract
and helpers), `interventions/registry.ts`, `interventions/dom.ts`,
`interventions/fonts.ts`, `shared/defaults.ts`, `shared/page.css`.

## Sensing and prediction (M3–M4)

```
interaction.ts (events + 1 s samples, last 60 s) ─┐
page-analysis.ts (density, line length, Flesch,   ├─▶ features.ts (14 features, every 5 s, 0–1)
                  distractions; every 30 s)      ─┘        │
                                                           ├─▶ ui/debug-panel.ts   (research tool)
                                                           ├─▶ ui/label-prompt.ts  (labelling mode → storage.labels → dashboard export)
                                                           └─▶ content/prediction.ts
                                                                 ├─ intelligence/site-category.ts  (once per page)
                                                                 ├─ intelligence/classifier.ts     (ml/weights.json: page difficulty on load,
                                                                 │                                   struggle probability per vector)
                                                                 └─ intelligence/user-model.ts     (smoothed state + bucket; traits and
                                                                                                    learned preferences from storage.userModel,
                                                                                                    cold-start priors from rules.ts)
```

Files added beyond the README tree: `shared/feature-schema.ts` (feature
names, ranges, version), `shared/labels.ts` (export format),
`content/prediction.ts` (runs the M4 models on a tab),
`onboarding/TraitsForm.tsx` (stated needs, shared with the dashboard),
`ml/requirements.txt`.
