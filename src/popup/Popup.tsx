import { useEffect, useState } from 'react';
import { sendToBackground } from '../shared/messages';
import { getSettings, onSettingsChanged } from '../shared/storage';
import type { Settings } from '../shared/types';

// M1: shows whether AdaptLens is set up and whether the service worker answers.
// Quick toggles, automation level and per-site pause arrive in M2/M5/M6.
export function Popup() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [workerStatus, setWorkerStatus] = useState<'checking' | 'connected' | 'unreachable'>(
    'checking',
  );

  useEffect(() => {
    void getSettings().then(setSettings);
    sendToBackground({ type: 'PING' })
      .then((reply) => setWorkerStatus(reply.ok ? 'connected' : 'unreachable'))
      .catch(() => setWorkerStatus('unreachable'));
    return onSettingsChanged(setSettings);
  }, []);

  const openOnboarding = () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('src/onboarding/index.html') });
  };

  return (
    <main style={{ width: 300, padding: '1rem' }}>
      <h1 style={{ fontSize: '1.25rem', margin: '0 0 0.5rem' }}>AdaptLens</h1>
      <p role="status" aria-live="polite" data-testid="popup-status">
        {settings === null
          ? 'Loading…'
          : settings.consented
            ? 'Active on this browser.'
            : 'Not set up yet.'}
      </p>
      <p className="muted" data-testid="worker-status">
        Background service: {workerStatus}
      </p>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {settings !== null && !settings.consented && (
          <button type="button" onClick={openOnboarding}>
            Finish setup
          </button>
        )}
        <button type="button" className="secondary" onClick={() => chrome.runtime.openOptionsPage()}>
          Open dashboard
        </button>
      </div>
    </main>
  );
}
