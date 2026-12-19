// M8.5: read aloud. Speech is faked inside the content script's own (isolated)
// world, because the test browser has no voices and a page-world stub would not
// reach the extension. Everything else is the real extension.
import { expect, test, type Page } from '@playwright/test';
import {
  engineOff,
  expectNoExtensionErrors,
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
  await handle.worker.evaluate(() => chrome.storage.local.remove(['adaptations', 'readAloud']));
  await patchSettings(handle, { pausedSites: [] });
  expectNoExtensionErrors(handle);
});

/** Runs an expression in AdaptLens's content-script world (via the DevTools protocol). */
async function inExtensionWorld<T>(page: Page, expression: string): Promise<T> {
  const cdp = await page.context().newCDPSession(page);
  const contexts: { id: number; origin: string; auxData?: { type?: string } }[] = [];
  cdp.on('Runtime.executionContextCreated', (event) => contexts.push(event.context));
  await cdp.send('Runtime.enable');
  const world = contexts.find((c) => c.auxData?.type === 'isolated' && c.origin.startsWith('chrome-extension://'));
  if (!world) throw new Error('AdaptLens content-script world not found');
  const result = await cdp.send('Runtime.evaluate', { expression, contextId: world.id, returnByValue: true, awaitPromise: true });
  await cdp.detach();
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value as T;
}

/**
 * A fake speechSynthesis: records what would be spoken and lets the test finish
 * each utterance. `online` voices have localService false and must never be used.
 */
async function fakeSpeech(page: Page, voices: { name: string; lang: string; local: boolean }[]): Promise<void> {
  await inExtensionWorld(
    page,
    `(() => {
      const voices = ${JSON.stringify(voices)}.map((v, i) => ({ voiceURI: v.name, name: v.name, lang: v.lang, localService: v.local, default: i === 0 }));
      const state = { spoken: [], current: null };
      window.__speech = state;
      window.__finish = () => { const u = state.current; state.current = null; u && u.onend && u.onend(new Event('end')); };
      class FakeUtterance { constructor(text) { this.text = text; this.rate = 1; this.pitch = 1; this.lang = ''; this.voice = null; this.onend = null; this.onerror = null; } }
      const synth = {
        getVoices: () => voices,
        speak: (u) => { state.spoken.push({ text: u.text, rate: u.rate, pitch: u.pitch, voice: u.voice && u.voice.name }); state.current = u; },
        cancel: () => { state.current = null; },
        addEventListener() {}, removeEventListener() {},
      };
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
      window.SpeechSynthesisUtterance = FakeUtterance;
    })()`,
  );
}

const spoken = (page: Page) => inExtensionWorld<{ text: string; rate: number; pitch: number; voice: string }[]>(page, 'window.__speech.spoken');
const finish = (page: Page) => inExtensionWorld(page, 'window.__finish()');
const highlighted = (page: Page) =>
  page.evaluate(() => {
    const highlight = CSS.highlights.get('adaptlens-read-aloud');
    return highlight ? [...highlight][0]?.toString() ?? null : null;
  });

const PARAGRAPH = 'First sentence here. Dr. Lee wrote the second one! Third ends it.';

/** Adds a test paragraph and selects it, as a reader would with the mouse. */
async function selectParagraph(page: Page): Promise<string> {
  return page.evaluate((text) => {
    const p = document.createElement('p');
    p.id = 'read-me';
    p.innerHTML = text.replace('second', '<em>second</em>');
    document.body.prepend(p);
    const range = document.createRange();
    range.selectNodeContents(p);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    return document.body.innerHTML;
  }, PARAGRAPH);
}

const card = (page: Page) => page.getByTestId('read-aloud');

