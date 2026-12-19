import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  expectRestoreCleansUp,
  expectNoExtensionErrors,
  extensionPage,
  launchExtension,
  openAndWaitFor,
  SAMPLES,
  type ExtensionHandle,
} from './fixtures';

const SAMPLE_PAGES = ['dense-article.html', 'cluttered.html', 'spa.html'];

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
});

test.afterAll(async () => {
  // handle is unset if the browser failed to launch.
  await handle?.context.close();
});

test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
  expectNoExtensionErrors(handle);
});

/** Opens a URL and resolves with true if the content script logged its start message. */
async function loggedActive(page: Page, url: string, waitMs: number): Promise<boolean> {
  const seen = page
    .waitForEvent('console', {
      predicate: (message) => message.text() === 'AdaptLens active',
      timeout: waitMs,
    })
    .then(() => true)
    .catch(() => false);
  await page.goto(url);
  return seen;
}

test('content script loads but stays inert before onboarding consent', async () => {
  // Positive check first: the script really loaded (a crash would not log this line)…
  const page = await openAndWaitFor(
    handle,
    `${SAMPLES}/dense-article.html`,
    'AdaptLens loaded, waiting for consent',
  );
  // …and then it did nothing: no start message, no changes to the page.
  expect(await loggedActive(page, `${SAMPLES}/dense-article.html`, 2_000)).toBe(false);
  expect(await page.locator('[data-adaptlens-style], adaptlens-ui').count()).toBe(0);
  await page.close();
});

test('the build uses stable file names, so a rebuild cannot break an installed copy', () => {
  // Chrome keeps the installed loader in memory until the extension is reloaded;
  // with hashed names a rebuild deleted the module it imports (see decisions.md).
  const manifest = readFileSync('dist/manifest.json', 'utf8');
  expect(manifest).toContain('"assets/index.ts-loader.js"');
  expect(manifest).toContain('"assets/src-content-index.ts.js"');
  expect(manifest).not.toMatch(/-[A-Za-z0-9_]{8}\.js"/);
});

test('popup shows "not set up" and reaches the service worker', async () => {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'popup'));
  await expect(page.getByTestId('popup-status')).toHaveText('Not set up yet.');
  await expect(page.getByTestId('worker-status')).toHaveText('Background service: connected');
  await page.close();
});

test('onboarding consent turns AdaptLens on', async () => {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'onboarding'));
  await page.getByTestId('consent-button').click();
  await expect(page.getByTestId('onboarding-done')).toBeVisible();

  // M4: optional stated needs, saved on the device and clearable.
  await expect(page.getByRole('group', { name: 'What helps you read? (optional)' })).toBeVisible();
  await page.getByTestId('trait-attention').check();
  const traits = () =>
    handle.worker.evaluate(async () => ((await chrome.storage.local.get('userModel')).userModel as { traits: string[] } | undefined)?.traits ?? []);
  await expect.poll(traits).toEqual(['attention']);
  await page.getByTestId('clear-traits').click();
  await expect.poll(traits).toEqual([]);
  await expect(page.getByTestId('trait-attention')).not.toBeChecked();
  await page.close();
});

for (const sample of SAMPLE_PAGES) {
  test(`content script logs "AdaptLens active" on ${sample}`, async () => {
    const page = await handle.context.newPage();
    expect(await loggedActive(page, `${SAMPLES}/${sample}`, 10_000)).toBe(true);
    await page.close();
  });
}

test('popup shows active after consent', async () => {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'popup'));
  await expect(page.getByTestId('popup-status')).toHaveText('Active on this browser.');
  await page.close();
});

test('popup explains when the content script is not running on a tab, and offers a reload', async () => {
  // about:blank never gets content scripts, like a tab whose script failed to load.
  const blank = await handle.context.newPage();
  await blank.goto('about:blank');
  await blank.bringToFront();
  const tabId = await handle.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return tab!.id!;
  });

  const popup = await handle.context.newPage();
  await popup.goto(extensionPage(handle.extensionId, 'popup', `?tab=${tabId}`));
  await expect(popup.getByTestId('page-problem')).toContainText("AdaptLens isn't running on this page");
  await expect(popup.getByTestId('reload-tab')).toBeVisible();
  await expect(popup.getByTestId('page-status')).toHaveText('This page: not adapted');

  await popup.close();
  await blank.close();
});

test('popup shows "running" for a page where the content script answers', async () => {
  const page = await openAndWaitFor(handle, `${SAMPLES}/dense-article.html`, 'AdaptLens active');
  await page.bringToFront();
  const tabId = await handle.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return tab!.id!;
  });
  const popup = await handle.context.newPage();
  await popup.goto(extensionPage(handle.extensionId, 'popup', `?tab=${tabId}`));
  await expect(popup.getByTestId('page-status')).toHaveText('This page: running');
  await expect(popup.getByTestId('page-problem')).toHaveCount(0);
  await popup.close();
  await page.close();
});
