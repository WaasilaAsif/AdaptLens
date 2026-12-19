// "Flag a problem" (M8): the reader points at part of the page that is hard to
// use (low contrast, tiny text, an image with no description…) and says what is
// wrong. Flags are kept per site; the audit dashboard (M9) groups them.
//
// Picking: the element under the mouse gets an outline drawn in AdaptLens's own
// overlay (the element itself is not changed). Click to choose it. Keyboard:
// Tab to the element (links, buttons, fields) and press Enter. Esc cancels.
import type { FlagIssue } from '../../shared/types';
import { FLAG_ISSUES } from '../../shared/types';
import { FLAG_ISSUE_TEXT as ISSUE_TEXT } from '../../shared/defaults';
import { ensureShadowRoot, getShadowHost, isOwnNode, removeShadowHost } from '../../content/interventions/dom';
import { registerFonts } from '../../content/interventions/fonts';
import { BASE_CSS } from '../../content/ui/ui-kit';
import { guarded, onSafeClick } from '../../content/guard';

const PICKER = 'flag-picker';


const FLAG_CSS = BASE_CSS + `
  .outline { position: fixed; z-index: 2147483646; pointer-events: none; border: 3px solid var(--lens);
    border-radius: 6px; background: color-mix(in srgb, var(--lens) 8%, transparent); display: none; }
  h2 { font-size: 15px; margin: 0 0 6px; }
  .element { font-size: 13px; color: var(--muted); margin-bottom: 8px; overflow-wrap: anywhere; }
  fieldset { border: 0; margin: 0 0 8px; padding: 0; }
  legend { font-weight: 700; margin-bottom: 4px; }
  fieldset label { display: flex; gap: 8px; align-items: center; padding: 3px 0; font-size: 13px; }
  input[type='radio'] { accent-color: var(--lens); margin: 0; }
  textarea { width: 100%; min-height: 60px; font: inherit; color: var(--ink); background: var(--surface);
    border: 1px solid var(--rule); border-radius: 6px; padding: 8px; }
  .comment { display: block; font-size: 13px; margin-bottom: 4px; }
`;

/** CSS.escape, with a simple fallback where it is missing (jsdom in unit tests). */
const escapeId = (id: string) => globalThis.CSS?.escape?.(id) ?? id.replace(/[^\w-]/g, '\\$&');

