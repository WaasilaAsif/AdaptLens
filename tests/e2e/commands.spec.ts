// Feature C: requests in your own words. The command box (Alt+Shift+K), the
// on-device intent classifier, and the route through the engine: type →
// intent → adaptation (with the toast) → undo, learned per intent.
import { expect, test, type Page } from '@playwright/test';
import {
  engineOff,
  expectNoExtensionErrors,
  expectRestoreCleansUp,
  giveConsent,
  launchExtension,
  openSample,
  tabIdOf,
  type ExtensionHandle,
} from './fixtures';

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
  // "Manual": AdaptLens never acts by itself, so every change in these tests comes from a request.
  await engineOff(handle);
});

test.afterAll(async () => {
  await handle?.context.close();
});

test.beforeEach(async () => {
  await handle.worker.evaluate(async () => {
    const { userModel } = await chrome.storage.local.get('userModel');
    await chrome.storage.local.remove(['commands', 'activity', 'featureFlags']);
    if (userModel) await chrome.storage.local.set({ userModel: { ...userModel, intentPrefs: undefined, preferences: {}, blocked: {} } });
  });
});

test.afterEach(async () => {
  await expectRestoreCleansUp(handle);
  expectNoExtensionErrors(handle);
});

const host = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="command-box"]');
const input = (page: Page) => host(page).getByRole('combobox', { name: 'Ask AdaptLens' });
const toast = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="toast"]').getByRole('region', { name: 'AdaptLens change' });

async function open(page: Page): Promise<void> {
  await page.bringToFront();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+K');
  await expect(input(page)).toBeFocused();
}

async function active(page: Page): Promise<string[]> {
  const tabId = await tabIdOf(handle, page);
  const state = (await handle.worker.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'GET_INTERVENTIONS' }), tabId)) as { active: string[] };
  return state.active;
}

type Stored = {
  userModel?: { intentPrefs?: Record<string, Record<string, { kept: number; undone: number }>> };
  commands?: { recent: string[]; examples: { text: string; intent: string; at: string }[] };
  activity?: { kind: string; id: string; reason: string }[];
};
const stored = () => handle.worker.evaluate(() => chrome.storage.local.get(['userModel', 'commands', 'activity'])) as Promise<Stored>;

test('Alt+Shift+K opens a keyboard-only combobox; arrows move, Esc closes and gives focus back', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await open(page);
  const box = input(page);
  await expect(box).toHaveAttribute('aria-expanded', 'true');
  await expect(box).toHaveAttribute('aria-autocomplete', 'list');
  const list = host(page).getByRole('listbox', { name: 'Actions' });
  await expect(box).toHaveAttribute('aria-controls', (await list.getAttribute('id')) ?? 'missing');
  // Every action is listed, nothing highlighted yet.
  await expect(list.getByRole('option')).toHaveCount(11); // 10 actions + "Start a study session" (feature E)
  await expect(box).not.toHaveAttribute('aria-activedescendant', /.+/);

  await page.keyboard.press('ArrowDown');
  const first = list.getByRole('option').first();
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute('aria-activedescendant', (await first.getAttribute('id')) ?? 'missing');
  await page.keyboard.press('ArrowUp'); // wraps to the last
  await expect(list.getByRole('option').last()).toHaveAttribute('aria-selected', 'true');
  // Focus never leaves the input while moving.
  await expect(box).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(box).toBeFocused();

  // Typing filters the list.
  await box.fill('mode');
  await expect(list.getByRole('option')).toHaveCount(3);

  await page.keyboard.press('Escape');
  await expect(host(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
  expect(await active(page)).toEqual([]);
  await page.close();
});

test('type → intent → adaptation → undo: "this is too cluttered" turns on an adaptation, Undo is learned for that request', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await open(page);
  await input(page).fill('this is too cluttered');
  await page.keyboard.press('Enter');
  await expect(host(page)).toHaveCount(0);

  // The engine applied one of the adaptations for clutter, and says why.
  await expect(toast(page)).toContainText('because you asked: "this is too cluttered"');
  await expect.poll(() => active(page)).toHaveLength(1);
  const [id] = await active(page);
  expect(['focus-mode', 'reader-view']).toContain(id);

  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => active(page)).toEqual([]);
  // Learned for "declutter", not for the struggle context.
  await expect.poll(async () => (await stored()).userModel?.intentPrefs?.declutter?.[id!]).toEqual({ kept: 0, undone: 1 });
  const activity = (await stored()).activity ?? [];
  expect(activity.map((event) => event.kind)).toEqual(['requested', 'undone']);
  expect(activity[0]?.reason).toContain('you asked');
  await page.close();
});

test('typing "undo" switches off the last change; an exact action name runs it and is listed first next time', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await open(page);
  // Exact name, any case: no classifier, exactly this adaptation.
  await input(page).fill('reading ruler');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual(['reading-ruler']);
  await expect(toast(page)).toContainText('because you asked: "Reading ruler"');
  expect((await stored()).commands?.recent).toEqual(['reading-ruler']);

  // Recently used comes first.
  await open(page);
  const groups = host(page).getByRole('group');
  await expect(groups.first()).toContainText('Recently used');
  await expect(groups.first().getByRole('option')).toHaveText([/Reading ruler/]);
  await input(page).fill('undo that');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual([]);
  await expect(page.locator('adaptlens-ui').getByTestId('notice')).toContainText('Undid the reading ruler');
  await expect.poll(async () => (await stored()).userModel?.intentPrefs?.focus?.['reading-ruler']?.undone).toBe(1);
  await page.close();
});

