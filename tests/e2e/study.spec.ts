// Feature E: study sessions. "Start studying" (command box or popup) opens a
// short to-do list; starting a task runs its timer in the focus timer card;
// the focus coach notices drifting (here: leaving the tab for a while) and
// nudges through the controller, naming the task; long pages offer "Continue
// where you left off" after a reload.
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  engineOff,
  expectNoExtensionErrors,
  giveConsent,
  inExtensionWorld,
  launchExtension,
  openPopupFor,
  openSample,
  type ExtensionHandle,
} from './fixtures';

let handle: ExtensionHandle;
test.beforeEach(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
  await engineOff(handle);
});
test.afterEach(async () => {
  expectNoExtensionErrors(handle);
  await handle.context.close();
});

const card = (page: Page, key: string) => page.locator(`adaptlens-ui[data-adaptlens-host="${key}"]`);
const timer = (page: Page) => card(page, 'focus-timer');
const panel = (page: Page) => card(page, 'study-panel').getByRole('dialog', { name: 'Study session' });
const study = () =>
  handle.worker.evaluate(
    async () => (await chrome.storage.local.get('study')).study ?? { active: null, tasks: [], positions: [], nudge: { kept: 0, undone: 0 } },
  ) as Promise<{
    active: { taskId: string | null; driftMoments: number; nudges: number } | null;
    tasks: { id: string; text: string; minutes: number | null; done: boolean }[];
    positions: { page: string; quote: string; progress: number }[];
    nudge: { kept: number; undone: number };
  }>;

/** Types a task into the to-do list and presses Enter. */
async function addTask(page: Page, line: string): Promise<void> {
  const input = panel(page).getByRole('textbox', { name: 'Add a task' });
  await expect(input).toBeFocused();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('status')).toContainText('Added:');
}

/**
 * The reader leaves the tab for `ms` and comes back. Chrome only hides a tab
 * when another window covers it, so AdaptLens's own world is told the tab is
 * hidden (the page's world and the page itself are untouched).
 */
async function leaveTabFor(page: Page, ms: number): Promise<void> {
  const setVisibility = (state: 'hidden' | 'visible') =>
    inExtensionWorld(
      page,
      `(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${state}' });
        document.dispatchEvent(new Event('visibilitychange'));
        return true;
      })()`,
    );
  await setVisibility('hidden');
  await page.waitForTimeout(ms);
  await setVisibility('visible');
}

