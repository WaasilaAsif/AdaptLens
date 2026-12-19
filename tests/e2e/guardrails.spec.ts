// Demo-phase guardrails: feature flags, the hidden Developer section and the
// panic button ("Restore this page", popup and Alt+Shift+Z).
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  fakeSpeech,
  inExtensionWorld,
  leftovers,
  NOTHING_LEFT,
  patchSettings,
  tabIdOf,
  engineOff,
  expectNoExtensionErrors,
  extensionPage,
  giveConsent,
  launchExtension,
  openPopupFor,
  openSample,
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
  await handle.worker.evaluate(() => chrome.storage.local.remove(['adaptations', 'featureFlags']));
  expectNoExtensionErrors(handle);
});

async function openDashboard(hash = ''): Promise<Page> {
  const page = await handle.context.newPage();
  await page.goto(extensionPage(handle.extensionId, 'dashboard', hash));
  return page;
}

const storedFlags = () =>
  handle.worker.evaluate(async () => ((await chrome.storage.local.get('featureFlags')).featureFlags ?? null) as Record<string, boolean> | null);

test('the Developer section is hidden until the dashboard is opened with #developer', async () => {
  const dashboard = await openDashboard();
  await expect(dashboard.getByTestId('your-data')).toBeVisible();
  await expect(dashboard.getByTestId('developer')).toHaveCount(0);

  await dashboard.goto(extensionPage(handle.extensionId, 'dashboard', '#developer'));
  await dashboard.reload();
  const developer = dashboard.getByTestId('developer');
  await expect(developer).toBeVisible();
  await expect(developer.getByTestId('flag-profile')).toContainText('Every feature is on');

  // One click: the demo profile is stored and every switch shows it.
  await developer.getByTestId('demo-profile').click();
  await expect.poll(storedFlags).not.toBeNull();
  await developer.getByTestId('flag-labelling').uncheck();
  await expect(developer.getByTestId('flag-profile')).toContainText('Custom');
  await expect.poll(async () => (await storedFlags())?.labelling).toBe(false);
  await developer.getByTestId('all-flags-on').click();
  await expect(developer.getByTestId('flag-profile')).toContainText('Every feature is on');
  await dashboard.close();
});

test('switching a feature off removes it from the page and hides it in the popup', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reading-ruler').click();
  const ruler = page.locator('adaptlens-ui[data-adaptlens-host="reading-ruler"]');
  await expect(ruler).toHaveCount(1);

  const dashboard = await openDashboard('#developer');
  await dashboard.getByTestId('flag-reading-ruler').uncheck();
  await dashboard.getByTestId('flag-flag-problem').uncheck();
  // Off on the page at once, and gone from the popup's list.
  await expect(ruler).toHaveCount(0);
  await popup.reload();
  await popup.getByTestId('toggle-reading-profile').waitFor();
  await expect(popup.getByTestId('toggle-reading-ruler')).toHaveCount(0);
  await expect(popup.getByTestId('flag-problem')).toHaveCount(0);

  // A message from elsewhere cannot switch it on either.
  const reply = await popup.evaluate(
    async (tabId) => chrome.tabs.sendMessage(tabId, { type: 'TOGGLE_INTERVENTION', id: 'reading-ruler', on: true }),
    Number(new URL(popup.url()).searchParams.get('tab')),
  );
  expect(reply.ok).toBe(false);
  await expect(ruler).toHaveCount(0);

  // Switched back on: the saved adaptation comes back by itself.
  await dashboard.getByTestId('flag-reading-ruler').check();
  await expect(ruler).toHaveCount(1);
  await Promise.all([dashboard.close(), popup.close(), page.close()]);
});

// ---------------------------------------------------------------------------
// Panic button

const zoomOf = (page: Page) => page.evaluate(() => Math.round(window.devicePixelRatio * 100) / 100);
const savedAdaptations = () =>
  handle.worker.evaluate(async () => (await chrome.storage.local.get('adaptations')).adaptations ?? {}) as Promise<Record<string, unknown>>;

async function send(page: Page, message: Record<string, unknown>) {
  const tabId = await tabIdOf(handle, page);
  return handle.worker.evaluate(({ tabId, message }) => chrome.tabs.sendMessage(tabId, message), { tabId, message }) as Promise<{
    ok: boolean;
    active: string[];
  }>;
}

