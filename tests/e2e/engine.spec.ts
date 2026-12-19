// M5: the adaptation loop in the real extension: suggestion → accept → toast →
// undo is learned; "Don't do this again" blocks; automatic changes; pause on site;
// the automation level from the popup.
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  expectNoExtensionErrors,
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
test.setTimeout(120_000);

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
});

test.afterAll(async () => {
  await handle?.context.close();
});

test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
  await handle.worker.evaluate(() => chrome.storage.local.remove(['userModel', 'adaptations', 'activity']));
  await patchSettings(handle, { automationLevel: 'suggest', pausedSites: [], debugPanel: false });
  expectNoExtensionErrors(handle);
});

type Model = {
  preferences: Record<string, Record<string, { kept: number; undone: number }>>;
  blocked: Record<string, string[]>;
};
const userModel = () =>
  handle.worker.evaluate(async () => ((await chrome.storage.local.get('userModel')).userModel ?? null) as Model | null);

const chip = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="suggestion"]').getByRole('region', { name: 'AdaptLens suggestion' });
const toast = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="toast"]').getByRole('region', { name: 'AdaptLens change' });

/** What the content script reports for its tab. */
async function pageState(page: Page) {
  const tabId = await tabIdOf(handle, page);
  return handle.worker.evaluate(
    (tabId) => chrome.tabs.sendMessage(tabId, { type: 'GET_INTERVENTIONS' }),
    tabId,
  ) as Promise<{ active: string[]; local: string[]; paused: boolean }>;
}

/** Sum of learned outcomes of one kind over all contexts. */
const learned = (model: Model | null, kind: 'kept' | 'undone') =>
  Object.values(model?.preferences ?? {}).flatMap((arms) => Object.values(arms)).reduce((sum, counts) => sum + counts[kind], 0);

test('a hard-looking page gets a suggestion; accepting applies it to this tab with an explanation, Undo is learned', async () => {
  // The dense sample looks very hard on load, so after the settle time AdaptLens suggests something.
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  const suggestion = chip(page);
  await expect(suggestion).toBeVisible({ timeout: 30_000 });
  await expect(suggestion).toContainText(/Try .+\?/);
  await expect(suggestion).toContainText(/Why: \w+/);
  // It does not steal focus from the page.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');

  await suggestion.getByRole('button', { name: 'Turn on' }).click();
  await expect(suggestion).toHaveCount(0);
  await expect(toast(page)).toContainText('is on for this tab');
  const state = await pageState(page);
  expect(state.local).toHaveLength(1);
  expect(state.active).toContain(state.local[0]);

  // Applied to this tab only: not saved for all tabs.
  const saved = await handle.worker.evaluate(async () => (await chrome.storage.local.get('adaptations')).adaptations ?? {});
  expect(saved).toEqual({});

  // M6: the badge counts it in purple ("by AdaptLens"), and the popup shows the last change.
  const tabId = await tabIdOf(handle, page);
  await expect.poll(() => handle.worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId)).toBe('1');
  expect(await handle.worker.evaluate((id) => chrome.action.getTitle({ tabId: id }), tabId)).toContain('1 by AdaptLens');
  const popup = await openPopupFor(handle, page);
  await expect(popup.getByTestId('last-change')).toContainText('is on for this tab');
  await popup.close();
  await page.bringToFront();

  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await pageState(page)).active).toEqual([]);
  await expect.poll(async () => learned(await userModel(), 'undone')).toBe(1);
  // M6: the activity log tells the story, with the site name only.
  const activity = await handle.worker.evaluate(
    async () => ((await chrome.storage.local.get('activity')).activity ?? []) as { kind: string; site: string }[],
  );
  expect(activity.map((event) => event.kind)).toEqual(['suggested', 'accepted', 'undone']);
  expect(activity.every((event) => event.site === '127.0.0.1')).toBe(true);
  await page.close();
});

