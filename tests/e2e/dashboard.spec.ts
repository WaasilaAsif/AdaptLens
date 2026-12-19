// M6: onboarding steps, the dashboard (view, unblock, forget, resume, export,
// reset, delete everything) and the paused badge.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  engineOff,
  expectNoExtensionErrors,
  extensionPage,
  giveConsent,
  launchExtension,
  openPopupFor,
  openSample,
  patchSettings,
  tabIdOf,
  type ExtensionHandle,
} from './fixtures';

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
});

test.afterAll(async () => {
  await handle?.context.close();
});

test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
  expectNoExtensionErrors(handle);
});

const stored = <T,>(key: string) =>
  handle.worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key] ?? null, key) as Promise<T | null>;

const LEARNED = {
  version: 2,
  traits: ['attention'],
  preferences: { 'news/struggling': { 'focus-mode': { kept: 3, undone: 1 } } },
  blocked: { news: ['reader-view'] },
  options: { 'low-vision': { theme: 'yellow-on-black', zoomPercent: 200 } },
};
const ACTIVITY = [
  { at: '2026-12-10T10:00:00.000Z', site: 'news.example', kind: 'applied', id: 'focus-mode', reason: 'you scrolled back to re-read several times' },
  { at: '2026-12-10T10:01:00.000Z', site: 'news.example', kind: 'kept', id: 'focus-mode', reason: '' },
];

async function seed(): Promise<void> {
  await handle.worker.evaluate(
    async ({ model, activity }) => chrome.storage.local.set({ userModel: model, activity }),
    { model: LEARNED, activity: ACTIVITY },
  );
}

async function openDashboard(): Promise<Page> {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'dashboard'));
  return page;
}

test('onboarding walks through consent, reading needs and automation level', async () => {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'onboarding'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome to AdaptLens');
  // Every permission is explained before consent.
  const permissions = page.getByTestId('permissions');
  for (const text of ['Read and change the pages you visit', 'Storage', 'Active tab', 'scripting']) {
    await expect(permissions).toContainText(text);
  }
  await page.getByTestId('consent-button').click();
  await expect(page.getByTestId('onboarding-done')).toBeVisible();
  // Focus moves to the new step's heading.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.getByTestId('trait-low-vision').check();
  await page.getByTestId('next-needs').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much should AdaptLens do on its own?');
  await expect(page.getByTestId('automation-suggest')).toBeChecked();
  await page.getByTestId('automation-automatic').check();
  await page.getByTestId('next-level').click();
  await expect(page.getByTestId('onboarding-finished')).toBeVisible();

  const settings = await stored<{ consented: boolean; automationLevel: string }>('settings');
  expect(settings).toMatchObject({ consented: true, automationLevel: 'automatic' });
  expect((await stored<{ traits: string[] }>('userModel'))?.traits).toEqual(['low-vision']);
  await page.close();
  await engineOff(handle);
});

test('the dashboard shows what was learned and done; unblock and forget work', async () => {
  await seed();
  const page = await openDashboard();
  const row = page.getByTestId('learned-news/struggling-focus-mode');
  await expect(row.getByTestId('kept')).toHaveText('3');
  await expect(row.getByTestId('undone')).toHaveText('1');
  await expect(page.getByTestId('learned-news/struggling')).toContainText('News sites, when reading seemed hard');

  await expect(page.getByTestId('activity-item')).toHaveCount(2);
  await expect(page.getByTestId('activity-item').first()).toContainText('You kept focus mode');
  await expect(page.getByTestId('activity-item').last()).toContainText(
    'news.example: Turned on by itself focus mode because you scrolled back to re-read several times',
  );

  await expect(page.getByTestId('remembered-low-vision')).toContainText('yellow on black, 200 % zoom');
  await page.getByRole('button', { name: 'Forget choice for Low-vision mode' }).click();
  await expect(page.getByTestId('remembered-low-vision')).toHaveCount(0);

  await expect(page.getByTestId('blocked-news-reader-view')).toBeVisible();
  await page.getByTestId('blocked-news-reader-view').getByRole('button', { name: /^Unblock/ }).click();
  await expect(page.getByTestId('blocked-news-reader-view')).toHaveCount(0);
  expect((await stored<{ blocked: object; options: object }>('userModel'))).toMatchObject({ blocked: {}, options: {} });
  await page.close();
});

test('pausing a site shows "II" on the badge; the dashboard can resume it', async () => {
  const sample = await openSample(handle, 'cluttered.html');
  const popup = await openPopupFor(handle, sample);
  await popup.getByTestId('pause-site').click();
  await expect(popup.getByTestId('paused-note')).toBeVisible();
  await popup.close();
  const tabId = await tabIdOf(handle, sample);
  const badge = () => handle.worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId);
  await expect.poll(badge).toBe('II');

  const page = await openDashboard();
  await expect(page.getByTestId('paused-sites')).toContainText('127.0.0.1');
  await page.getByRole('button', { name: 'Resume on 127.0.0.1' }).click();
  await expect(page.getByTestId('paused-sites')).toContainText('None.');
  await expect.poll(badge).toBe('');
  await page.close();
  await sample.close();
});

