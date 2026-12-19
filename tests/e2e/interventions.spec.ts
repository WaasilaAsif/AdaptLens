// M2: every intervention toggled from the real popup UI, on every sample page.
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  expectNoExtensionErrors,
  engineOff,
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

// Adaptations are saved for all tabs, so each test starts from a clean slate.
test.afterEach(async () => {
  // Panic button (demo phase): "Restore this page" must clean up whatever this test left open.
  await expectRestoreCleansUp(handle);
  await handle.worker.evaluate(() => chrome.storage.local.remove('adaptations'));
  expectNoExtensionErrors(handle);
});

/** Our reader dialog (pages can have their own role="dialog" elements). */
const readerDialog = (page: Page) =>
  page.locator('adaptlens-ui[data-adaptlens-host="reader-view"]').getByRole('dialog');

const pageHtml = (page: Page) => page.evaluate(() => document.documentElement.outerHTML);

/** A check that the intervention visibly did something on the page. */
const VISIBLE_EFFECT: Record<string, (page: Page) => Promise<void>> = {
  'reading-profile': async (page) => {
    // Polled: the change reaches the page through storage, a moment after the popup updates.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const paragraph = document.querySelector('p')!;
          const style = getComputedStyle(paragraph);
          return Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
        }),
      )
      .toBeGreaterThan(1.5);
  },
  'focus-mode': async (page) => {
    await expect(page.locator('html')).toHaveAttribute('data-adaptlens-focus', '');
  },
  'reading-ruler': async (page) => {
    await expect(page.locator('adaptlens-ui[data-adaptlens-host="reading-ruler"]')).toHaveCount(1);
  },
  'low-vision': async (page) => {
    // Real browser zoom for this tab (page-zoom.ts), not CSS zoom.
    await expect.poll(() => page.evaluate(() => Math.round(window.devicePixelRatio * 100) / 100)).toBe(1.5);
    await expect(page.locator('html')).toHaveAttribute('data-adaptlens-lowvision', '');
  },
  'reader-view': async (page) => {
    await expect(readerDialog(page)).toBeVisible();
  },
};

const IDS = Object.keys(VISIBLE_EFFECT);

for (const sample of ['dense-article.html', 'cluttered.html']) {
  test(`each intervention toggles from the popup and undo restores ${sample} exactly`, async () => {
    const page = await openSample(handle, sample);
    const popup = await openPopupFor(handle, page);
    const original = await pageHtml(page);

    for (const id of IDS) {
      const toggle = popup.getByTestId(`toggle-${id}`);
      await toggle.click();
      // Wait for the content script's reply: the button turns on, or the popup explains why not.
      const message = popup.getByTestId('popup-message');
      await expect
        .poll(async () => (await toggle.getAttribute('aria-pressed')) === 'true' || (await message.isVisible()))
        .toBe(true);
      const turnedOn = (await toggle.getAttribute('aria-pressed')) === 'true';

      if (turnedOn) {
        await VISIBLE_EFFECT[id]!(page);
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      } else {
        // Only reader view may refuse (no article); it must say why.
        expect(id).toBe('reader-view');
        await expect(message).toContainText('No article');
      }
      await expect.poll(() => pageHtml(page), { message: `${id} left changes behind on ${sample}` }).toBe(original);
    }
    await popup.close();
    await page.close();
  });
}

test('focus mode on the cluttered page hides clutter and unsticks the header', async () => {
  const page = await openSample(handle, 'cluttered.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-focus-mode').click();

  await expect(page.locator('aside.left')).toBeHidden();
  await expect(page.locator('aside.right')).toBeHidden();
  await expect(page.locator('main .ad').first()).toBeHidden();
  await expect(page.locator('.popup-promo')).toBeHidden();
  await expect(page.locator('main h1')).toBeVisible();
  const headerPosition = await page.evaluate(() => getComputedStyle(document.querySelector('header')!).position);
  expect(headerPosition).toBe('static');

  await popup.close();
  await page.close();
});

test('the SPA keeps profile and focus mode after re-rendering', async () => {
  const page = await openSample(handle, 'spa.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reading-profile').click();
  await popup.getByTestId('toggle-focus-mode').click();
  await expect(page.locator('#app .ad')).toBeHidden();

  // Each click throws away and rebuilds the page content.
  for (const route of ['cycles', 'habits', 'basics']) {
    await page.click(`nav button[data-route="${route}"]`);
    await expect(page.locator('#app .ad')).toBeHidden();
  }
  // And the 5-second timer re-render.
  const renderText = await page.locator('.meta').textContent();
  await expect(page.locator('.meta')).not.toHaveText(renderText ?? '', { timeout: 7_000 });
  await expect(page.locator('#app .ad')).toBeHidden();
  await expect(page.locator('html')).toHaveAttribute('data-adaptlens-profile', '');
  await expect(page.locator('style[data-adaptlens-style="profile"]')).toHaveCount(1);

  await popup.close();
  await page.close();
});

test('reader view is keyboard-operable: focus starts inside and Escape closes it', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reader-view').click();
  await expect(readerDialog(page)).toBeVisible();

  await page.bringToFront();
  await page.keyboard.press('Tab');
  // M8.5 added "Read aloud" before Close in the reader's top bar.
  await expect(page.getByRole('button', { name: 'Read aloud' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close reader view' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(readerDialog(page)).toHaveCount(0);

  await popup.close();
  await page.close();
});

test('an adaptation switched on in one tab applies to every tab, and off everywhere', async () => {
  const article = await openSample(handle, 'dense-article.html');
  const cluttered = await openSample(handle, 'cluttered.html');
  const popup = await openPopupFor(handle, article);

  await popup.getByTestId('toggle-reading-profile').click();
  await expect(article.locator('html')).toHaveAttribute('data-adaptlens-profile', '');
  await expect(cluttered.locator('html')).toHaveAttribute('data-adaptlens-profile', '');

  // A tab opened afterwards gets it too, without touching the popup.
  const later = await openSample(handle, 'spa.html');
  await expect(later.locator('html')).toHaveAttribute('data-adaptlens-profile', '');

  // Changing an option updates every tab.
  await popup.getByLabel('Line spacing').selectOption('2.4');
  // <style> is not rendered, so its text is read with textContent rather than toContainText.
  await expect
    .poll(() => cluttered.locator('style[data-adaptlens-style="profile"]').evaluate((style) => style.textContent))
    .toContain('line-height: 2.4');

  await popup.getByTestId('toggle-reading-profile').click();
  for (const page of [article, cluttered, later]) {
    await expect(page.locator('html')).not.toHaveAttribute('data-adaptlens-profile');
  }

  for (const page of [popup, article, cluttered, later]) await page.close();
});

test('stopping a focus session in one tab ends focus mode in every tab', async () => {
  const first = await openSample(handle, 'cluttered.html');
  const second = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, first);

  await popup.getByTestId('toggle-focus-mode').click();
  await popup.getByLabel('Timed session').selectOption('15');
  const stop = first.getByRole('button', { name: 'Stop focus session' });
  await expect(stop).toBeVisible();
  await expect(second.getByRole('button', { name: 'Stop focus session' })).toBeVisible();

  await stop.click();
  await expect(first.locator('html')).not.toHaveAttribute('data-adaptlens-focus');
  await expect(second.locator('html')).not.toHaveAttribute('data-adaptlens-focus');
  await expect(popup.getByTestId('toggle-focus-mode')).toHaveAttribute('aria-pressed', 'false');

  for (const page of [popup, first, second]) await page.close();
});
