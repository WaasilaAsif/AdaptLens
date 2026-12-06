import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';

const EXTENSION_PATH = path.resolve('dist');
const SAMPLES = 'http://127.0.0.1:5500';
const SAMPLE_PAGES = ['dense-article.html', 'cluttered.html', 'spa.html'];

let context: BrowserContext;
let extensionId: string;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  // Extensions need a persistent context. channel 'chromium' uses Playwright's
  // own Chromium (new headless mode), which still honours --load-extension.
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  extensionId = new URL(worker.url()).host;
});

test.afterAll(async () => {
  // context is unset if the browser failed to launch.
  await context?.close();
});

function extensionPage(page: string): string {
  return `chrome-extension://${extensionId}/src/${page}/index.html`;
}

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

test('content script stays inert before onboarding consent', async () => {
  const page = await context.newPage();
  expect(await loggedActive(page, `${SAMPLES}/dense-article.html`, 2_000)).toBe(false);
  await page.close();
});

test('popup shows "not set up" and reaches the service worker', async () => {
  const page = await context.newPage();
  await page.goto(extensionPage('popup'));
  await expect(page.getByTestId('popup-status')).toHaveText('Not set up yet.');
  await expect(page.getByTestId('worker-status')).toHaveText('Background service: connected');
  await page.close();
});

test('onboarding consent turns AdaptLens on', async () => {
  const page = await context.newPage();
  await page.goto(extensionPage('onboarding'));
  await page.getByTestId('consent-button').click();
  await expect(page.getByTestId('onboarding-done')).toBeVisible();
  await page.close();
});

for (const sample of SAMPLE_PAGES) {
  test(`content script logs "AdaptLens active" on ${sample}`, async () => {
    const page = await context.newPage();
    expect(await loggedActive(page, `${SAMPLES}/${sample}`, 10_000)).toBe(true);
    await page.close();
  });
}

test('popup shows active after consent', async () => {
  const page = await context.newPage();
  await page.goto(extensionPage('popup'));
  await expect(page.getByTestId('popup-status')).toHaveText('Active on this browser.');
  await page.close();
});