/** Turns on as much as possible at once: every adaptation, the feature panel, a highlight, a note card and reading aloud. */
async function everythingOn(page: Page): Promise<void> {
  await patchSettings(handle, { debugPanel: true });
  await handle.worker.evaluate(() =>
    chrome.storage.local.set({
      adaptations: {
        'reading-profile': { font: 'opendyslexic', letterSpacingEm: 0.06, wordSpacingEm: 0.2, lineHeight: 2, maxLineCh: 60, softContrast: true },
        'focus-mode': { hideStickyHeaders: true, sessionMinutes: 25, sessionEndsAt: Date.now() + 25 * 60_000 },
        'reading-ruler': {},
        'low-vision': { theme: 'yellow-on-black', zoomPercent: 150 },
        migraine: { tone: 'dim', warmthPercent: 25, dimImages: true },
      },
    }),
  );
  await expect.poll(() => zoomOf(page)).toBe(1.5);
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="debug-panel"]')).toHaveCount(1);

  // A highlight with its note card open.
  await page.evaluate(() => {
    const paragraph = document.querySelector('article p, main p, p')!;
    const range = document.createRange();
    range.setStart(paragraph.firstChild!, 0);
    range.setEnd(paragraph.firstChild!, 12);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await page.keyboard.press('Alt+Shift+H');
  await expect.poll(() => page.evaluate(() => CSS.highlights.size)).toBeGreaterThan(0);

  // Reading aloud (faked speech), with its card and sentence highlight.
  await fakeSpeech(page, [{ name: 'Microsoft Zira', lang: 'en-US', local: true }]);
  await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('article p, main p, p')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await page.keyboard.press('Alt+Shift+R');
  await expect(page.getByTestId('read-aloud')).toBeVisible();
  await expect.poll(() => inExtensionWorld<number>(page, 'window.__speech.spoken.length')).toBeGreaterThan(0);
}

test('Alt+Shift+Z restores the page at once: adaptations, zoom, cards, highlights and speech', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const original = await page.evaluate(() => document.body.innerHTML);
  await everythingOn(page);
  expect((await leftovers(page)).markers).toBeGreaterThan(0);

  await page.keyboard.press('Alt+Shift+Z');
  await expect.poll(() => leftovers(page)).toEqual(NOTHING_LEFT);
  await expect.poll(() => zoomOf(page)).toBe(1);
  // Speech was cancelled, not left running behind a closed card.
  expect(await inExtensionWorld(page, 'window.__speech.current')).toBeNull();
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(original);
  // Saved adaptations are off too, so the popup shows them Off.
  await expect.poll(savedAdaptations).toEqual({});
  // The highlight is kept for the dashboard, only no longer drawn here.
  const annotations = await handle.worker.evaluate(async () => (await chrome.storage.local.get('annotations')).annotations);
  expect((annotations as { highlights: unknown[] }).highlights).toHaveLength(1);

  await patchSettings(handle, { debugPanel: false });
  await handle.worker.evaluate(() => chrome.storage.local.remove('annotations'));
  await page.close();
});

test('"Restore this page" in the popup does the same, also for reader view, and says so', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reading-profile').click();
  await popup.getByTestId('toggle-reading-ruler').click();
  expect((await send(page, { type: 'TOGGLE_INTERVENTION', id: 'reader-view', on: true })).ok).toBe(true);
  await expect.poll(async () => (await leftovers(page)).markers).toBeGreaterThan(0);

  await popup.getByTestId('restore-page').click();
  await expect(popup.getByTestId('restore-done')).toHaveText(/Page restored/);
  await expect.poll(() => leftovers(page)).toEqual(NOTHING_LEFT);
  await expect(popup.getByTestId('toggle-reading-profile')).toHaveAttribute('aria-pressed', 'false');
  await expect(popup.getByTestId('toggle-reading-ruler')).toHaveAttribute('aria-pressed', 'false');
  await expect(popup.getByTestId('toggle-reader-view')).toHaveAttribute('aria-pressed', 'false');

  // AdaptLens still works afterwards: switching something on again applies it.
  await popup.getByTestId('toggle-reading-ruler').click();
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="reading-ruler"]')).toHaveCount(1);
  await Promise.all([popup.close(), page.close()]);
});

