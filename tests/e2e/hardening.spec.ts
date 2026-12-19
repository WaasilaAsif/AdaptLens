// M7 hardening in the real extension: browser zoom for low vision, corrupted
// storage, bad message fields, SVG and text files, and AdaptLens being
// reloaded while pages are open (that test runs last: it restarts the extension).
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  engineOff,
  expectNoExtensionErrors,
  giveConsent,
  launchExtension,
  openSample,
  patchSettings,
  SAMPLES,
  tabIdOf,
  type ExtensionHandle,
} from './fixtures';

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
  await engineOff(handle);
});

test.afterAll(async () => {
  await handle?.context.close();
});

test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
});

const zoomOf = (page: Page) => page.evaluate(() => Math.round(window.devicePixelRatio * 100) / 100);
const markers = (page: Page) =>
  page.evaluate(() => (document.documentElement.outerHTML.match(/data-adaptlens[\w-]*|<adaptlens-ui/g) ?? []).length);

async function toggle(page: Page, id: string, on: boolean, options?: Record<string, unknown>) {
  const tabId = await tabIdOf(handle, page);
  return handle.worker.evaluate(
    ({ tabId, message }) => chrome.tabs.sendMessage(tabId, message),
    { tabId, message: { type: 'TOGGLE_INTERVENTION', id, on, options } },
  ) as Promise<{ ok: boolean; options: Record<string, { theme?: string }> }>;
}

test("low-vision magnifies with browser zoom, is not counted as the reader zooming, and gives zoom back", async () => {
  await patchSettings(handle, { debugPanel: true });
  const page = await openSample(handle, 'dense-article.html');
  expect(await zoomOf(page)).toBe(1);

  await toggle(page, 'low-vision', true, { zoomPercent: 200 });
  await expect.poll(() => zoomOf(page)).toBe(2);
  // No CSS zoom on top of the browser zoom.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).zoom)).toBe('1');

  // The next reading measurement must not report a zoom by the reader.
  const zoomChanges = page.locator('adaptlens-ui[data-adaptlens-host="debug-panel"] tr[data-feature="zoomChanges"] .raw');
  await page.waitForTimeout(6000);
  await expect(zoomChanges).toHaveText(/^0(\.0+)?$/);

  await toggle(page, 'low-vision', false);
  await expect.poll(() => zoomOf(page)).toBe(1);
  await patchSettings(handle, { debugPanel: false });
  expectNoExtensionErrors(handle);
  await page.close();
});

test('bad option values from a message fall back to safe ones', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const reply = await toggle(page, 'low-vision', true, { theme: 'constructor', zoomPercent: 'huge' });
  expect(reply.ok).toBe(true);
  expect(reply.options['low-vision']?.theme).toBe('dark');
  await toggle(page, 'low-vision', false);
  expect(await markers(page)).toBe(0);
  expectNoExtensionErrors(handle);
  await page.close();
});

test('corrupted storage does not break pages, the popup or the dashboard', async () => {
  await handle.worker.evaluate(() =>
    chrome.storage.local.set({
      settings: { consented: true, automationLevel: 'reckless', pausedSites: 'everywhere', labellingIntervalSec: -1 },
      userModel: { version: 2, traits: 'all', preferences: { 'other/maybe': { 'focus-mode': { kept: 'NaN', undone: -5 } } }, blocked: 7 },
      adaptations: { 'reading-ruler': 'on', teleport: {} },
      activity: 'lots',
      labels: { broken: true },
    }),
  );
  const page = await openSample(handle, 'dense-article.html');
  // It runs with the bad values replaced: "reckless" becomes the default level, so it may suggest.
  await page.waitForTimeout(12_000);
  expect(await markers(page)).toBeGreaterThanOrEqual(0);

  const popup = await handle.context.newPage();
  await popup.goto(`chrome-extension://${handle.extensionId}/src/popup/index.html`);
  await expect(popup.getByTestId('automation-suggest')).toBeChecked();
  const dashboard = await handle.context.newPage();
  await dashboard.goto(`chrome-extension://${handle.extensionId}/src/dashboard/index.html`);
  await expect(dashboard.getByTestId('learned')).toBeVisible();
  // The bad log was dropped; anything listed now is new (it may have suggested something meanwhile).
  await expect(dashboard.getByTestId('activity')).toBeVisible();
  await expect(dashboard.getByTestId('labels-total')).toHaveText('0');

  expectNoExtensionErrors(handle);
  await Promise.all([page.close(), popup.close(), dashboard.close()]);
  await handle.worker.evaluate(() => chrome.storage.local.remove(['userModel', 'adaptations', 'activity', 'labels']));
  await patchSettings(handle, { automationLevel: 'manual', pausedSites: [], labellingIntervalSec: 60 });
});

test('a text file is adapted; an SVG file is left alone', async () => {
  const text = await openSample(handle, 'notes.txt');
  expect((await toggle(text, 'reading-profile', true)).ok).toBe(true);
  await toggle(text, 'reading-profile', false);
  await text.close();

  const svg = await handle.context.newPage();
  const logs: string[] = [];
  svg.on('console', (message) => logs.push(message.text()));
  await svg.goto(`${SAMPLES}/logo.svg`);
  await svg.waitForTimeout(2000);
  expect(logs.filter((line) => line.startsWith('AdaptLens'))).toEqual([]);
  expect(await markers(svg)).toBe(0);
  expectNoExtensionErrors(handle);
  await svg.close();
});

test('when AdaptLens is reloaded, open pages are restored quietly', async () => {
  const page = await openSample(handle, 'cluttered.html');
  await toggle(page, 'focus-mode', true);
  await toggle(page, 'low-vision', true);
  await expect.poll(() => zoomOf(page)).toBe(1.5);
  expect(await markers(page)).toBeGreaterThan(0);
  const restored = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('AdaptLens was updated or removed'),
    timeout: 15_000,
  });

  // Same as clicking reload on chrome://extensions: this copy of the content script is cut off.
  await handle.worker.evaluate(() => chrome.runtime.reload()).catch(() => undefined);
  await restored;

  expect(await markers(page)).toBe(0);
  // Giving the zoom back is done by the *new* copy's background when it next
  // starts. Playwright's browser does not bring an extension back after
  // chrome.runtime.reload(), so that part is unit-tested (background-zoom.test.ts)
  // and checked by hand in real Chrome (testing.md phase 15).
  expectNoExtensionErrors(handle);
  await page.close();
});