test('export saves everything in one JSON file', async () => {
  await seed();
  const page = await openDashboard();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-all').click()]);
  expect(download.suggestedFilename()).toMatch(/^adaptlens-data-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(await readFile((await download.path())!, 'utf8')) as {
    format: number;
    data: { userModel: unknown; activity: unknown[]; settings: { consented: boolean }; labels: unknown[]; adaptations: object };
  };
  expect(file.format).toBe(1);
  expect(file.data.userModel).toEqual(LEARNED);
  expect(file.data.activity).toHaveLength(2);
  expect(file.data.settings.consented).toBe(true);
  await expect(page.getByTestId('data-status')).toHaveText('Exported all your data.');
  await page.close();
});

test('reset forgets what was learned but keeps reading needs', async () => {
  await seed();
  const page = await openDashboard();
  await page.getByTestId('reset-learning').click();
  // Nothing happens until confirmed; Cancel has focus.
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect((await stored<{ preferences: object }>('userModel'))?.preferences).toEqual(LEARNED.preferences);
  await page.getByTestId('confirm-reset').click();
  await expect(page.getByTestId('learned-empty')).toBeVisible();
  await expect(page.getByTestId('activity-empty')).toBeVisible();
  expect(await stored('userModel')).toEqual({ ...LEARNED, preferences: {}, blocked: {}, options: {} });
  await page.close();
});

test('delete everything wipes all data, undoes every tab and returns to setup', async () => {
  await seed();
  const sample = await openSample(handle, 'cluttered.html');
  const popup = await openPopupFor(handle, sample);
  await popup.getByTestId('toggle-reading-ruler').click();
  await expect.poll(() => sample.evaluate(() => document.querySelector('[data-adaptlens-host]') !== null)).toBe(true);
  await popup.close();

  const page = await openDashboard();
  await page.getByTestId('delete-everything').click();
  await page.getByTestId('confirm-delete-everything').click();
  await page.waitForURL(/onboarding/);
  await expect(page.getByTestId('consent-button')).toBeVisible();

  expect(await handle.worker.evaluate(() => chrome.storage.local.get(null))).toEqual({});
  await expect.poll(() => sample.evaluate(() => document.documentElement.outerHTML)).not.toMatch(/data-adaptlens|<adaptlens-ui/);
  await page.close();
  await sample.close();
  // Leave the browser set up for any later test.
  await giveConsent(handle);
  await patchSettings(handle, { automationLevel: 'manual' });
});

test('the On-device AI line says whether Chrome\'s model can run here (feature B step 0)', async () => {
  // The dashboard checks this whether or not AdaptLens is set up (the test before deleted everything).
  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard'));
  const status = dashboard.getByTestId('ai-status');
  // Never stuck on "Checking…": the check has a 3 s limit.
  await expect(status).not.toHaveAttribute('data-state', 'checking', { timeout: 5000 });
  const state = await status.getAttribute('data-state');
  console.log(`On-device AI in Playwright's Chromium: ${state} — ${await status.textContent()}`);
  expect(['no-api', 'unavailable', 'downloadable', 'downloading', 'available', 'error']).toContain(state);
  // The download button only appears when Chrome says the model can be downloaded.
  await expect(dashboard.getByTestId('ai-download')).toHaveCount(state === 'downloadable' ? 1 : 0);
  await dashboard.close();
});

test('About credits WordNet and links its licence inside the extension', async () => {
  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard'));
  await expect(dashboard.getByTestId('about')).toContainText('WordNet 3.1, © 2011 Princeton University');
  const href = await dashboard.getByTestId('wordnet-licence').getAttribute('href');
  const licence = await dashboard.evaluate(async (url) => (await fetch(url!)).text(), href);
  expect(licence).toContain('WordNet 3.1 Copyright 2011 by Princeton University');
  await dashboard.close();
});

test('the side menu marks the section on screen: it follows scrolling and clicks', async () => {
  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard'));
  await dashboard.setViewportSize({ width: 1280, height: 800 });
  const nav = dashboard.getByTestId('section-nav');
  const current = nav.locator('a[aria-current="location"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText('Reading needs');

  await nav.getByRole('link', { name: 'Paused sites' }).click();
  await expect(current).toHaveText('Paused sites');

  await dashboard.locator('#highlights-heading').evaluate((heading) => window.scrollTo(0, heading.getBoundingClientRect().top + window.scrollY - 40));
  await expect(current).toHaveText('Highlights and notes');

  await dashboard.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(current).toHaveText('About');
  await expect(current).toHaveCSS('font-weight', '700');
  await expect(nav.locator('a[aria-current]')).toHaveCount(1);
  await dashboard.close();
});
