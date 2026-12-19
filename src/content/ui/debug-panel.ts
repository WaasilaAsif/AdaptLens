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
import { registerFonts } from '../interventions/fonts';
import { TOKENS_CSS } from './ui-kit';
import { onSafeClick } from '../guard';

const KEY = 'debug-panel';

// Top-right: the bottom-right corner is for suggestions, and the left side is
// where most pages put their text.
const CSS = TOKENS_CSS + `
  .panel {
    position: fixed; right: 12px; top: 12px; z-index: 2147483646;
    width: 340px; max-width: calc(100vw - 24px); max-height: calc(100vh - 140px); overflow: auto;
    font-size: 12px; background: var(--surface); border: 1px solid var(--rule); border-radius: 14px;
    box-shadow: var(--shadow); padding: 10px 12px;
  }
  header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  h2 { font-size: 14px; margin: 0; display: flex; align-items: center; gap: 6px; color: var(--lens); }
  h2::before { content: ''; width: 9px; height: 9px; border: 2.5px solid currentColor; border-radius: 50%; }
  button { min-height: 28px; padding: 2px 10px; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { text-align: left; padding: 3px 4px; border-bottom: 1px solid var(--rule); vertical-align: middle; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .bar { width: 70px; height: 6px; background: var(--lens-soft); border-radius: 3px; overflow: hidden; }
  .bar > span { display: block; height: 100%; background: var(--lens); }
  .meta { margin: 4px 0 0; color: var(--muted); }
  dl.prediction { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 8px 0 0; padding: 8px; background: var(--lens-soft); border-radius: 10px; }
  dl.prediction dt { font-weight: 700; }
  dl.prediction dd { margin: 0; font-variant-numeric: tabular-nums; }
  .hard { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--rule); }
  .hard h3 { font-size: 12px; margin: 0 0 4px; }
  .hard ol { margin: 0; padding: 0 0 0 18px; }
  .hard li { margin: 2px 0; }
  .hard button { background: transparent; padding: 2px 4px; min-height: 24px; text-align: left; text-decoration: underline; color: var(--ink); }
  .hard button:hover { background: var(--lens-soft); }
  .hard .read { color: var(--muted); }
`;

/** One hard section as the panel lists it (hard-parts map, feature A). */
export interface PanelHardPart {
  why: string;
  read: boolean;
}

function formatValue(value: number): string {
  if (!Number.isFinite(value)) return '–';
  return Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2);
}

function build(root: ShadowRoot): void {
  const style = document.createElement('style');
  style.textContent = CSS;

  const panel = document.createElement('section');
  panel.className = 'panel al';
  registerFonts();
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
  onSafeClick(close, 'Close', () => {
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

  // The hard-parts map as a list: the same sections as the marks at the right edge.
  const hard = document.createElement('section');
  hard.className = 'hard';
  hard.setAttribute('aria-labelledby', 'hard-title');
  const hardTitle = document.createElement('h3');
  hardTitle.id = 'hard-title';
  hardTitle.textContent = 'Hard parts';
  const hardEmpty = document.createElement('p');
  hardEmpty.className = 'meta';
  hardEmpty.dataset.testid = 'hard-parts-empty';
  hardEmpty.textContent = 'None found on this page.';
  const hardList = document.createElement('ol');
  hardList.dataset.testid = 'hard-parts-list';
  hard.append(hardTitle, hardEmpty, hardList);

  panel.append(header, meta, prediction, hard, table);
  root.append(style, panel);
}

/** Lists the hard sections; each button takes the reader there. Does nothing when the panel is hidden. */
export function updateDebugHardParts(parts: readonly PanelHardPart[], onGo: (index: number) => void): void {
  const root = getShadowHost(KEY)?.shadowRoot;
  const list = root?.querySelector<HTMLOListElement>('[data-testid="hard-parts-list"]');
  const empty = root?.querySelector<HTMLElement>('[data-testid="hard-parts-empty"]');
  if (!list || !empty) return;
  empty.hidden = parts.length > 0;
  list.replaceChildren(
    ...parts.map((part, index) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = part.read ? `${part.why} (read)` : part.why;
      if (part.read) button.classList.add('read');
      button.setAttribute('aria-label', `Go to hard part ${index + 1}: ${part.why}${part.read ? ', read' : ''}`);
      onSafeClick(button, 'Go to hard part', () => onGo(index));
      item.append(button);
      return item;
    }),
  );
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
