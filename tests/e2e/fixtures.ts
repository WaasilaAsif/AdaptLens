// Shared E2E helpers: launch Chromium with the built extension and talk to it.
import { chromium, expect, type BrowserContext, type Page, type Worker } from '@playwright/test';
import path from 'node:path';

export const SAMPLES = 'http://127.0.0.1:5500';
const EXTENSION_PATH = path.resolve('dist');

export interface ExtensionHandle {
  context: BrowserContext;
  worker: Worker;
  extensionId: string;
  /** Extension errors seen on any page since the last check (see expectNoExtensionErrors). */
  errors: string[];
}

/**
 * True for console/page errors that come from AdaptLens rather than from the
 * page itself: anything mentioning our extension URL, a failed module load
 * (the stale-build bug), or our own "AdaptLens:" error messages.
 */
export function isExtensionError(text: string): boolean {
  return (
    text.includes('chrome-extension://') ||
    text.includes('Failed to fetch dynamically imported module') ||
    text.startsWith('AdaptLens:')
  );
}

/** Records extension errors from every page the context opens, now and later. */
function trackExtensionErrors(context: BrowserContext, errors: string[]): void {
  const watch = (page: Page) => {
    page.on('console', (message) => {
      if (message.type() === 'error' && isExtensionError(message.text())) {
        errors.push(`${page.url()} console: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => {
      const text = `${error.message}\n${error.stack ?? ''}`;
      if (isExtensionError(text)) errors.push(`${page.url()} pageerror: ${error.message}`);
    });
  };
  context.pages().forEach(watch);
  context.on('page', watch);
}

/** Fails the test if any extension error was recorded, then clears the list. */
export function expectNoExtensionErrors(handle: ExtensionHandle): void {
  const errors = handle.errors.splice(0);
  if (errors.length > 0) throw new Error(`Extension errors:\n${errors.join('\n')}`);
}

/**
 * Extensions need a persistent context with a fresh profile per call.
 * channel 'chromium' uses Playwright's own Chromium (new headless mode),
 * which still honours --load-extension (branded Chrome 137+ does not).
 */
export async function launchExtension(): Promise<ExtensionHandle> {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
  });
  const errors: string[] = [];
  trackExtensionErrors(context, errors);
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  return { context, worker, extensionId: new URL(worker.url()).host, errors };
}

export function extensionPage(extensionId: string, page: string, query = ''): string {
  return `chrome-extension://${extensionId}/src/${page}/index.html${query}`;
}

export async function giveConsent(handle: ExtensionHandle): Promise<void> {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'onboarding'));
  await page.getByTestId('consent-button').click();
  await page.getByTestId('onboarding-done').waitFor();
  await page.close();
}

/**
 * Opens a URL and waits for the content script's own log line: a positive
 * check that it loaded and started. Fails fast with the reason if the
 * extension logged an error instead (e.g. its module could not be loaded).
 */
export async function openAndWaitFor(
  handle: ExtensionHandle,
  url: string,
  logLine: string,
): Promise<Page> {
  const page = await handle.context.newPage();
  const started = page.waitForEvent('console', {
    predicate: (message) => {
      if (message.type() === 'error' && isExtensionError(message.text())) {
        throw new Error(`Content script failed on ${url}: ${message.text()}`);
      }
      return message.text() === logLine;
    },
    timeout: 10_000,
  });
  await page.goto(url);
  await started;
  return page;
}

/** Opens a sample page and waits until the content script has started on it. */
export async function openSample(handle: ExtensionHandle, name: string): Promise<Page> {
  return openAndWaitFor(handle, `${SAMPLES}/${name}`, 'AdaptLens active');
}

/** The Chrome tab id of a page, found through the service worker (the page is made active first). */
export async function tabIdOf(handle: ExtensionHandle, page: Page): Promise<number> {
  await page.bringToFront();
  const url = page.url();
  return handle.worker.evaluate(async (expectedUrl) => {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs[0];
    if (tab?.id === undefined) throw new Error(`No active tab found for ${expectedUrl}`);
    return tab.id;
  }, url);
}

/** Opens the real popup UI as a page that controls the given tab (see Popup.tsx, ?tab=). */
export async function openPopupFor(handle: ExtensionHandle, page: Page): Promise<Page> {
  const tabId = await tabIdOf(handle, page);
  const popup = await handle.context.newPage();
  await popup.goto(extensionPage(handle.extensionId, 'popup', `?tab=${tabId}`));
  await popup.getByTestId('toggle-reading-profile').and(popup.locator(':enabled')).waitFor();
  return popup;
}

/** Merges a patch into the stored settings (from the service worker). */
export async function patchSettings(handle: ExtensionHandle, patch: Record<string, unknown>): Promise<void> {
  await handle.worker.evaluate(async (patch) => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), ...patch } });
  }, patch);
}

/**
 * Tests that are not about the adaptation engine switch it to "manual", so a
 * suggestion or automatic change cannot appear in the middle of them.
 */
export async function engineOff(handle: ExtensionHandle): Promise<void> {
  await patchSettings(handle, { automationLevel: 'manual' });
}

