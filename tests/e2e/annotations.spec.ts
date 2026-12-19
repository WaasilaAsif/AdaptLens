// M8 annotations in the real extension: highlight, note, reload, dashboard,
// flag a problem, pause, and the toolbar setting.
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
  type ExtensionHandle,
} from './fixtures';

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
  await engineOff(handle);
});

test.afterAll(async () => {
  await handle?.context.close();
});

test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
});

interface Stored {
  highlights: { quote: string; note: string; colour: string; page: string }[];
  flags: { issue: string; selector: string; element: string; comment: string; site: string }[];
}
const stored = () =>
  handle.worker.evaluate(async () => ((await chrome.storage.local.get('annotations')).annotations ?? { highlights: [], flags: [] })) as Promise<Stored>;
const clearAnnotations = () => handle.worker.evaluate(() => chrome.storage.local.remove('annotations'));

/** Selects some words in the first paragraph containing them, as a mouse drag would, and ends with mouseup. */
async function selectWords(page: Page, words: string): Promise<void> {
  await page.evaluate((target) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const at = node.data.indexOf(target);
      if (at === -1) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + target.length);
      const selection = document.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      const rect = range.getBoundingClientRect();
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: rect.right, clientY: rect.bottom }));
      return;
    }
    throw new Error(`"${target}" not on the page`);
  }, words);
}

const shownHighlights = (page: Page) =>
  page.evaluate(() =>
    ['yellow', 'green', 'blue', 'pink'].reduce((sum, colour) => sum + (CSS.highlights.get(`adaptlens-${colour}`)?.size ?? 0), 0),
  );
const toolbar = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="selection-toolbar"]').getByRole('toolbar');
const noteCard = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="note-card"]').getByRole('dialog');

test('select text → Highlight: saved, drawn without changing the page, back after reload', async () => {
  await clearAnnotations();
  const page = await openSample(handle, 'dense-article.html');
  const bodyBefore = await page.evaluate(() => document.body.innerHTML);

  await selectWords(page, 'sedimentation basin');
  await expect(toolbar(page)).toBeVisible();
  await toolbar(page).getByRole('button', { name: 'Highlight' }).click();

  await expect.poll(async () => (await stored()).highlights.length).toBe(1);
  const [highlight] = (await stored()).highlights;
  expect(highlight).toMatchObject({ quote: 'sedimentation basin', colour: 'yellow', note: '' });
  expect(highlight!.page).toMatch(/\/dense-article\.html$/);
  await expect.poll(() => shownHighlights(page)).toBe(1);
  // Drawn by Chrome, not by changing the page's HTML.
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(bodyBefore);

  await page.reload();
  await expect.poll(() => shownHighlights(page)).toBe(1);

  const popup = await openPopupFor(handle, page);
  await expect(popup.getByTestId('annotation-counts')).toHaveText('On this page: 1 highlight, 0 flagged problems.');
  await popup.close();
  expectNoExtensionErrors(handle);
  await page.close();
});

test('keyboard highlight, then click it to add a note and change its colour', async () => {
  await clearAnnotations();
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'granular media filtration');
  await page.keyboard.press('Alt+Shift+H');
  await expect.poll(async () => (await stored()).highlights.length).toBe(1);

  // Click in the middle of the highlighted words.
  const point = await page.evaluate(() => {
    const range = [...CSS.highlights.get('adaptlens-yellow')!][0] as Range;
    const rect = range.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await page.mouse.click(point.x, point.y);
  await expect(noteCard(page)).toBeVisible();
  await expect(noteCard(page).getByTestId('note-text')).toBeFocused();
  await noteCard(page).getByTestId('note-text').fill('Ask about this in class');
  await noteCard(page).getByRole('button', { name: 'green' }).click();
  await noteCard(page).getByRole('button', { name: 'Save' }).click();
  await expect(noteCard(page)).toHaveCount(0);

  await expect.poll(async () => (await stored()).highlights[0]?.note).toBe('Ask about this in class');
  expect((await stored()).highlights[0]!.colour).toBe('green');
  await expect.poll(() => page.evaluate(() => CSS.highlights.get('adaptlens-note')?.size ?? 0)).toBe(1);

  // The dashboard lists it and can delete it; the page updates by itself.
  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard'));
  await expect(dashboard.getByTestId('highlight-item')).toHaveCount(1);
  await expect(dashboard.getByTestId('highlight-item')).toContainText('granular media filtration');
  await expect(dashboard.getByTestId('highlight-item')).toContainText('Ask about this in class');
  await dashboard.getByRole('button', { name: /Delete highlight/ }).click();
  await expect(dashboard.getByTestId('highlights-empty')).toBeVisible();
  await expect.poll(() => shownHighlights(page)).toBe(0);

  expectNoExtensionErrors(handle);
  await Promise.all([dashboard.close(), page.close()]);
});

test('flag a problem: pick an element, say what is wrong, see it on the dashboard', async () => {
  await clearAnnotations();
  const page = await openSample(handle, 'cluttered.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('flag-problem').click();

  const card = page.locator('adaptlens-ui[data-adaptlens-host="flag-picker"]').getByRole('dialog');
  await expect(card).toContainText('Flag a problem');
  // Clicking a link chooses it instead of following it.
  const urlBefore = page.url();
  await page.locator('header nav a').first().click();
  expect(page.url()).toBe(urlBefore);
  await expect(card).toContainText("What's the problem here?");
  await expect(card).toContainText('a "Home"');
  await card.getByTestId('flag-issue-contrast').check();
  await card.getByTestId('flag-comment').fill('Yellow on dark grey');
  await card.getByRole('button', { name: 'Save flag' }).click();
  await expect(card).toHaveCount(0);

  await expect.poll(async () => (await stored()).flags.length).toBe(1);
  const [flag] = (await stored()).flags;
  expect(flag).toMatchObject({ issue: 'contrast', comment: 'Yellow on dark grey', element: 'a "Home"', site: '127.0.0.1' });
  expect(await page.evaluate((selector) => document.querySelector(selector)?.textContent, flag!.selector)).toBe('Home');

  // Esc cancels the picker without saving.
  const again = await openPopupFor(handle, page);
  await again.getByTestId('flag-problem').click();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  expect((await stored()).flags).toHaveLength(1);

  const dashboard = await handle.context.newPage();
  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard'));
  await expect(dashboard.getByTestId('flag-item')).toContainText('Text is hard to see (low contrast)');
  await expect(dashboard.getByTestId('flag-site')).toContainText('127.0.0.1');

  expectNoExtensionErrors(handle);
  await Promise.all([dashboard.close(), page.close(), popup.close().catch(() => {}), again.close().catch(() => {})]);
});

test('pausing the site hides highlights; the toolbar can be switched off', async () => {
  await clearAnnotations();
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'coagulation chemistry');
  await toolbar(page).getByRole('button', { name: 'Highlight' }).click();
  await expect.poll(() => shownHighlights(page)).toBe(1);

  await patchSettings(handle, { pausedSites: ['127.0.0.1'] });
  await expect.poll(() => shownHighlights(page)).toBe(0);
  await patchSettings(handle, { pausedSites: [] });
  await expect.poll(() => shownHighlights(page)).toBe(1);

  await patchSettings(handle, { selectionToolbar: false });
  await selectWords(page, 'distribution');
  await page.waitForTimeout(300);
  await expect(toolbar(page)).toHaveCount(0);
  await patchSettings(handle, { selectionToolbar: true });

  expectNoExtensionErrors(handle);
  await page.close();
});