/** A CSS selector that finds this element again: an id if unique, else a short nth-of-type path. */
export function selectorFor(element: Element): string {
  const parts: string[] = [];
  for (let current: Element | null = element; current && current !== document.documentElement; current = current.parentElement) {
    if (current.id && document.querySelectorAll(`#${escapeId(current.id)}`).length === 1) {
      parts.unshift(`#${escapeId(current.id)}`);
      break;
    }
    const tag = current.tagName.toLowerCase();
    const siblings = current.parentElement ? [...current.parentElement.children].filter((child) => child.tagName === current!.tagName) : [];
    parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(current) + 1})` : tag);
    if (parts.length >= 10) break;
  }
  return parts.join(' > ');
}

/** e.g. 'img "Company logo"', 'button "Subscribe"', 'p "Municipal water treatment is…"'. */
export function describeElement(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const label =
    element.getAttribute('aria-label') ??
    element.getAttribute('alt') ??
    (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  const short = label.length > 60 ? `${label.slice(0, 60)}…` : label;
  return short ? `${tag} "${short}"` : tag;
}

export interface FlagResult {
  element: Element;
  issue: FlagIssue;
  comment: string;
}

let stopPicking: (() => void) | null = null;

export function isFlagging(): boolean {
  return getShadowHost(PICKER) !== null;
}

/** Starts picking. Calls onDone with the answer, or with null when cancelled. */
export function startFlagging(onDone: (result: FlagResult | null) => void): void {
  cancelFlagging();
  registerFonts();
  const root = ensureShadowRoot(PICKER);
  root.innerHTML = `<style>${FLAG_CSS}</style>`;
  const outline = document.createElement('div');
  outline.className = 'outline al';
  const card = document.createElement('div');
  card.className = 'card al';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'flag-title');
  card.dataset.testid = 'flag-card';
  root.append(outline, card);

  const finish = (result: FlagResult | null) => {
    cancelFlagging();
    onDone(result);
  };

  // Step 1: pick.
  card.innerHTML = `<div class="brand">AdaptLens</div><h2 id="flag-title">Flag a problem</h2>
    <p class="why">Click the part of the page that is hard to use. Keyboard: Tab to it and press Enter.</p>
    <div class="actions"></div>`;
  card.querySelector('.actions')!.append(makeButton('Cancel', 'quiet', 'flag-cancel', () => finish(null)));

  let target: Element | null = null;
  const pageElementAt = (x: number, y: number) => {
    const element = document.elementFromPoint(x, y);
    return element === null || isOwnNode(element) || element === document.documentElement ? null : element;
  };
  const draw = (element: Element | null) => {
    target = element;
    if (element === null) {
      outline.style.display = 'none';
      return;
    }
    const rect = element.getBoundingClientRect();
    Object.assign(outline.style, {
      display: 'block',
      top: `${rect.top - 3}px`,
      left: `${rect.left - 3}px`,
      width: `${rect.width + 6}px`,
      height: `${rect.height + 6}px`,
    });
  };

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  // Every handler is guarded: a fault ends flagging cleanly instead of leaving the outline stuck.
  const safe = <E extends Event>(label: string, handler: (event: E) => void) => guarded(label, handler, cancelFlagging);
  document.addEventListener('pointermove', safe('flag picker', (event: PointerEvent) => draw(pageElementAt(event.clientX, event.clientY))), options);
  document.addEventListener('focusin', safe('flag picker', (event: FocusEvent) => {
    if (event.target instanceof Element && !isOwnNode(event.target)) draw(event.target);
  }), options);
  // Clicking the page chooses an element instead of following links or pressing buttons.
  document.addEventListener('click', safe('choosing an element to flag', (event: MouseEvent) => {
    const element = pageElementAt(event.clientX, event.clientY);
    if (element === null) return;
    event.preventDefault();
    event.stopPropagation();
    choose(element);
  }), options);
  document.addEventListener('keydown', safe('flag picker keys', (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish(null);
    } else if (event.key === 'Enter' && target !== null && document.activeElement === target) {
      event.preventDefault();
      event.stopPropagation();
      choose(target);
    }
  }), options);
  stopPicking = () => controller.abort();

  // Step 2: say what is wrong.
  function choose(element: Element): void {
    controller.abort();
    stopPicking = null;
    draw(element);
    card.innerHTML = `<div class="brand">AdaptLens</div><h2 id="flag-title">What's the problem here?</h2>`;
    const summary = document.createElement('p');
    summary.className = 'element';
    summary.textContent = describeElement(element);
    const form = document.createElement('form');
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = 'Problem';
    fieldset.append(legend);
    for (const issue of FLAG_ISSUES) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'issue';
      radio.value = issue;
      radio.dataset.testid = `flag-issue-${issue}`;
      label.append(radio, document.createTextNode(ISSUE_TEXT[issue]));
      fieldset.append(label);
    }
    const commentLabel = document.createElement('label');
    commentLabel.className = 'comment';
    commentLabel.htmlFor = 'flag-comment';
    commentLabel.textContent = 'Comment (optional)';
    const comment = document.createElement('textarea');
    comment.id = 'flag-comment';
    comment.maxLength = 2000;
    comment.dataset.testid = 'flag-comment';
    const actions = document.createElement('div');
    actions.className = 'actions';
    const save = makeButton('Save flag', 'primary', 'flag-save', () => {
      const picked = form.querySelector<HTMLInputElement>('input[name="issue"]:checked');
      if (picked === null) {
        (fieldset.querySelector('input') as HTMLInputElement).focus();
        return;
      }
      finish({ element, issue: picked.value as FlagIssue, comment: comment.value.trim() });
    });
    actions.append(save, makeButton('Cancel', 'quiet', 'flag-cancel', () => finish(null)));
    form.append(fieldset, commentLabel, comment, actions);
    form.addEventListener('submit', (event) => event.preventDefault());
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') finish(null);
    });
    card.append(summary, form);
    fieldset.querySelector('input')!.focus();
  }
}

function makeButton(text: string, className: string, testId: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  element.dataset.testid = testId;
  onSafeClick(element, text, onClick, cancelFlagging);
  return element;
}

export function cancelFlagging(): void {
  stopPicking?.();
  stopPicking = null;
  removeShadowHost(PICKER);
}