test('command box: to-do list → task timer → drift nudge → back to it → done → next task', async () => {
  test.setTimeout(90_000);
  const page = await openSample(handle, 'long-article.html');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+K');
  await expect(card(page, 'command-box').getByRole('combobox')).toBeFocused();
  await page.keyboard.type('start studying');
  await page.keyboard.press('Enter');

  // The to-do list, keyboard first: one task per line, an optional time.
  await expect(panel(page)).toBeVisible();
  await addTask(page, 'Read about soil, 15 min');
  await addTask(page, 'Make notes on section 2');
  const tasks = panel(page).getByRole('list', { name: 'Tasks' });
  await expect(tasks.getByRole('listitem')).toHaveCount(2);
  await expect(tasks.getByRole('checkbox', { name: 'Read about soil, 15 minutes' })).not.toBeChecked();
  await expect(tasks.getByRole('checkbox', { name: 'Make notes on section 2' })).toBeVisible();
  expect((await study()).tasks.map((task) => [task.text, task.minutes])).toEqual([
    ['Read about soil', 15],
    ['Make notes on section 2', null],
  ]);

  // Start the first task: focus mode with the task's timer in the existing card.
  await panel(page).getByRole('button', { name: 'Start: Read about soil' }).click();
  await expect(panel(page)).toBeHidden();
  await expect(timer(page).getByText('Task: Read about soil')).toBeVisible();
  await expect(timer(page).getByRole('timer')).toHaveText(/Focus: 1[45]:\d\d left/);
  await expect(timer(page).getByTestId('timer-announce')).toHaveText('Read about soil: timer started, 15 minutes left.');
  await expect(timer(page).getByTestId('timer-announce')).toHaveAttribute('aria-live', 'polite');

  // Reading, then drift: away from the tab for 16 s, then back.
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(2500);
  await leaveTabFor(page, 16_000);
  const nudge = card(page, 'study-nudge').getByRole('region', { name: 'AdaptLens focus coach' });
  await expect(nudge).toBeVisible({ timeout: 5000 });
  await expect(nudge).toContainText('Lost the thread? You were on ‘Read about soil’.');
  await expect(nudge).toContainText('Why: you were away from this tab for a while.');
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 500);
  await nudge.getByRole('button', { name: 'Back to it' }).click();
  await expect(nudge).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(before + 400);
  await expect.poll(async () => (await study()).nudge).toEqual({ kept: 1, undone: 0 });
  await expect.poll(async () => (await study()).active?.driftMoments).toBe(1);

  // Done on the timer card checks the task off and offers the next one.
  await timer(page).getByRole('button', { name: 'Done: Read about soil' }).click();
  const next = card(page, 'study-next').getByRole('region', { name: 'Next task' });
  await expect(next).toContainText('Done: Read about soil.');
  await expect(next).toContainText('Next: Make notes on section 2?');
  await expect(next.getByRole('button', { name: 'Start next' })).toBeFocused();
  await expect(timer(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(timer(page).getByText('Task: Make notes on section 2')).toBeVisible();
  await expect(timer(page).getByRole('timer')).toHaveText(/Focus: 2[45]:\d\d left/);
  const stored = await study();
  expect(stored.tasks.map((task) => task.done)).toEqual([true, false]);
  expect(stored.active?.taskId).toBe(stored.tasks[1]!.id);
});

test('command box: "set a timer" and "timer laga do" open the to-do list (classifier, not the exact name)', async () => {
  const page = await openSample(handle, 'long-article.html');
  for (const said of ['set a timer', 'timer laga do']) {
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Alt+Shift+K');
    await expect(card(page, 'command-box').getByRole('combobox')).toBeFocused();
    await page.keyboard.type(said);
    await page.keyboard.press('Enter');
    await expect(panel(page), said).toBeVisible();
    await expect(panel(page).getByRole('textbox', { name: 'Add a task' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
  }
});

test('popup: start studying; "Not now" counts as undo; Stop keeps the task; unfinished tasks stay; export and Delete everything', async () => {
  test.setTimeout(90_000);
  const page = await openSample(handle, 'long-article.html');
  const popup = await openPopupFor(handle, page);
  const closed = popup.waitForEvent('close');
  await popup.getByTestId('study-open-popup').click();
  await closed;
  await page.bringToFront();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText('No tasks yet.');
  await addTask(page, 'Garden chapter, 20 min');
  await panel(page).getByRole('button', { name: 'Start: Garden chapter' }).click();
  await expect(timer(page).getByText('Task: Garden chapter')).toBeVisible();

  await page.waitForTimeout(1500);
  await leaveTabFor(page, 16_000);
  const nudge = card(page, 'study-nudge').getByRole('region', { name: 'AdaptLens focus coach' });
  await expect(nudge).toBeVisible({ timeout: 5000 });
  await nudge.getByRole('button', { name: 'Not now' }).click();
  await expect(nudge).toBeHidden();
  await expect.poll(async () => (await study()).nudge).toEqual({ kept: 0, undone: 1 });

  // Stop ends the timer; the task stays on the list, not done.
  await timer(page).getByRole('button', { name: 'Stop focus session' }).click();
  await expect(timer(page)).toHaveCount(0);
  await expect.poll(async () => (await study()).active?.taskId).toBeNull();
  expect((await study()).tasks).toMatchObject([{ text: 'Garden chapter', done: false }]);

  const again = await openPopupFor(handle, page);
  await expect(again.getByTestId('study-popup-status')).toHaveText('1 task still to do.');
  await again.getByTestId('study-end-popup').click();
  await expect.poll(async () => (await study()).active).toBeNull();
  await again.close();
  expect((await study()).tasks).toHaveLength(1); // unfinished tasks stay for next time

  // The dashboard lists the task; export carries it; Delete everything removes it.
  const dash = await handle.context.newPage();
  await dash.goto(`chrome-extension://${handle.extensionId}/src/dashboard/index.html`);
  await expect(dash.getByTestId('study-task-list')).toContainText('Garden chapter');
  const download = dash.waitForEvent('download');
  await dash.getByTestId('export-all').click();
  const exported = JSON.parse(fs.readFileSync((await (await download).path())!, 'utf8'));
  expect(exported.data.study.tasks).toMatchObject([{ text: 'Garden chapter', minutes: 20, done: false }]);
  await dash.getByTestId('delete-everything').click();
  await dash.getByTestId('confirm-delete-everything').click();
  await expect.poll(async () => (await study()).tasks).toEqual([]);
});

test('long page, no session: the reading position is remembered and "Continue where you left off" works after a reload', async () => {
  test.setTimeout(60_000);
  const page = await openSample(handle, 'long-article.html');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight * 0.6));
  await expect.poll(async () => (await study()).positions.length, { timeout: 12_000 }).toBe(1);
  const saved = (await study()).positions[0]!;
  expect(saved.progress).toBeGreaterThan(0.4);
  expect(saved.page).toMatch(/^[0-9a-z]+$/); // a hash, not the address

  await page.goto(page.url());
  await expect(page.locator('body')).toBeVisible();
  const resume = card(page, 'study-resume').getByRole('region', { name: 'Continue reading' });
  await expect(resume).toBeVisible({ timeout: 8000 });
  await expect(resume).toContainText('Continue where you left off?');
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(100);
  await resume.getByRole('button', { name: 'Continue' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY / document.documentElement.scrollHeight)).toBeGreaterThan(0.4);

  // The dashboard can forget positions.
  const dash = await handle.context.newPage();
  await dash.goto(`chrome-extension://${handle.extensionId}/src/dashboard/index.html`);
  await expect(dash.getByTestId('study-positions')).toContainText('1 long page');
  await dash.getByTestId('forget-positions').click();
  await expect(dash.getByTestId('study-positions')).toHaveText('None yet.');
});
