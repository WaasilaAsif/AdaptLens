// Demo rehearsal on real sites: the scenes of "Real sites" in docs/compare-present-dramatic.md,
// on the same two pages, with the same console snippets (demo/act-1.js, act-2.js, act-3.js).
// Real sites change daily, so run it the night before and again on the morning of the talk.
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { giveConsent, launchExtension, openAndWaitFor, tabIdOf, type ExtensionHandle } from '../e2e/fixtures';

import { GUARDIAN, WIKIPEDIA } from './urls';

let handle: ExtensionHandle;
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
});
test.afterAll(async () => {
  await handle?.context.close();
});

const runAct = async (file: string) => (await handle.worker.evaluate(fs.readFileSync(file, 'utf8'))) as string;
const chip = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="suggestion"]').getByRole('region', { name: 'AdaptLens suggestion' });
const toast = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="toast"]').getByRole('region', { name: 'AdaptLens change' });
const reader = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="reader-view"]').getByRole('dialog');
const marks = (page: Page) =>
  page.locator('adaptlens-ui[data-adaptlens-host="hard-parts"]').getByRole('navigation', { name: 'Hard parts of this page' }).getByTestId('hard-mark');
const box = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="command-box"]').getByRole('combobox', { name: 'Ask AdaptLens' });

/**
 * The Guardian's cookie banner locks the page (no scrolling, focus in its frame) until answered,
 * so AdaptLens sees no reading. The presenter answers it once in their own Chrome beforehand;
 * here it is answered the same way, with the most private choice (reject).
 */
async function answerCookieBanner(page: Page): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    for (const frame of page.frames()) {
      if (frame === page.mainFrame()) continue;
      const reject = frame.getByRole('button', { name: /reject all/i });
      if (await reject.isVisible().catch(() => false)) {
        await reject.click();
        return 'rejected';
      }
      const manage = frame.getByRole('button', { name: /manage or reject|manage/i });
      if (await manage.isVisible().catch(() => false)) await manage.click();
    }
    await page.waitForTimeout(500);
  }
  return 'no banner';
}

async function open(url: string): Promise<Page> {
  const page = await openAndWaitFor(handle, url, 'AdaptLens active');
  await page.bringToFront();
  if (url.includes('theguardian.com')) console.log(`Guardian cookie banner: ${await answerCookieBanner(page)}`);
  return page;
}

async function active(page: Page): Promise<string[]> {
  const tabId = await tabIdOf(handle, page);
  const state = (await handle.worker.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'GET_INTERVENTIONS' }), tabId)) as { active: string[] };
  return state.active;
}

async function ask(page: Page, words: string): Promise<void> {
  await page.keyboard.press('Alt+Shift+K');
  await expect(box(page)).toBeFocused();
  await box(page).fill(words);
  await page.keyboard.press('Enter');
}

async function restore(page: Page): Promise<void> {
  await page.keyboard.press('Alt+Shift+Z');
  await expect.poll(() => active(page)).toEqual([]);
}

/**
 * The presenter's struggle on a real site: Page Down three times, Page Up three times, inside the
 * article text. Not Home: at the very top of a news page there is no paragraph on screen, and
 * AdaptLens only measures reading while article text is visible. Returns seconds taken.
 */
async function struggleUntilToast(page: Page): Promise<string> {
  const started = Date.now();
  // Start at the first real paragraph of the article.
  await page.evaluate(() => {
    const first = [...document.querySelectorAll('main p, article p, #content p, p')].find((p) => (p.textContent ?? '').trim().length > 120);
    if (first) window.scrollTo(0, first.getBoundingClientRect().top + window.scrollY - 80);
  });
  await page.locator('body').click({ position: { x: 2, y: 300 } }).catch(() => undefined);
  const deadline = Date.now() + 90_000;
  while ((await toast(page).count()) === 0 && Date.now() < deadline) {
    for (const key of ['PageDown', 'PageDown', 'PageDown', 'PageUp', 'PageUp', 'PageUp']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(350);
    }
    await page.mouse.move(100 + Math.random() * 300, 300);
  }
  return ((Date.now() - started) / 1000).toFixed(1);
}

for (const [name, url, words] of [
  ['Wikipedia', WIKIPEDIA, 'this is too cluttered'],
  ['Guardian', GUARDIAN, 'ads hatao please'],
] as const) {
  test(`act 1 on ${name}: hard-parts map, suggestion, "${words}" → focus mode, reader view`, async () => {
    await runAct('demo/act-1.js');
    const started = Date.now();
    const page = await open(url);
    // The hard-parts map.
    await expect(marks(page).first()).toBeAttached({ timeout: 15_000 });
    console.log(`${name}: ${await marks(page).count()} hard-part marks`);
    // A suggestion, if the page looks hard enough on load (reported, not required).
    const suggested = await chip(page).waitFor({ timeout: 30_000 }).then(() => true, () => false);
    console.log(`${name}: ${suggested ? `suggestion after ${((Date.now() - started) / 1000).toFixed(1)} s: ${(await chip(page).innerText()).replace(/\s+/g, ' ')}` : 'no suggestion on load (decision: wait)'}`);
    if (suggested) await chip(page).getByRole('button', { name: 'Not now' }).click();
    // Own words → focus mode.
    await ask(page, words);
    await expect.poll(() => active(page)).toEqual(['focus-mode']);
    await restore(page);
    // Reader view by name, with the article in it.
    await ask(page, 'reader view');
    await expect(reader(page)).toBeVisible();
    const chars = await page.evaluate(() => document.querySelector('adaptlens-ui[data-adaptlens-host="reader-view"]')?.shadowRoot?.textContent?.length ?? 0);
    console.log(`${name}: reader view shows ${chars} characters`);
    expect(chars).toBeGreaterThan(2000);
    await page.keyboard.press('Escape');
    await restore(page);
    await page.close();
  });
}

test('act 2 on Wikipedia: struggling → dyslexia-friendly text by itself', async () => {
  await runAct('demo/act-2.js');
  const page = await open(WIKIPEDIA);
  await page.setViewportSize({ width: 700, height: 600 });
  console.log(`Wikipedia act 2: applied by itself after ${await struggleUntilToast(page)} s`);
  await expect(toast(page)).toContainText('AdaptLens turned on easier-to-read text on this tab because');
  expect(await active(page)).toEqual(['reading-profile']);
  await restore(page);
  await page.close();
});

test('act 3 on the Guardian: a different reader → high contrast and 150 % by itself', async () => {
  await runAct('demo/act-3.js');
  const page = await open(GUARDIAN);
  await page.setViewportSize({ width: 700, height: 600 });
  console.log(`Guardian act 3: applied by itself after ${await struggleUntilToast(page)} s`);
  await expect(toast(page)).toContainText('AdaptLens turned on high-contrast mode on this tab because');
  expect(await active(page)).toEqual(['low-vision']);
  const tabId = await tabIdOf(handle, page);
  await expect.poll(() => handle.worker.evaluate((id) => chrome.tabs.getZoom(id), tabId)).toBeCloseTo(1.5, 2);
  await restore(page);
  await expect.poll(() => handle.worker.evaluate((id) => chrome.tabs.getZoom(id), tabId)).toBeCloseTo(1, 2);
  await page.close();
  expect(await runAct('demo/after-demo.js')).toContain('Back to normal');
});
