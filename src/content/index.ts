// Content script entry. Wires sensing → engine → interventions (from M2 on).
// It runs on every page from install, but stays inert until the user has
// given consent in onboarding, so nothing is observed before that.
import { sendToBackground } from '../shared/messages';
import { getSettings, onSettingsChanged } from '../shared/storage';

let started = false;

async function start(): Promise<void> {
  if (started) return;
  started = true;
  console.info('AdaptLens active');
  await sendToBackground({ type: 'CONTENT_READY', url: location.href });
}

async function main(): Promise<void> {
  const settings = await getSettings();
  if (settings.consented) {
    await start();
    return;
  }
  // Pages already open during onboarding start as soon as consent is given.
  const unsubscribe = onSettingsChanged((next) => {
    if (!next.consented) return;
    unsubscribe();
    void start();
  });
}

main().catch((error: unknown) => console.error('AdaptLens: content script failed to start', error));
