// M3: sensing (debug panel shows the live feature vector) and labelling mode
// (question → stored answer → JSON export from the dashboard).
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  expectNoExtensionErrors,
  extensionPage,
  engineOff,
  giveConsent,
  launchExtension,
  openPopupFor,
  openSample,
  type ExtensionHandle,
} from './fixtures';

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });
test.setTimeout(60_000);

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
  await engineOff(handle);
});

test.afterAll(async () => {
  await handle?.context.close();
});

/** Research settings are global, so each test starts with both tools off and no answers. */
async function setResearch(patch: Record<string, unknown>): Promise<void> {
  await handle.worker.evaluate(async (patch) => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), ...patch } });
  }, patch);
}

const storedLabels = () =>
  handle.worker.evaluate(async () => {
    const { labels } = await chrome.storage.local.get('labels');
    return (labels ?? []) as { label: number; site: string; features: number[]; raw: Record<string, number> }[];
  });

test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
  await setResearch({ debugPanel: false, labellingMode: false, labellingIntervalSec: 60 });
  await handle.worker.evaluate(() => chrome.storage.local.remove('labels'));
  expectNoExtensionErrors(handle);
});

const debugPanel = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="debug-panel"]');
const labelPrompt = (page: Page) =>
  page.locator('adaptlens-ui[data-adaptlens-host="label-prompt"]').getByRole('dialog', { name: 'Is this section hard to read?' });

/** Reads the raw value shown for one feature in the debug panel. */
const rawValue = async (page: Page, feature: string) =>
  Number(await debugPanel(page).locator(`tr[data-feature="${feature}"] .raw`).textContent());

test('the debug panel shows all 14 features and picks up a scroll-back', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByText('Research tools').click();
  await popup.getByTestId('debug-panel-toggle').check();

  const panel = debugPanel(page);
  await expect(panel.getByRole('region', { name: 'AdaptLens features (debug)' })).toBeVisible();
  await expect(panel.locator('tbody tr')).toHaveCount(14);
  // Filled straight away, not only after the first 5-second tick.
  // The dense sample has ~110-word sentences: Flesch is below 0 there (very difficult),
  // which is a real score, not an error (the normalised value clamps it to 0).
  await expect.poll(async () => Number.isFinite(await rawValue(page, 'fleschPage'))).toBe(true);
  expect(await rawValue(page, 'fleschPage')).toBeLessThan(30);
  expect(await rawValue(page, 'avgLineLengthChars')).toBeGreaterThan(0);

  // M4 prediction: the page-difficulty guess is there on load; the dense sample looks hard.
  const predicted = (key: string) => panel.locator(`[data-prediction="${key}"]`);
  await expect(predicted('model')).toHaveText('hand-set prior');
  await expect(predicted('category')).toContainText('other');
  const pageDifficulty = Number((await predicted('page').textContent())!.replace(/[^\d]/g, ''));
  expect(pageDifficulty).toBeGreaterThan(60);
  // The struggle state appears with the first 5-second vector.
  await expect(predicted('struggle')).toContainText(/\d+ % → (ok|maybe|struggling)/, { timeout: 12_000 });

  // Read down, then go back up over text already read. The dense sample is
  // short at full width, so a narrow window makes it long enough to scroll.
  await page.bringToFront();
  await page.setViewportSize({ width: 600, height: 500 });
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(maxScroll, 'sample page must scroll further than the 150 px scroll-back threshold').toBeGreaterThan(400);
  for (const fraction of [0.25, 0.5, 0.75, 1]) {
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(maxScroll * fraction));
    await page.waitForTimeout(150);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => rawValue(page, 'scrollBacksPerMin'), { timeout: 12_000 }).toBeGreaterThan(0);

  // The panel never changes the page itself: only our shadow host was added.
  await panel.getByRole('button', { name: 'Close the AdaptLens debug panel' }).click();
  await expect(panel).toHaveCount(0);
  await expect(popup.getByTestId('debug-panel-toggle')).not.toBeChecked();
  await popup.close();
  await page.close();
});

test('labelling mode asks, stores the answer and exports it as JSON', async () => {
  await setResearch({ labellingMode: true, labellingIntervalSec: 2 });
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  await page.mouse.move(200, 200);

  const prompt = labelPrompt(page);
  await expect(prompt).toBeVisible({ timeout: 15_000 });
  // Keyboard users land on the question straight away.
  await expect(prompt.getByRole('button', { name: 'Yes' })).toBeFocused();
  await prompt.getByRole('button', { name: 'Yes' }).click();
  await expect(prompt).toHaveCount(0);

  await expect.poll(async () => (await storedLabels()).length).toBe(1);
  const [answer] = await storedLabels();
  expect(answer!.label).toBe(1);
  expect(answer!.site).toBe('127.0.0.1');
  expect(answer!.features).toHaveLength(14);

  // Export from the dashboard.
  await setResearch({ labellingMode: false });
  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard'));
  await expect(dashboard.getByTestId('labels-total')).toHaveText('1');
  await expect(dashboard.getByTestId('labels-hard')).toHaveText('1');
  const [download] = await Promise.all([
    dashboard.waitForEvent('download'),
    dashboard.getByTestId('export-labels').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^adaptlens-labels-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(file.format).toBe('adaptlens-labels');
  expect(file.featureNames).toHaveLength(14);
  expect(file.samples).toHaveLength(1);
  // No page text in the export: a phrase from the article must not appear anywhere.
  const pageText = (await page.locator('p').first().textContent())!.trim().slice(0, 40);
  expect(JSON.stringify(file)).not.toContain(pageText);

  // Delete needs a confirmation.
  await dashboard.getByTestId('delete-labels').click();
  await dashboard.getByTestId('confirm-delete-labels').click();
  await expect(dashboard.getByTestId('labels-total')).toHaveText('0');
  await dashboard.close();
  await page.close();
});

test('the question can be dismissed with Escape without storing anything', async () => {
  await setResearch({ labellingMode: true, labellingIntervalSec: 2 });
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  await page.mouse.move(200, 200);

  const prompt = labelPrompt(page);
  await expect(prompt).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(prompt).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await storedLabels()).toEqual([]);

  // Switching labelling off removes any open question and stops asking.
  await setResearch({ labellingMode: false });
  await page.waitForTimeout(3000);
  await expect(prompt).toHaveCount(0);
  await page.close();
});