test('Alt+Shift+R reads the selection sentence by sentence with an on-device voice, highlighting each', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [
    { name: 'Google US English', lang: 'en-US', local: false },
    { name: 'Microsoft Zira', lang: 'en-US', local: true },
  ]);
  const before = await selectParagraph(page);

  await page.keyboard.press('Alt+Shift+R');
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId('read-aloud-status')).toHaveText('Sentence 1 of 3');
  await expect.poll(() => highlighted(page)).toBe('First sentence here.');
  // The online voice is the default here, but it is never used or offered.
  // (Speech starts a moment after the highlight: Chrome can drop a speak() straight after cancel().)
  await expect.poll(() => spoken(page)).toEqual([{ text: 'First sentence here.', rate: 1, pitch: 1, voice: 'Microsoft Zira' }]);
  await expect(page.getByTestId('read-aloud-voice').locator('option')).toHaveText(['Microsoft Zira']);

  await expect.poll(async () => (await spoken(page)).length).toBe(1);
  await finish(page);
  await expect.poll(() => highlighted(page)).toBe('Dr. Lee wrote the second one!');
  await expect.poll(async () => (await spoken(page)).length).toBe(2);
  await finish(page);
  await expect.poll(() => highlighted(page)).toBe('Third ends it.');
  await expect.poll(async () => (await spoken(page)).map((s) => s.text)).toEqual([
    'First sentence here.',
    'Dr. Lee wrote the second one!',
    'Third ends it.',
  ]);

  // The page text was only read: nothing in the page was changed.
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(before);

  await finish(page);
  await expect(page.getByTestId('read-aloud-pause')).toHaveText('Play');
  expect(await highlighted(page)).toBeNull();
  await page.close();
});

test('controls: pause, speed (remembered), and Escape stops and cleans up', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [{ name: 'Microsoft Zira', lang: 'en-US', local: true }]);
  const before = await selectParagraph(page);
  await page.keyboard.press('Alt+Shift+R');
  await expect(card(page)).toBeVisible();

  // Alt+Shift+R again, with nothing new selected, moves focus into the card.
  await page.evaluate(() => getSelection()!.removeAllRanges());
  await page.keyboard.press('Alt+Shift+R');
  await expect(page.getByTestId('read-aloud-pause')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('read-aloud-pause')).toHaveText('Play');
  await expect(page.getByTestId('read-aloud-live')).toHaveText('Paused');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('read-aloud-pause')).toHaveText('Pause');

  await page.getByTestId('read-aloud-rate').selectOption('1.5');
  await expect.poll(async () => (await spoken(page)).at(-1)?.rate).toBe(1.5);
  await expect
    .poll(() => handle.worker.evaluate(async () => (await chrome.storage.local.get('readAloud')).readAloud))
    .toEqual({ rate: 1.5, pitch: 1, voiceURI: null });

  await page.getByTestId('read-aloud-next').click();
  await expect.poll(() => highlighted(page)).toBe('Dr. Lee wrote the second one!');

  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  expect(await highlighted(page)).toBeNull();
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(before);
  expect(await page.locator('style[data-adaptlens-style="read-aloud"]').count()).toBe(0);
  await page.close();
});

test('says so in plain words when only online voices exist, and sends nothing to them', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [{ name: 'Google US English', lang: 'en-US', local: false }]);
  await selectParagraph(page);
  await page.keyboard.press('Alt+Shift+R');
  await expect(page.getByTestId('read-aloud-no-voice')).toContainText('installed on this computer');
  expect(await spoken(page)).toEqual([]);
  await page.getByTestId('read-aloud-no-voice-ok').click();
  await expect(page.getByTestId('read-aloud-no-voice')).toHaveCount(0);
  await page.close();
});

test('reads inside reader view, highlights there, and stops when reader view closes', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [{ name: 'Microsoft Zira', lang: 'en-US', local: true }]);
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reader-view').click();
  await popup.close();
  await page.bringToFront();

  const reader = page.locator('adaptlens-ui[data-adaptlens-host="reader-view"]');
  await reader.getByRole('button', { name: 'Read aloud' }).click();
  await expect(card(page)).toBeVisible();
  // The title is read first; its highlight Range lives inside reader view's shadow root.
  await expect.poll(() => highlighted(page)).toContain('Water');
  expect(
    await page.evaluate(() => [...CSS.highlights.get('adaptlens-read-aloud')!][0]!.startContainer.getRootNode() instanceof ShadowRoot),
  ).toBe(true);

  // First Escape stops reading; the second closes reader view as before.
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(reader.getByRole('dialog')).toBeVisible();

  await reader.getByRole('button', { name: 'Read aloud' }).click();
  await expect(card(page)).toBeVisible();
  await reader.getByRole('button', { name: 'Close reader view' }).click();
  await expect(card(page)).toHaveCount(0);
  expect(await highlighted(page)).toBeNull();
  await page.close();
});