/**
 * AdaptLens's own UI that stays on a page while AdaptLens runs and belongs to
 * no adaptation: the hard-parts map's rail (feature A). Its shadow host appears
 * in idle time, so the whole-page comparisons below leave it out, exactly as a
 * real user runs AdaptLens (map on).
 *
 * Only these hosts are left out, by name. Every other AdaptLens host (reading
 * ruler, reader view, cards…) still counts, so an adaptation that leaves its
 * own host behind after Undo still fails the comparison.
 */
export const PAGE_UI_HOSTS = ['hard-parts'] as const;

/** The page's whole HTML without the hosts in PAGE_UI_HOSTS. */
export function pageHtml(page: Page): Promise<string> {
  return page.evaluate((hosts) => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    for (const key of hosts) copy.querySelectorAll(`adaptlens-ui[data-adaptlens-host="${key}"]`).forEach((host) => host.remove());
    return copy.outerHTML;
  }, [...PAGE_UI_HOSTS]);
}

/** AdaptLens markers and elements on the page, not counting the hosts in PAGE_UI_HOSTS. */
export async function adaptationMarkers(page: Page): Promise<number> {
  return ((await pageHtml(page)).match(/data-adaptlens[\w-]*|<adaptlens-ui/g) ?? []).length;
}

/** Rejects if `promise` takes longer than `ms` (a stopped extension must not hang the clean-up check). */
function withDeadline<T>(promise: Promise<T>, ms = 3000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms)),
  ]);
}

/** Everything AdaptLens can leave on a page: markers, its own elements, drawn highlights, speech. */
export function leftovers(page: Page) {
  return page.evaluate(() => ({
    markers: (document.documentElement.outerHTML.match(/data-adaptlens[\w-]*|<adaptlens-ui/g) ?? []).length,
    highlights: CSS.highlights.size,
    speaking: speechSynthesis.speaking,
  }));
}

export const NOTHING_LEFT = { markers: 0, highlights: 0, speaking: false };

/**
 * The panic-button check, run after every E2E test (demo phase): on every web
 * page still open where AdaptLens runs, "Restore this page" must leave nothing
 * behind. Pages where it does not run (before consent) answer nothing and are
 * skipped; if the extension itself is gone (the reload test), so is the check.
 */
export async function expectRestoreCleansUp(handle: ExtensionHandle): Promise<void> {
  for (const page of handle.context.pages()) {
    if (page.isClosed() || !/^https?:/.test(page.url())) continue;
    let tabId: number;
    try {
      tabId = await withDeadline(tabIdOf(handle, page));
    } catch {
      return;
    }
    const reply = await withDeadline(
      handle.worker.evaluate((tabId) => chrome.tabs.sendMessage(tabId, { type: 'RESTORE_PAGE' }).catch(() => null), tabId),
    ).catch(() => null);
    if (reply === null) continue;
    if (!(reply as { ok: boolean }).ok) throw new Error(`Restore this page failed on ${page.url()}`);
    await expect.poll(() => leftovers(page), { message: `AdaptLens left something on ${page.url()}` }).toEqual(NOTHING_LEFT);
  }
}

// Read aloud (M8.5): speech is faked inside AdaptLens's content-script world.

/** Runs an expression in AdaptLens's content-script world (via the DevTools protocol). */
export async function inExtensionWorld<T>(page: Page, expression: string): Promise<T> {
  const cdp = await page.context().newCDPSession(page);
  const contexts: { id: number; origin: string; auxData?: { type?: string } }[] = [];
  cdp.on('Runtime.executionContextCreated', (event) => contexts.push(event.context));
  await cdp.send('Runtime.enable');
  const world = contexts.find((c) => c.auxData?.type === 'isolated' && c.origin.startsWith('chrome-extension://'));
  if (!world) throw new Error('AdaptLens content-script world not found');
  const result = await cdp.send('Runtime.evaluate', { expression, contextId: world.id, returnByValue: true, awaitPromise: true });
  await cdp.detach();
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value as T;
}

/**
 * A fake speechSynthesis: records what would be spoken and lets the test finish
 * each utterance. `online` voices have localService false and must never be used.
 */
export async function fakeSpeech(page: Page, voices: { name: string; lang: string; local: boolean }[]): Promise<void> {
  await inExtensionWorld(
    page,
    `(() => {
      const voices = ${JSON.stringify(voices)}.map((v, i) => ({ voiceURI: v.name, name: v.name, lang: v.lang, localService: v.local, default: i === 0 }));
      const state = { spoken: [], current: null };
      window.__speech = state;
      window.__finish = () => { const u = state.current; state.current = null; u && u.onend && u.onend(new Event('end')); };
      class FakeUtterance { constructor(text) { this.text = text; this.rate = 1; this.pitch = 1; this.lang = ''; this.voice = null; this.onend = null; this.onerror = null; } }
      const synth = {
        getVoices: () => voices,
        speak: (u) => { state.spoken.push({ text: u.text, rate: u.rate, pitch: u.pitch, voice: u.voice && u.voice.name }); state.current = u; },
        cancel: () => { state.current = null; },
        addEventListener() {}, removeEventListener() {},
      };
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
      window.SpeechSynthesisUtterance = FakeUtterance;
    })()`,
  );
}