test('unclear text gets "Did you mean…?" with three options; the pick runs and is stored as a labelled example', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await open(page);
  // Unclear on purpose, with "Calmer, dimmer colours" among the guesses (check
  // with `python ml/check_phrases.py "my eyes"` after retraining).
  await input(page).fill('my eyes');
  await page.keyboard.press('Enter');
  const list = host(page).getByRole('listbox');
  await expect(list.getByRole('group', { name: 'Did you mean…?' })).toBeVisible();
  // Three guesses and "None of these"; the first is highlighted for the keyboard.
  await expect(list.getByRole('option')).toHaveCount(4);
  await expect(list.getByRole('option').last()).toHaveText(/None of these/);
  await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');

  // Pick "Calmer, dimmer colours" with the keyboard.
  const names = await list.getByRole('option').locator('.name').allTextContents();
  const index = names.indexOf('Calmer, dimmer colours');
  expect(index).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual(['migraine']);
  const examples = (await stored()).commands?.examples ?? [];
  expect(examples).toHaveLength(1);
  expect(examples[0]).toMatchObject({ text: 'my eyes', intent: 'too-bright' });
  await page.close();
});

test('"None of these" goes back to the list; "restore the page" switches everything off', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await open(page);
  await input(page).fill('hmm');
  await page.keyboard.press('Enter');
  await host(page).getByRole('option', { name: /None of these/ }).click();
  await expect(host(page).getByRole('group', { name: 'Did you mean…?' })).toHaveCount(0);
  await expect(input(page)).toBeFocused();
  expect((await stored()).commands?.examples ?? []).toEqual([]);

  await input(page).fill('make the text bigger');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual(['low-vision']);
  await open(page);
  await input(page).fill('restore the page');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual([]);
  await expect(page.locator('adaptlens-ui').getByTestId('notice')).toContainText('Page restored');
  await page.close();
});

test('an adaptation\'s name is a toggle; "turn off …" and "… band karo" switch it off; the list says what is on', async () => {
  const page = await openSample(handle, 'cluttered.html');
  const notice = page.locator('adaptlens-ui[data-adaptlens-host="notice"]').getByRole('status');
  await open(page);
  await input(page).fill('Focus mode');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual(['focus-mode']);

  // The list marks it as on, and its name now switches it off.
  await open(page);
  await expect(host(page).getByRole('option', { name: /Focus mode \(on\)/ })).toContainText('On here. Enter turns it off.');
  await input(page).fill('focus mode');
  await page.keyboard.press('Enter');
  await expect.poll(() => active(page)).toEqual([]);
  await expect(notice).toContainText('Focus mode is off.');

  // "turn off …" in English, "… band karo" in Roman Urdu.
  const pairs = [
    ['Reading ruler', 'turn off the reading ruler', 'reading-ruler'],
    ['Focus mode', 'focus mode band karo', 'focus-mode'],
  ] as const;
  for (const [name, offText, id] of pairs) {
    await open(page);
    await input(page).fill(name);
    await page.keyboard.press('Enter');
    await expect.poll(() => active(page), name).toEqual([id]);
    await open(page);
    await input(page).fill(offText);
    await page.keyboard.press('Enter');
    await expect.poll(() => active(page), offText).toEqual([]);
  }

  // Already off: it says so instead of doing nothing.
  await open(page);
  await input(page).fill('ruler off');
  await page.keyboard.press('Enter');
  await expect(notice).toContainText("The reading ruler isn't on here.");
  await page.close();
});

test('with the commands flag off, Alt+Shift+K does nothing', async () => {
  await handle.worker.evaluate(() => chrome.storage.local.set({ featureFlags: { commands: false } }));
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+K');
  await page.waitForTimeout(500);
  await expect(host(page)).toHaveCount(0);
  await page.close();
  await handle.worker.evaluate(() => chrome.storage.local.remove('featureFlags'));
});

test('"explain this" explains the text selected before the box opened; Esc gives the selection back', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await page.bringToFront();
  const select = () =>
    page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        const at = node.data.indexOf('sedimentation');
        if (at === -1) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 'sedimentation'.length);
        document.getSelection()!.removeAllRanges();
        document.getSelection()!.addRange(range);
        return;
      }
    });
  await select();
  await page.keyboard.press('Alt+Shift+K');
  await expect(input(page)).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('sedimentation');

  await page.keyboard.press('Alt+Shift+K');
  await input(page).fill('explain this');
  await page.keyboard.press('Enter');
  const card = page.locator('adaptlens-ui[data-adaptlens-host="explain-card"]').getByRole('dialog');
  await expect(card).toBeVisible();
  await expect(card.getByTestId('explain-quote')).toHaveText('sedimentation');
  await page.close();
});
