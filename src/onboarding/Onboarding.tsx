import { useEffect, useRef, useState } from 'react';
import { getSettings, updateSettings } from '../shared/storage';
import type { Settings } from '../shared/types';
import { AutomationControl } from '../popup/AutomationControl';
import { TraitsForm } from './TraitsForm';
import { AppearancePicker } from './AppearancePicker';

// Onboarding (M1 consent, M4 traits, M6 steps). Four short steps:
//   1. what AdaptLens does and what it can access → consent
//   2. reading needs (optional)
//   3. how much AdaptLens may do on its own, and how AdaptLens looks
//   4. done, with where to find things
// Nothing runs on any page until step 1's button is pressed.

type Step = 'consent' | 'needs' | 'level' | 'done';
const STEPS: Step[] = ['consent', 'needs', 'level', 'done'];
const STEP_TITLES: Record<Step, string> = {
  consent: 'Welcome to AdaptLens',
  needs: 'Your reading needs',
  level: 'How much should AdaptLens do on its own?',
  done: 'AdaptLens is on',
};

export function Onboarding() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [step, setStep] = useState<Step>('consent');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    void getSettings().then((stored) => {
      setSettings(stored);
      // Opened again after setup: go straight to the summary.
      if (stored.consented) setStep('done');
    });
  }, []);

  // Each step replaces the page content, so move focus to its heading for
  // keyboard and screen-reader users (they would otherwise be left on a removed button).
  const go = (next: Step) => {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };

  const turnOn = async () => {
    setSettings(await updateSettings({ consented: true }));
    go('needs');
  };

  const index = STEPS.indexOf(step);

  return (
    <main className="onboarding">
      <p className="brand">AdaptLens</p>
      <ol className="steps" aria-hidden="true">
        {STEPS.map((name, position) => (
          <li key={name} data-state={position < index ? 'done' : position === index ? 'current' : 'next'} />
        ))}
      </ol>
      <p className="muted step-count">
        Step {index + 1} of {STEPS.length}
      </p>
      <h1 ref={heading} tabIndex={-1}>
        {STEP_TITLES[step]}
      </h1>

      {step === 'consent' && (
        <>
          <p>
            AdaptLens notices when a page is hard to read for you and adapts it: easier-to-read text, focus mode, a
            reading ruler, high contrast, calmer migraine-friendly colours or a reader view. It always tells you what it changed and why, and lets you
            undo it.
          </p>
          <h2>What it can access, and why</h2>
          <ul className="permissions" data-testid="permissions">
            <li>
              <strong>Read and change the pages you visit</strong> (all sites): to measure how readable a page is and
              how reading is going (scrolling, pauses, zoom), and to restyle the page. Page text and what you do never
              leave your device. You can pause any site.
            </li>
            <li>
              <strong>Storage</strong>: to keep your settings and what AdaptLens learns, on this device only. You can
              see, export or delete all of it on the dashboard.
            </li>
            <li>
              <strong>Active tab</strong> and <strong>scripting</strong>: to change the tab you are using when you
              ask from the toolbar button, including tabs that were open before you installed AdaptLens.
            </li>
          </ul>
          <p>AdaptLens makes no network requests, sends nothing anywhere and has no account.</p>
          <button type="button" onClick={() => void turnOn()} data-testid="consent-button">
            Turn on AdaptLens
          </button>
        </>
      )}

      {step === 'needs' && (
        <>
          <p role="status" data-testid="onboarding-done">
            AdaptLens is on. Pages that were already open start using it straight away.
          </p>
          <p>
            Ticking what applies helps AdaptLens make better first guesses. It is not a diagnosis, and you can skip it
            or change it later on the dashboard.
          </p>
          <TraitsForm headingLevel={2} />
          <div className="actions">
            <button type="button" data-testid="next-needs" onClick={() => go('level')}>
              Next
            </button>
          </div>
        </>
      )}

      {step === 'level' && settings && (
        <>
          <p>
            You can change this any time from the toolbar button. With "Make changes for me", AdaptLens still
            starts by suggesting, and only changes pages itself once it has learned what you keep.
          </p>
          <AutomationControl level={settings.automationLevel} />
          <h2>How AdaptLens looks</h2>
          <p className="muted">Comfort is personal. You can change this later on the dashboard.</p>
          <AppearancePicker theme={settings.theme} mode={settings.colourMode} compact />
          <div className="actions">
            <button type="button" className="secondary" onClick={() => go('needs')}>
              Back
            </button>
            <button type="button" data-testid="next-level" onClick={() => go('done')}>
              Next
            </button>
          </div>
        </>
      )}

      {step === 'done' && (
        <>
          <p data-testid="onboarding-finished">AdaptLens is ready. Here is where to find things:</p>
          <ul>
            <li>
              <strong>Toolbar button</strong> (pin it from the puzzle-piece menu): switch adaptations on or off,
              change how much AdaptLens may do, pause a site. Its badge counts the changes on the page, in one colour
              for yours and in AdaptLens's accent colour when AdaptLens made one; "II" means paused.
            </li>
            <li>
              <strong>On a page</strong>: suggestions and explanations appear in a small card in the bottom-right corner.{' '}
              <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> jumps to it; <kbd>Esc</kbd> closes it.{' '}
              <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> opens the command box (beta): say what you need in your own
              words, like "this is too cluttered".
            </li>
            <li>
              <strong>Dashboard</strong>: what AdaptLens learned and did, and buttons to reset, export or delete it.
            </li>
          </ul>
          <div className="actions">
            <button type="button" data-testid="open-dashboard" onClick={() => chrome.runtime.openOptionsPage()}>
              Open the dashboard
            </button>
            <button type="button" className="secondary" onClick={() => window.close()}>
              Close this tab
            </button>
          </div>
        </>
      )}
    </main>
  );
}
