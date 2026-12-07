# Labelling mode: collecting pilot data

Labelling mode (M3) gives us the labelled data that the difficulty classifier
(M4) is trained on.

## How to collect

1. In the popup, open **Research tools** and tick **Labelling mode**.
2. Read normally. After about 60 seconds of active reading (tab visible, some
   mouse/key/scroll input in the last 30 s), a small box asks
   **"Is this section hard to read?"**. Answer **Yes** or **No**. **Not now**,
   Escape, or ignoring it for 30 s skips the question without storing anything.
3. Open the dashboard (popup → *Open dashboard*) and click **Export JSON**. This
   saves `adaptlens-labels-YYYY-MM-DD.json`.
4. Put the files in `ml/data/pilot/`. That folder is git-ignored: pilot data is
   personal and is not committed.

Tips for useful data: read a mix of easy pages (news, blogs) and hard ones
(papers, legal text, dense docs). Answer honestly for the paragraphs on
screen, not the page as a whole. Aim for at least 50 answers per person, with
both Yes and No answers.

## Export format (`formatVersion` 1)

```json
{
  "format": "adaptlens-labels",
  "formatVersion": 1,
  "exportedAt": "2026-12-07T12:00:00.000Z",
  "featureVersion": 1,
  "featureNames": ["scrollBacksPerMin", "secondsPer100Words", "…14 names…"],
  "featureRanges": { "scrollBacksPerMin": { "min": 0, "max": 6 }, "…": {} },
  "samples": [
    {
      "id": "uuid",
      "createdAt": "2026-12-07T11:58:03.120Z",
      "site": "en.wikipedia.org",
      "label": 1,
      "featureVersion": 1,
      "features": [0.33, 0.41, "…14 numbers in 0–1, in featureNames order…"],
      "raw": { "scrollBacksPerMin": 2, "secondsPer100Words": 49.2, "…": 0 },
      "activeAdaptations": ["reading-profile"]
    }
  ]
}
```

- `label`: 1 = "Yes, hard to read", 0 = "No".
- `features`: normalised values (0–1). Feed these to training as X, in the
  order of `featureNames`.
- `raw`: the same values before normalisation, for plots and sanity checks.
- `featureRanges`: the fixed min/max used to normalise (values outside are
  clamped).
- `activeAdaptations`: what AdaptLens had switched on at that moment. Training
  may want to drop or separate these samples, because adaptations change the
  page (for example focus mode lowers `distractions`).
- **Reject samples whose `featureVersion` differs from the one you train on.**
  The list or ranges have changed since then.

What is never in the file: page text, selected text, full URLs (only the
hostname), or anything typed.

The meaning of each feature is in `src/shared/feature-schema.ts` and
`docs/decisions.md` (M3 section).
