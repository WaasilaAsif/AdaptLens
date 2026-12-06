// DOM helpers shared by the interventions.
//
// Why stylesheets and data attributes: every change AdaptLens makes to a page
// is either a <style data-adaptlens-style> element, a data-adaptlens-* attribute
// or an <adaptlens-ui> shadow host. Undo removes exactly those, so the page's
// own markup, inline styles and text are never edited and come back unchanged.

const STYLE_ATTR = 'data-adaptlens-style';
const HOST_TAG = 'adaptlens-ui';
const HOST_ATTR = 'data-adaptlens-host';

function styleElement(key: string): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>(`style[${STYLE_ATTR}="${key}"]`);
}

/** Inserts or updates one AdaptLens stylesheet. Does nothing if it is already up to date. */
export function ensureStyle(key: string, css: string): void {
  let style = styleElement(key);
  if (style === null) {
    style = document.createElement('style');
    style.setAttribute(STYLE_ATTR, key);
    style.textContent = css;
    (document.head ?? document.documentElement).appendChild(style);
    return;
  }
  if (style.textContent !== css) style.textContent = css;
}

export function removeStyle(key: string): void {
  styleElement(key)?.remove();
}

/** Flags on <html> let our stylesheets switch on with a single attribute. */
export function setRootFlag(name: string, value = ''): void {
  const attribute = `data-adaptlens-${name}`;
  if (document.documentElement.getAttribute(attribute) !== value) {
    document.documentElement.setAttribute(attribute, value);
  }
}

export function clearRootFlag(name: string): void {
  document.documentElement.removeAttribute(`data-adaptlens-${name}`);
}

/**
 * Returns the shadow root for one piece of injected UI, creating its host if needed.
 * The host is an unknown custom tag on <html> (outside <body>), so page CSS and
 * SPAs that replace <body> are unlikely to touch it.
 */
export function ensureShadowRoot(key: string): ShadowRoot {
  const existing = getShadowHost(key);
  if (existing?.shadowRoot) return existing.shadowRoot;

  const host = document.createElement(HOST_TAG);
  host.setAttribute(HOST_ATTR, key);
  // all: initial stops page styles inherited through the host from leaking in.
  host.setAttribute('style', 'all: initial;');
  document.documentElement.appendChild(host);
  return host.attachShadow({ mode: 'open' });
}

export function getShadowHost(key: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`${HOST_TAG}[${HOST_ATTR}="${key}"]`);
}

export function removeShadowHost(key: string): void {
  getShadowHost(key)?.remove();
}

/** True for nodes AdaptLens inserted itself (used by the SPA observer to ignore them). */
export function isOwnNode(node: Node): boolean {
  if (!(node instanceof Element)) return false;
  return node.hasAttribute(STYLE_ATTR) || node.hasAttribute(HOST_ATTR);
}

/** Removes a marker attribute from every element that has it. */
export function clearMarker(attribute: string): void {
  for (const element of document.querySelectorAll(`[${attribute}]`)) {
    element.removeAttribute(attribute);
  }
}
