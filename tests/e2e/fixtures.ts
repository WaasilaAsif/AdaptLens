// Shared E2E helpers: launch Chromium with the built extension and talk to it.
import { chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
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
