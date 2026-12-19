// Feature A: the hard-parts map. Marks at the right edge where the page gets
// hard; a mark takes the reader there; read parts turn grey; the feature
// panel lists them; a hard part just ahead lets AdaptLens offer help early.
// Failure paths: no rail without hard parts, flag off, Restore this page.
import { expect, test, type Page } from '@playwright/test';
import {
  engineOff,
  expectNoExtensionErrors,
  expectRestoreCleansUp,
  extensionPage,
  giveConsent,
  inExtensionWorld,
  launchExtension,
  openPopupFor,
  openSample,
  patchSettings,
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

test.afterEach(async () => {
  await expectRestoreCleansUp(handle);
  await handle.worker.evaluate(() => chrome.storage.local.remove(['featureFlags', 'userModel', 'activity']));
  await patchSettings(handle, { automationLevel: 'manual', debugPanel: false });
  expectNoExtensionErrors(handle);
});

const rail = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="hard-parts"]').getByRole('navigation', { name: 'Hard parts of this page' });
const marks = (page: Page) => rail(page).getByTestId('hard-mark');

/** The scoring times AdaptLens measured on this page (performance.measure, in its own world). */
const scoringTimes = (page: Page) =>
  inExtensionWorld<number[]>(page, `performance.getEntriesByName('adaptlens:hard-parts-score').map((e) => e.duration)`);

test('dense article: marks at the hardest parts; a mark scrolls there, tints it and says so', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(marks(page)).toHaveCount(3);
  await expect(marks(page).first()).toHaveAccessibleName(/^Hard part 1 of 3: .+\. Go to it\.$/);

  // Hover shows why the part is hard.
  await marks(page).nth(1).hover();
  const tip = page.locator('adaptlens-ui[data-adaptlens-host="hard-parts"]').getByRole('tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Hard part 2 of 3');

  await page.evaluate(() => window.scrollTo(0, 0));
  await marks(page).nth(2).click();
  // The third hard paragraph ends up near the top of the window.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(rail(page).getByTestId('hard-parts-status')).toHaveText(/^Moved to hard part 3 of 3: /);
  expect(await page.evaluate(() => CSS.highlights.has('adaptlens-hard-part'))).toBe(true);
  // The tint is brief, and the page's own markup never changed.
  await expect.poll(() => page.evaluate(() => CSS.highlights.has('adaptlens-hard-part')), { timeout: 4000 }).toBe(false);
  await page.close();
});

test('keyboard: Tab reaches the marks and Enter goes to the part', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(marks(page)).toHaveCount(3);
  await page.evaluate(() => window.scrollTo(0, 0));
  // The page has no links, so the first Tab lands in AdaptLens's rail.
  await page.keyboard.press('Tab');
  await expect(marks(page).first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(marks(page).nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(marks(page).nth(1)).toBeFocused(); // focus stays on the rail for the next jump
  await page.close();
});

test('long page: scoring stays under 30 ms, and a part on screen long enough turns "read"', async () => {
  const page = await openSample(handle, 'long-article.html');
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect.poll(() => marks(page).count()).toBeGreaterThan(3);
  // Make the page four times longer: the map scores again (it checks every 5 s).
  await page.evaluate(() => {
    const main = document.querySelector('main')!;
    const copy = main.innerHTML;
    main.insertAdjacentHTML('beforeend', copy + copy + copy);
  });
  // From now on, any task over 50 ms on this page would be AdaptLens re-scoring.
  await page.evaluate(() => {
    (window as unknown as { longTasks: number[] }).longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) (window as unknown as { longTasks: number[] }).longTasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  await expect.poll(async () => (await scoringTimes(page)).length, { timeout: 15_000 }).toBeGreaterThan(1);
  const times = await scoringTimes(page);
  console.log(`hard-parts scoring (ms): ${times.map((t) => t.toFixed(1)).join(', ')}; paragraphs: ${await page.locator('p').count()}`);
  expect(Math.max(...times)).toBeLessThan(30);
  expect(await page.evaluate(() => (window as unknown as { longTasks: number[] }).longTasks)).toEqual([]);

  // Go to the first part and stay: after about 100 ms a word it counts as read.
  const first = marks(page).first();
  await first.click();
  await expect(first).toHaveAccessibleName(/, read\. Go to it\.$/, { timeout: 15_000 });
  await expect(first).toHaveClass(/read/);
  await page.close();
});

test('feature panel lists the hard parts; its buttons go there', async () => {
  await patchSettings(handle, { debugPanel: true });
  const page = await openSample(handle, 'dense-article.html');
  await page.setViewportSize({ width: 1000, height: 700 });
  const panel = page.locator('adaptlens-ui[data-adaptlens-host="debug-panel"]');
  const list = panel.getByTestId('hard-parts-list').getByRole('button');
  await expect(list).toHaveCount(3);
  await expect(panel.getByTestId('hard-parts-empty')).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await list.nth(2).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.close();
});

test('no rail on a page without hard parts', async () => {
  const page = await openSample(handle, 'index.html');
  // Give the idle-time scoring a moment, then check nothing was drawn.
  await expect.poll(async () => (await scoringTimes(page)).length).toBeGreaterThan(0);
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="hard-parts"]')).toHaveCount(0);
  await page.close();
});

test('switched off in the Developer section, the rail goes at once; Restore this page hides it', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await expect(marks(page)).toHaveCount(3);
  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard', '#developer'));
  await dashboard.getByTestId('flag-hard-parts').uncheck();
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="hard-parts"]')).toHaveCount(0);
  await dashboard.getByTestId('flag-hard-parts').check();
  await expect(marks(page)).toHaveCount(3);
  await dashboard.close();

  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('restore-page').click();
  await expect(popup.getByTestId('restore-done')).toBeVisible();
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="hard-parts"]')).toHaveCount(0);
  await popup.close();
  await page.close();
});

test('a hard part just ahead: AdaptLens suggests help before the reader gets there, and says why', async () => {
  // A user who keeps focus mode on pages like this when things look hard.
  await handle.worker.evaluate(async () => {
    const counts = (kept: number, undone: number) => ({ kept, undone });
    const arms = {
      'focus-mode': counts(30, 0),
      'reading-ruler': counts(0, 30),
      'reading-profile': counts(0, 30),
      'low-vision': counts(0, 30),
      migraine: counts(0, 30),
      'reader-view': counts(0, 30),
    };
    await chrome.storage.local.set({
      userModel: { version: 2, traits: [], preferences: { 'other/maybe': arms, 'other/struggling': arms }, blocked: {}, options: {} },
    });
  });
  await patchSettings(handle, { automationLevel: 'suggest' });
  const page = await openSample(handle, 'long-article.html');
  await page.bringToFront();
  await page.setViewportSize({ width: 1000, height: 700 });
  const chip = page.locator('adaptlens-ui[data-adaptlens-host="suggestion"]').getByRole('region', { name: 'AdaptLens suggestion' });
  // The first dense part starts about one screen below the top, so it is "ahead" from the start.
  await expect(chip).toBeVisible({ timeout: 25_000 });
  await expect(chip).toContainText('A hard part is coming up (');
  await expect(chip).toContainText('focus mode');
  // The activity log keeps the reason (dashboard, "What AdaptLens did and why").
  const activity = await handle.worker.evaluate(async () => (await chrome.storage.local.get('activity')).activity as { kind: string; id: string; reason: string }[]);
  expect(activity.find((entry) => entry.kind === 'suggested')).toMatchObject({ id: 'focus-mode', reason: expect.stringMatching(/^a hard part is coming up \(/) });
  await page.close();
});
