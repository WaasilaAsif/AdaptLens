// Demo rehearsal: the presentation storyline, exactly as docs/compare-present-dramatic.md
// tells it, with the same console snippets (demo/act-1.js, act-2.js, act-3.js). Each scripted
// moment must happen, and the time it took is printed so the script's timings stay honest.
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectNoExtensionErrors, giveConsent, launchExtension, openSample, tabIdOf, type ExtensionHandle } from '../e2e/fixtures';

let handle: ExtensionHandle;
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
});
test.afterAll(async () => {
  await handle?.context.close();
});
test.afterEach(() => expectNoExtensionErrors(handle));

/** Runs a demo snippet in the service worker, as pasting it into its console does. */
async function runAct(file: string): Promise<string> {
  return (await handle.worker.evaluate(fs.readFileSync(file, 'utf8'))) as string;
}

const chip = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="suggestion"]').getByRole('region', { name: 'AdaptLens suggestion' });
const toast = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="toast"]').getByRole('region', { name: 'AdaptLens change' });
const reader = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="reader-view"]').getByRole('dialog');

/** The presenter's End / Home, Home / End: reading down, going back up to re-read. Returns seconds taken. */
async function struggleUntilToast(page: Page): Promise<string> {
  const started = Date.now();
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const deadline = Date.now() + 90_000;
  while ((await toast(page).count()) === 0 && Date.now() < deadline) {
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(maxScroll * 0.8));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(100 + Math.random() * 300, 200);
    await page.waitForTimeout(800);
  }
  return ((Date.now() - started) / 1000).toFixed(1);
}

async function pageState(page: Page) {
  const tabId = await tabIdOf(handle, page);
  return handle.worker.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'GET_INTERVENTIONS' }), tabId) as Promise<{
    active: string[];
    options: Record<string, { font?: string }>;
  }>;
}

for (const run of [1, 2, 3]) {
  test(`act 1, scene 1 (run ${run}): the dense article suggests reader view; Turn on opens it`, async () => {
    expect(await runAct('demo/act-1.js')).toContain('Act 1 ready');
    const started = Date.now();
    const page = await openSample(handle, 'dense-article.html');
    await page.bringToFront();
    await expect(chip(page)).toBeVisible({ timeout: 45_000 });
    console.log(`Act 1: suggestion after ${((Date.now() - started) / 1000).toFixed(1)} s: ${await chip(page).innerText()}`);
    await expect(chip(page)).toContainText(/reader view/i);
    await chip(page).getByRole('button', { name: 'Turn on' }).click();
    await expect(reader(page)).toBeVisible();
    expect((await pageState(page)).active).toContain('reader-view');
    await page.keyboard.press('Escape');
    await expect(reader(page)).toBeHidden();
    await page.close();
  });
}

test('act 1, scene 1d: "this is too cluttered" → focus mode and "i keep losing my place" → ruler, every time', async () => {
  await runAct('demo/act-1.js');
  const page = await openSample(handle, 'cluttered.html');
  const box = page.locator('adaptlens-ui[data-adaptlens-host="command-box"]').getByRole('combobox', { name: 'Ask AdaptLens' });
  for (let i = 0; i < 5; i++) {
    await page.bringToFront();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Alt+Shift+K');
    await expect(box).toBeFocused();
    await box.fill('this is too cluttered');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await pageState(page)).active).toEqual(['focus-mode']);
    await page.keyboard.press('Alt+Shift+Z');
    await expect.poll(async () => (await pageState(page)).active).toEqual([]);
  }
  // "I keep losing my place" → the reading ruler, every time.
  for (let i = 0; i < 3; i++) {
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Alt+Shift+K');
    await expect(box).toBeFocused();
    await box.fill('i keep losing my place');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await pageState(page)).active).toEqual(['reading-ruler']);
    await page.keyboard.press('Alt+Shift+Z');
    await expect.poll(async () => (await pageState(page)).active).toEqual([]);
  }
  await page.close();
});

for (const run of [1, 2]) {
  test(`act 2, scene 7 (run ${run}): struggling → AdaptLens switches dyslexia-friendly text on by itself`, async () => {
    expect(await runAct('demo/act-2.js')).toContain('Act 2 ready');
    const page = await openSample(handle, 'dense-article.html');
    await page.bringToFront();
    await page.setViewportSize({ width: 600, height: 500 });
    console.log(`Act 2: applied by itself after ${await struggleUntilToast(page)} s`);
    await expect(toast(page)).toContainText('AdaptLens turned on easier-to-read text on this tab because');
    const state = await pageState(page);
    expect(state.active).toEqual(['reading-profile']);
    expect(state.options['reading-profile']?.font).toBe('opendyslexic');
    await page.keyboard.press('Alt+Shift+Z');
    await page.close();
  });
}

for (const run of [1, 2]) {
  test(`act 3 (run ${run}): a different reader, same struggle → high-contrast mode switched on by itself`, async () => {
    expect(await runAct('demo/act-3.js')).toContain('Act 3 ready');
    const page = await openSample(handle, 'dense-article.html');
    await page.bringToFront();
    await page.setViewportSize({ width: 600, height: 500 });
    console.log(`Act 3: applied by itself after ${await struggleUntilToast(page)} s`);
    await expect(toast(page)).toContainText('AdaptLens turned on high-contrast mode on this tab because');
    const state = await pageState(page);
    expect(state.active).toEqual(['low-vision']);
    // The browser zoom really changed (150 %), and Restore puts it back.
    const tabId = await tabIdOf(handle, page);
    await expect.poll(() => handle.worker.evaluate((id) => chrome.tabs.getZoom(id), tabId)).toBeCloseTo(1.5, 2);
    await page.keyboard.press('Alt+Shift+Z');
    await expect.poll(() => handle.worker.evaluate((id) => chrome.tabs.getZoom(id), tabId)).toBeCloseTo(1, 2);
    await page.close();
  });
}

test('after the demo: the reset snippet puts AdaptLens back to "Suggest changes"', async () => {
  expect(await runAct('demo/after-demo.js')).toContain('Back to normal');
  const settings = await handle.worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings as { automationLevel: string });
  expect(settings.automationLevel).toBe('suggest');
});
