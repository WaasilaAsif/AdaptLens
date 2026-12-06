import { useEffect, useState } from 'react';
import { getSettings, onSettingsChanged } from '../shared/storage';
import type { Settings } from '../shared/types';

// M1 placeholder. M6 adds: learned preferences per category, bandit success
// rates, reset, export and delete all data. M3 adds labelled-data export.
export function Dashboard() {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    void getSettings().then(setSettings);
    return onSettingsChanged(setSettings);
  }, []);

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '2rem 1rem' }}>
      <h1>AdaptLens dashboard</h1>
      <p className="muted">
        This page will show what AdaptLens has learned and let you reset, export or delete it.
      </p>
      <h2>Current settings</h2>
      <pre data-testid="settings-json" style={{ overflowX: 'auto' }}>
        {settings === null ? 'Loading…' : JSON.stringify(settings, null, 2)}
      </pre>
    </main>
  );
}