test('"Don\'t suggest this" blocks the adaptation on this kind of site and counts as a no', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  await expect(chip(page)).toBeVisible({ timeout: 30_000 });
  await chip(page).getByRole('button', { name: /^Don't suggest this on/ }).click();
  await expect(chip(page)).toHaveCount(0);
  await expect.poll(async () => Object.values((await userModel())?.blocked ?? {}).flat().length).toBe(1);
  expect(learned(await userModel(), 'undone')).toBe(1);
  await page.close();
});

test("undo from the popup switches off AdaptLens's change and is learned", async () => {
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  await expect(chip(page)).toBeVisible({ timeout: 30_000 });
  await chip(page).getByRole('button', { name: 'Turn on' }).click();
  await expect.poll(async () => (await pageState(page)).local).toHaveLength(1);
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('undo-last-change').click();
  await expect(popup.getByTestId('last-change')).toHaveCount(0);
  await expect.poll(async () => (await pageState(page)).active).toEqual([]);
  await expect.poll(async () => learned(await userModel(), 'undone')).toBe(1);
  await popup.close();
  await page.close();
});

test('the popup sets the automation level; "Only when I ask" stops suggestions', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await expect(popup.getByTestId('automation-suggest')).toBeChecked();
  await popup.getByTestId('automation-manual').check();
  await expect.poll(async () =>
    handle.worker.evaluate(async () => ((await chrome.storage.local.get('settings')).settings as { automationLevel: string }).automationLevel),
  ).toBe('manual');
  await popup.close();
  await page.bringToFront();
  // Well past the settle time, and no suggestion.
  await page.waitForTimeout(16_000);
  await expect(chip(page)).toHaveCount(0);
  await page.close();
});

test('automatic level: once AdaptLens is confident, it applies by itself and explains why', async () => {
  // A user whose history says: when really struggling here, the reading ruler is
  // always kept and everything else undone; when only "maybe" struggling, every
  // offer was undone. So no early "page looks hard" suggestion takes the slot.
  await handle.worker.evaluate(async () => {
    const counts = (kept: number, undone: number) => ({ kept, undone });
    const arms = {
      'reading-ruler': counts(30, 0),
      'reading-profile': counts(0, 30),
      'focus-mode': counts(0, 30),
      'low-vision': counts(0, 30),
      migraine: counts(0, 30),
      'reader-view': counts(0, 30),
    };
    const noArms = { ...arms, 'reading-ruler': counts(0, 30) };
    await chrome.storage.local.set({
      userModel: {
        version: 2,
        traits: ['reading-difficulty'],
        preferences: { 'other/struggling': arms, 'other/maybe': noArms },
        blocked: {},
        options: {},
      },
    });
  });
  await patchSettings(handle, { automationLevel: 'automatic', debugPanel: true });
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  await page.setViewportSize({ width: 600, height: 500 });

  // Act out a struggling reader: read down, go back up, again and again; select text.
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const deadline = Date.now() + 75_000;
  while ((await toast(page).count()) === 0 && Date.now() < deadline) {
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(maxScroll * 0.8));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(100 + Math.random() * 300, 200);
    await page.waitForTimeout(800);
  }
  const panelText = (key: string) =>
    page.locator(`adaptlens-ui[data-adaptlens-host="debug-panel"] [data-prediction="${key}"]`).textContent();
  const why = `struggle: ${await panelText('struggle')}; last decision: ${await panelText('decision')}`;
  await expect(toast(page), why).toContainText('AdaptLens turned on the reading ruler on this tab because');
  expect((await pageState(page)).local).toEqual(['reading-ruler']);
  await page.close();
});

test('pause on this site removes every adaptation there and stops AdaptLens; resume brings it back', async () => {
  const page = await openSample(handle, 'cluttered.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reading-ruler').click();
  await expect.poll(async () => (await pageState(page)).active).toContain('reading-ruler');

  await popup.getByTestId('pause-site').click();
  await expect(popup.getByTestId('paused-note')).toBeVisible();
  await expect.poll(async () => (await pageState(page)).paused).toBe(true);
  expect((await pageState(page)).active).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toMatch(/data-adaptlens|<adaptlens-ui/);

  await popup.getByTestId('pause-site').click();
  await expect.poll(async () => (await pageState(page)).active).toContain('reading-ruler');
  await popup.close();
  await page.close();
});
