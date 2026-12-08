import { useEffect, useState } from 'react';
import { getSettings, updateSettings } from '../shared/storage';
import { TraitsForm } from './TraitsForm';

// M1: consent step. M4: optional stated needs (traits) after consent.
// M6 polishes the flow and the permission explanations.
export function Onboarding() {
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    void getSettings().then((settings) => setConsented(settings.consented));
  }, []);

  const turnOn = async () => {
    await updateSettings({ consented: true });
    setConsented(true);
  };

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '2rem 1rem' }}>
      <h1>Welcome to AdaptLens</h1>
      <p>
        AdaptLens notices when a page is hard to read for you and adapts it: spacing, focus mode,
        a reading ruler, contrast or a reader view. It always explains what it changed and lets you
        undo it.
      </p>

      <h2>What it can access, and why</h2>
      <ul>
        <li>
          <strong>Read pages you visit</strong> (content scripts on all sites): to measure how
          readable the page is and to restyle it. Page text never leaves your device.
        </li>
        <li>
          <strong>Storage</strong>: to keep your settings and what AdaptLens learns, only on this
          device.
        </li>
        <li>
          <strong>Active tab</strong> and <strong>scripting</strong>: to apply a change to the tab
          you are using when you ask for it from the toolbar.
        </li>
      </ul>
      <p>AdaptLens makes no network requests and has no account.</p>

      {consented ? (
        <>
          <p role="status" data-testid="onboarding-done">
            AdaptLens is on. Pages that were already open start using it straight away.
          </p>
          <TraitsForm />
          <p>You can close this tab when you are done.</p>
        </>
      ) : (
        <button type="button" onClick={() => void turnOn()} data-testid="consent-button">
          Turn on AdaptLens
        </button>
      )}
    </main>
  );
}
