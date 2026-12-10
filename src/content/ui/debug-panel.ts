// Debug panel (research tool, off by default): shows the live feature vector so
// the team can check the signals while testing. Lives in a shadow root, so page
// styles cannot break it and it cannot break the page. Switched on and off from
// the popup ("Research tools"); its Close button switches the setting off.
import { FEATURE_NAMES, FEATURE_SPECS } from '../../shared/feature-schema';
import { updateSettings } from '../../shared/storage';
import type { FeatureVector } from '../sensing/features';
import type { Prediction } from '../prediction';
import type { Decision } from '../../intelligence/controller';
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../interventions/dom';

const KEY = 'debug-panel';

const CSS = `
  .panel {
    position: fixed; left: 12px; bottom: 12px; z-index: 2147483646;
    width: 340px; max-height: 70vh; overflow: auto;
    font: 12px/1.4 system-ui, sans-serif; color: #111; background: #fff;
    border: 1px solid #555; border-radius: 8px; box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
    padding: 8px 10px;
  }
  header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  h2 { font-size: 13px; margin: 0; }
  button { font: inherit; padding: 2px 8px; border: 1px solid #555; border-radius: 4px; background: #f3f3f3; color: #111; cursor: pointer; }
  button:focus-visible { outline: 3px solid #1a5fd0; outline-offset: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { text-align: left; padding: 2px 4px; border-bottom: 1px solid #e3e3e3; vertical-align: middle; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .bar { width: 70px; height: 8px; background: #e6e6e6; border-radius: 4px; overflow: hidden; }
  .bar > span { display: block; height: 100%; background: #1a5fd0; }
  .meta { margin: 4px 0 0; color: #444; }
  dl.prediction { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 6px 0 0; padding: 6px; background: #f2f6fd; border-radius: 6px; }
  dl.prediction dt { font-weight: 600; }
  dl.prediction dd { margin: 0; font-variant-numeric: tabular-nums; }
  @media (prefers-color-scheme: dark) {
    .panel { background: #1e1e1e; color: #eee; border-color: #999; }
    button { background: #333; color: #eee; border-color: #999; }
    th, td { border-color: #3a3a3a; }
    .meta { color: #bbb; }
    .bar { background: #444; }
    .bar > span { background: #7fb0ff; }
    dl.prediction { background: #263042; }
  }
`;

function formatValue(value: number): string {
  if (!Number.isFinite(value)) return '–';
  return Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2);
}

function build(root: ShadowRoot): void {
  const style = document.createElement('style');
  style.textContent = CSS;

  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-labelledby', 'title');

  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.id = 'title';
  title.textContent = 'AdaptLens features (debug)';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.setAttribute('aria-label', 'Close the AdaptLens debug panel');
  close.addEventListener('click', () => {
    hideDebugPanel();
    void updateSettings({ debugPanel: false });
  });
  header.append(title, close);

  const meta = document.createElement('p');
  meta.className = 'meta';
  meta.dataset.testid = 'debug-meta';
  meta.textContent = 'Collecting… a new vector every 5 seconds.';

  const prediction = document.createElement('dl');
  prediction.className = 'prediction';
  prediction.setAttribute('aria-label', 'Prediction');
  for (const [key, label] of [
    ['struggle', 'Struggling now'],
    ['page', 'Page difficulty'],
    ['category', 'Site category'],
    ['model', 'Model'],
    ['decision', 'Decision'],
  ] as const) {
    const term = document.createElement('dt');
    term.textContent = label;
    const value = document.createElement('dd');
    value.dataset.prediction = key;
    value.textContent = '–';
    prediction.append(term, value);
  }

  const table = document.createElement('table');
  table.innerHTML = '<caption class="meta" style="text-align:left">Raw value and normalised value (bar, 0–1)</caption>'
    + '<thead><tr><th scope="col">Feature</th><th scope="col">Raw</th><th scope="col">Normalised</th></tr></thead>';
  const body = document.createElement('tbody');
  for (const name of FEATURE_NAMES) {
    const row = document.createElement('tr');
    row.dataset.feature = name;
    row.title = FEATURE_SPECS[name].description;
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    const raw = document.createElement('td');
    raw.className = 'num raw';
    raw.textContent = '–';
    const bar = document.createElement('td');
    bar.innerHTML = '<div class="bar" role="img" aria-label="0 %"><span style="width:0%"></span></div>';
    row.append(label, raw, bar);
    body.append(row);
  }
  table.append(body);
  panel.append(header, meta, prediction, table);
  root.append(style, panel);
}

export function showDebugPanel(): void {
  const root = ensureShadowRoot(KEY);
  if (root.childElementCount === 0) build(root);
}

export function hideDebugPanel(): void {
  removeShadowHost(KEY);
}

export function isDebugPanelShown(): boolean {
  return getShadowHost(KEY) !== null;
}

const percent = (value: number) => `${Math.round(value * 100)} %`;

function writePrediction(root: ShadowRoot, prediction: Prediction): void {
  const set = (key: string, text: string) => {
    const element = root.querySelector(`[data-prediction="${key}"]`);
    if (element) element.textContent = text;
  };
  const { struggle } = prediction;
  set(
    'struggle',
    struggle.updates === 0
      ? 'no reading yet'
      : `${percent(struggle.probability)} → ${struggle.bucket} (latest ${percent(struggle.lastRaw)})`,
  );
  set('page', prediction.pageDifficulty === null ? '–' : percent(prediction.pageDifficulty));
  set('category', `${prediction.category.category} (${prediction.category.reasons.join(', ')})`);
  set('model', prediction.modelSource);
}

/** Writes a new vector (and prediction) into the panel (does nothing when it is hidden). */
export function updateDebugPanel(
  vector: FeatureVector,
  prediction: Prediction | null = null,
  decision: Decision | null = null,
): void {
  const root = getShadowHost(KEY)?.shadowRoot;
  if (!root) return;
  if (prediction) writePrediction(root, prediction);
  const decisionCell = root.querySelector('[data-prediction="decision"]');
  if (decisionCell && decision) {
    decisionCell.textContent =
      decision.kind === 'wait' ? `wait: ${decision.reason}` : `${decision.kind} ${decision.choice.id}: ${decision.reason}`;
  }
  FEATURE_NAMES.forEach((name, index) => {
    const row = root.querySelector(`tr[data-feature="${name}"]`);
    if (!row) return;
    const normalised = vector.normalised[index] ?? 0;
    const width = Math.round(normalised * 100);
    row.querySelector('.raw')!.textContent = formatValue(vector.raw[name]);
    const bar = row.querySelector<HTMLElement>('.bar')!;
    bar.setAttribute('aria-label', `${width} %`);
    bar.querySelector('span')!.style.width = `${width}%`;
  });
  const meta = root.querySelector('[data-testid="debug-meta"]');
  if (meta) {
    meta.textContent = `Updated ${new Date(vector.t).toLocaleTimeString()} · ${vector.visibleWords} words on screen · window: last 60 s`;
  }
}
