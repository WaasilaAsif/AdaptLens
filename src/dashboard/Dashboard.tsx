import { useEffect, useState } from 'react';
import { buildLabelExport, exportFileName, summariseLabels } from '../shared/labels';
import { clearLabels, getLabels, getSettings, onLabelsChanged, onSettingsChanged } from '../shared/storage';
import type { LabelledSample, Settings } from '../shared/types';
import { TraitsForm } from '../onboarding/TraitsForm';

// M3: labelled data from labelling mode (summary, export, delete).
// M6 adds: learned preferences per category, bandit success rates, reset,
// export and delete all data.
export function Dashboard() {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    void getSettings().then(setSettings);
    return onSettingsChanged(setSettings);
  }, []);

  return (
    <main className="dashboard">
      <h1>AdaptLens dashboard</h1>
      <p className="muted">
        This page will show what AdaptLens has learned and let you reset, export or delete it.
      </p>
      <section aria-labelledby="needs-heading">
        <h2 id="needs-heading">Your reading needs</h2>
        <TraitsForm headingLevel={3} />
      </section>
      <LabelledData />
      <section aria-labelledby="settings-heading">
        <h2 id="settings-heading">Current settings</h2>
        <pre data-testid="settings-json" style={{ overflowX: 'auto' }}>
          {settings === null ? 'Loading…' : JSON.stringify(settings, null, 2)}
        </pre>
      </section>
    </main>
  );
}

/** Saves a file through a temporary link, so no "downloads" permission is needed. */
function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Give the browser a moment to start the download before freeing the file.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function LabelledData() {
  const [labels, setLabels] = useState<LabelledSample[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void getLabels().then(setLabels);
    return onLabelsChanged(setLabels);
  }, []);

  const summary = labels === null ? null : summariseLabels(labels);

  return (
    <section aria-labelledby="labels-heading" data-testid="labelled-data">
      <h2 id="labels-heading">Labelled reading data</h2>
      <p className="muted">
        Answers to "Is this section hard to read?" from labelling mode (switch it on under Research tools in the
        popup). Each answer holds reading measurements and the site name only, never page text. The team uses the
        exported file to train the difficulty classifier.
      </p>
      {summary === null ? (
        <p>Loading…</p>
      ) : (
        <table>
          <tbody>
            <tr>
              <th scope="row">Answers saved</th>
              <td data-testid="labels-total">{summary.total}</td>
            </tr>
            <tr>
              <th scope="row">"Hard to read"</th>
              <td data-testid="labels-hard">{summary.hard}</td>
            </tr>
            <tr>
              <th scope="row">"Not hard"</th>
              <td data-testid="labels-not-hard">{summary.notHard}</td>
            </tr>
            <tr>
              <th scope="row">Sites</th>
              <td>{summary.sites}</td>
            </tr>
          </tbody>
        </table>
      )}

      <div className="actions">
        <button
          type="button"
          data-testid="export-labels"
          disabled={!labels || labels.length === 0}
          onClick={() => {
            if (!labels) return;
            const now = new Date();
            downloadJson(exportFileName(now), buildLabelExport(labels, now));
            setStatus(`Exported ${labels.length} answers.`);
          }}
        >
          Export JSON
        </button>
        {!confirming ? (
          <button
            type="button"
            className="secondary"
            data-testid="delete-labels"
            disabled={!labels || labels.length === 0}
            onClick={() => setConfirming(true)}
          >
            Delete answers…
          </button>
        ) : (
          <div role="group" aria-labelledby="confirm-text" className="actions">
            <span id="confirm-text">Delete all {labels?.length ?? 0} answers? This cannot be undone.</span>
            <button
              type="button"
              data-testid="confirm-delete-labels"
              onClick={() => {
                void clearLabels().then(() => setStatus('All answers deleted.'));
                setConfirming(false);
              }}
            >
              Delete
            </button>
            <button type="button" className="secondary" autoFocus onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        )}
      </div>
      <p role="status" aria-live="polite" data-testid="labels-status">
        {status}
      </p>
    </section>
  );
}
