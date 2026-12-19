// AdaptLens's own themes (after C): the dashboard choice applies at once to the
// dashboard and to AdaptLens's cards on open pages; migraine-friendly mode
// keeps AdaptLens's cards dark; export carries the setting; Delete everything resets it.
import { test, expect, type Page } from '@playwright/test';
import { engineOff, expectNoExtensionErrors, extensionPage, giveConsent, launchExtension, openPopupFor, openSample, type ExtensionHandle } from './fixtures';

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

/** The command box's computed background, and its host's theme attributes. */
async function boxLook(page: Page) {
  const host = page.locator('adaptlens-ui[data-adaptlens-host="command-box"]');
  const box = host.getByTestId('command-box');
  await expect(box).toBeVisible();
  return {
    theme: await host.getAttribute('data-theme'),
    mode: await host.getAttribute('data-mode'),
    background: await box.evaluate((el) => getComputedStyle(el).backgroundColor),
  };
}

test('the theme chosen on the dashboard applies at once to the dashboard and the cards on a page', async () => {
  const page = await openSample(handle, 'dense-article.html');
  const dash = await handle.context.newPage();
  await dash.goto(extensionPage(handle.extensionId, 'dashboard'));
  const html = dash.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'ink-teal');
  await expect(html).toHaveAttribute('data-mode', 'light');
  const paper = () => dash.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await paper()).toBe('rgb(250, 248, 243)'); // #FAF8F3

  await dash.getByTestId('theme-reading-room').check();
  await dash.getByTestId('mode-dark').check();
  await expect(html).toHaveAttribute('data-theme', 'reading-room');
  await expect(html).toHaveAttribute('data-mode', 'dark');
  expect(await paper()).toBe('rgb(22, 24, 28)'); // #16181C

  await page.bringToFront();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+K');
  const look = await boxLook(page);
  expect(look).toMatchObject({ theme: 'reading-room', mode: 'dark' });
  expect(look.background).not.toBe('rgb(255, 255, 255)');
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="command-box"]').getByTestId('command-beta')).toHaveText('Beta');
  await page.keyboard.press('Escape');

  // Export carries it; Delete everything resets it.
  const exported = await handle.worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
  expect(exported).toMatchObject({ theme: 'reading-room', colourMode: 'dark' });
  await dash.bringToFront();
  await dash.getByTestId('delete-everything').click();
  await dash.getByTestId('confirm-delete-everything').click();
  await expect(html).toHaveAttribute('data-theme', 'ink-teal');
  await expect(html).toHaveAttribute('data-mode', 'light');
});

test("migraine-friendly mode keeps AdaptLens's own cards dark in a light theme", async () => {
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-migraine').click();
  await popup.close();
  await page.bringToFront();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+Shift+K');
  expect(await boxLook(page)).toMatchObject({ theme: 'ink-teal', mode: 'dark' });
});