test('pause on this site leaves the page alone: the shortcut does nothing', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [{ name: 'Microsoft Zira', lang: 'en-US', local: true }]);
  await patchSettings(handle, { pausedSites: ['127.0.0.1'] });
  await expect.poll(() => page.evaluate(() => document.querySelector('adaptlens-ui') === null)).toBe(true);
  await selectParagraph(page);
  await page.keyboard.press('Alt+Shift+R');
  await page.waitForTimeout(300);
  await expect(card(page)).toHaveCount(0);
  expect(await spoken(page)).toEqual([]);
  await page.close();
});

test('voice control: voices grouped by language, pitch (remembered) and "Try voice"', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [
    { name: 'Microsoft Zira - English (United States)', lang: 'en-US', local: true },
    { name: 'Microsoft Hazel - English (United Kingdom)', lang: 'en-GB', local: true },
    { name: 'Microsoft Hortense - French (France)', lang: 'fr-FR', local: true },
    { name: 'Google UK English Male', lang: 'en-GB', local: false },
  ]);
  await selectParagraph(page);
  await page.keyboard.press('Alt+Shift+R');
  await expect(card(page)).toBeVisible();

  // English groups (the page's language) first, then French; no online voice anywhere.
  const voice = page.getByTestId('read-aloud-voice');
  await expect(voice.locator('optgroup')).toHaveCount(3);
  expect(await voice.locator('optgroup').evaluateAll((groups) => groups.map((g) => (g as HTMLOptGroupElement).label))).toEqual([
    'English (United Kingdom)',
    'English (United States)',
    'French (France)',
  ]);
  await expect(voice.locator('option')).toHaveText(['Microsoft Hazel', 'Microsoft Zira', 'Microsoft Hortense']);

  await page.getByTestId('read-aloud-pitch').selectOption('0.75');
  await expect.poll(async () => (await spoken(page)).at(-1)?.pitch).toBe(0.75);
  await voice.selectOption({ label: 'Microsoft Hazel' });
  await expect.poll(async () => (await spoken(page)).at(-1)?.voice).toBe('Microsoft Hazel - English (United Kingdom)');
  await expect
    .poll(() => handle.worker.evaluate(async () => (await chrome.storage.local.get('readAloud')).readAloud))
    .toEqual({ rate: 1, pitch: 0.75, voiceURI: 'Microsoft Hazel - English (United Kingdom)' });

  // "Try voice" pauses reading and plays a sample with the chosen voice and pitch.
  await page.getByTestId('read-aloud-preview').click();
  await expect(page.getByTestId('read-aloud-pause')).toHaveText('Play');
  await expect.poll(async () => (await spoken(page)).at(-1)).toEqual({
    text: 'Hello, I am Microsoft Hazel. This is how I sound at this speed and pitch.',
    rate: 1,
    pitch: 0.75,
    voice: 'Microsoft Hazel - English (United Kingdom)',
  });
  // Play goes back to the sentence that was being read.
  await page.getByTestId('read-aloud-pause').click();
  await expect.poll(async () => (await spoken(page)).at(-1)?.text).toBe('First sentence here.');

  await page.keyboard.press('Escape');
  await page.close();
});

test('the selection toolbar (M8) has a Read aloud button that reads the selection', async () => {
  const page = await openSample(handle, 'dense-article.html');
  await fakeSpeech(page, [{ name: 'Microsoft Zira', lang: 'en-US', local: true }]);
  await page.evaluate((text) => {
    const p = document.createElement('p');
    p.id = 'read-me';
    p.textContent = text;
    document.body.prepend(p);
  }, PARAGRAPH.replace('<em>', ''));
  // Select with the mouse, as a reader would, so the toolbar appears.
  const box = (await page.locator('#read-me').boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const toolbar = page.locator('adaptlens-ui[data-adaptlens-host="selection-toolbar"]').getByRole('toolbar');
  await expect(toolbar.getByRole('button')).toHaveText(['Highlight', 'Add note', 'Read aloud']);

  await toolbar.getByRole('button', { name: 'Read aloud' }).click();
  await expect(card(page)).toBeVisible();
  await expect.poll(async () => (await spoken(page))[0]?.text).toBe('First sentence here.');
  await expect(toolbar).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await page.close();
});
