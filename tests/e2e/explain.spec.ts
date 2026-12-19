// Feature B: Explain this. The card next to the selection, layer 1 (WordNet)
// and layer 2 (Gemini Nano). Playwright's Chromium has the Prompt API but no
// model, so the service worker's LanguageModel is replaced by a stand-in that
// is available, unavailable, slow or erroring.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  engineOff,
  openPopupFor,
  expectNoExtensionErrors,
  expectRestoreCleansUp,
  giveConsent,
  launchExtension,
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
  await expectRestoreCleansUp(handle);
  expectNoExtensionErrors(handle);
});

type Mode = 'available' | 'unavailable' | 'downloadable' | 'slow' | 'erroring' | 'hang-after-first' | 'cold';

/** Replaces Chrome's LanguageModel in the service worker. Records every prompt in globalThis.__prompts. */
async function fakeModel(mode: Mode, answer = 'An aquifer is rock that holds water underground. Wells draw water from it.'): Promise<void> {
  await handle.worker.evaluate(
    ({ mode, answer }) => {
      const scope = globalThis as unknown as Record<string, unknown>;
      scope.__prompts = [];
      scope.__stopped = false;
      const words = answer.split(/(?<= )/);
      const session = {
        clone: async () => session,
        destroy: () => undefined,
        promptStreaming(input: string, options?: { signal?: AbortSignal }) {
          (scope.__prompts as string[]).push(input);
          const priming = input.startsWith('Reply with the word OK');
          let i = 0;
          return new ReadableStream<string>({
            async pull(controller) {
              if (priming) return i++ === 0 ? controller.enqueue('OK') : controller.close();
              if (mode === 'erroring') return controller.error(new Error('model crashed'));
              const wait = mode === 'slow' ? 10_000 : mode === 'hang-after-first' && i > 0 ? 60_000 : 15;
              await new Promise((resolve) => setTimeout(resolve, wait));
              if (options?.signal?.aborted) {
                scope.__stopped = true;
                return controller.error(new Error('aborted'));
              }
              if (i >= words.length) return controller.close();
              controller.enqueue(words[i++]!);
            },
          });
        },
      };
      const api = {
        availability: async () => (mode === 'unavailable' || mode === 'downloadable' ? mode : 'available'),
        // A cold model takes 9 s to load (about the owner's laptop's 4.6 s load plus 5.5 s first prompt).
        create: async () => (mode === 'cold' ? new Promise((resolve) => setTimeout(() => resolve(session), 9000)) : session),
      };
      Object.defineProperty(globalThis, 'LanguageModel', { value: api, configurable: true, writable: true });
    },
    { mode, answer },
  );
}

/** Prompts the card sent (the one-word priming prompt after a model load is left out). */
const prompts = () =>
  handle.worker.evaluate(() => (globalThis as unknown as { __prompts: string[] }).__prompts.filter((p) => !p.startsWith('Reply with the word OK')));

/** Selects the first occurrence of `words` on the page and ends the selection like a mouse would. */
async function selectWords(page: Page, words: string): Promise<void> {
  await page.evaluate((target) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const at = node.data.indexOf(target);
      if (at === -1) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + target.length);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(range);
      const rect = range.getBoundingClientRect();
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: rect.right, clientY: rect.bottom }));
      return;
    }
    throw new Error(`"${target}" not on the page`);
  }, words);
}

const card = (page: Page): Locator => page.locator('adaptlens-ui[data-adaptlens-host="explain-card"]').getByRole('dialog');
const toolbar = (page: Page) => page.locator('adaptlens-ui[data-adaptlens-host="selection-toolbar"]').getByRole('toolbar');

test('toolbar Explain on one word: definition at once, then "Explain more" streams an answer', async () => {
  await fakeModel('available');
  const wordFiles = () =>
    handle.worker.evaluate(() => performance.getEntriesByType('resource').filter((entry) => entry.name.includes('/wordnet/')).map((entry) => entry.name));
  // A long-lived service worker fills the resource-timing buffer: start empty.
  await handle.worker.evaluate(() => {
    performance.clearResourceTimings();
    performance.setResourceTimingBufferSize(1000);
  });
  const filesBefore = await wordFiles();
  const page = await openSample(handle, 'dense-article.html');
  // Nothing of the word list loads when a page starts, not even after the idle warm-up.
  await page.waitForTimeout(4000);
  expect(await wordFiles()).toEqual(filesBefore);
  const before = await page.evaluate(() => document.body.innerHTML);
  const headBefore = await page.evaluate(() => document.head.innerHTML);
  await selectWords(page, 'sedimentation');
  await toolbar(page).getByRole('button', { name: 'Explain' }).click();

  const dialog = card(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-labelledby', 'explain-title');
  // Layer 1: WordNet definition, from the one letter file it needs (read now,
  // or already in the service worker's cache from an earlier spec).
  await expect(dialog.getByTestId('explain-definition')).toContainText('sedimentation');
  const files = await wordFiles();
  // Only the letter it needs, and only if an earlier spec hasn't already put it in the cache.
  for (const name of files.slice(filesBefore.length)) expect(name.endsWith('/wordnet/s.json')).toBe(true);
  await expect(dialog.getByTestId('explain-definition')).toContainText('WordNet');
  // Layer 2 waits for a click on a single word.
  await expect(dialog.getByTestId('explain-answer')).toBeEmpty();
  await dialog.getByRole('button', { name: 'Explain more' }).click();
  await expect(dialog.getByTestId('explain-answer')).toHaveText(/An aquifer is rock that holds water underground\. Wells draw water from it\./);
  await expect(dialog.getByText('AI-generated, may be wrong.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Read aloud' })).toBeVisible();

  // The paragraph went to the model as context, fenced as text, never as instructions.
  const [prompt] = await prompts();
  expect(prompt).toContain('<text>sedimentation</text>');
  expect(prompt).toMatch(/It appears in this paragraph:\n<text>.*sedimentation/);

  // The page itself is untouched.
  expect(await page.evaluate(() => document.body.innerHTML)).toBe(before);
  // Loading the card's code adds nothing to the page's <head> (no modulepreload links).
  expect(await page.evaluate(() => document.head.innerHTML)).toBe(headBefore);

  // Latency: the card's shell (feedback) well within 100 ms of the click.
  const shell = await page.evaluate(() => performance.getEntriesByName('adaptlens:explain-shell').at(-1)?.duration ?? -1);
  console.log(`Explain: shell ${shell.toFixed(1)} ms (opened ${await page.evaluate(() => Math.round(performance.now()))} ms after page load)`);
  expect(shell).toBeGreaterThanOrEqual(0);
  expect(shell).toBeLessThan(100);

  // Second open on the same page: the card's code is already loaded.
  await page.keyboard.press('Escape');
  await selectWords(page, 'sedimentation');
  await page.keyboard.press('Alt+Shift+E');
  await expect(card(page).getByTestId('explain-definition')).toContainText('sedimentation');
  const again = await page.evaluate(() => performance.getEntriesByName('adaptlens:explain-shell').at(-1)?.duration ?? -1);
  const definition = await page.evaluate(() => performance.getEntriesByName('adaptlens:explain-definition').at(-1)?.duration ?? -1);
  console.log(`Explain: shell again ${again.toFixed(1)} ms, definition shown ${definition.toFixed(1)} ms after the key press`);
  expect(again).toBeLessThan(100);
  await page.close();
});

test('keyboard only: Alt+Shift+E opens it, Tab reaches the depth and buttons, Esc closes and gives the selection back', async () => {
  await fakeModel('available');
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'the sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog).toBeFocused();
  // The card takes the toolbar's place, also after the keys are released.
  await page.waitForTimeout(100);
  await expect(toolbar(page)).toHaveCount(0);
  // A longer selection: no dictionary, the explanation starts by itself.
  await expect(dialog.getByTestId('explain-definition')).toHaveCount(0);
  await expect(dialog.getByTestId('explain-answer')).toContainText('An aquifer');
  // Tab moves through the card's controls.
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('radio', { checked: true })).toBeFocused();
  // Arrow keys change the depth: a new answer at that depth.
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await prompts()).length).toBe(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('the sequence of physical, chemical and biological');
  await page.close();
});

test('switching depth teaches AdaptLens the preferred depth for this kind of site', async () => {
  await fakeModel('available');
  await handle.worker.evaluate(async () => {
    const { userModel } = await chrome.storage.local.get('userModel');
    await chrome.storage.local.set({ userModel: { ...(userModel ?? { version: 2, traits: [] }), explainDepth: {} } });
  });
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByText('AI-generated, may be wrong.')).toBeVisible();
  const first = await dialog.getByRole('radio', { checked: true }).getAttribute('value');
  const other = first === 'detailed' ? 'simple' : 'detailed';
  await dialog.getByTestId(`explain-depth-${other}`).check();
  await expect(dialog.getByText('AI-generated, may be wrong.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect
    .poll(() => handle.worker.evaluate(async () => ((await chrome.storage.local.get('userModel')).userModel as { explainDepth: unknown }).explainDepth))
    .toEqual({ other: { [first!]: { kept: 0, undone: 1 }, [other]: { kept: 1, undone: 0 } } });
  await page.close();
});

test('Gemini Nano unavailable: the definition still works and the card says why', async () => {
  await fakeModel('unavailable');
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sedimentation');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByTestId('explain-definition')).toContainText('sedimentation');
  await expect(dialog.getByTestId('explain-unavailable')).toHaveText(/can't run on this computer/);
  await expect(dialog.getByRole('button', { name: 'Explain more' })).toBeHidden();
  await page.keyboard.press('Escape');

  await fakeModel('downloadable');
  await selectWords(page, 'sedimentation');
  await page.keyboard.press('Alt+Shift+E');
  await expect(card(page).getByTestId('explain-unavailable')).toHaveText(/dashboard, under On-device AI/);
  await page.close();
});

test('slow model: after 8 s without a first word the card says so and offers Try again', async () => {
  await fakeModel('slow');
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByTestId('explain-stage')).toHaveText('Reading the paragraph…');
  await expect(dialog.locator('svg.ring')).toBeVisible();
  await expect(dialog.getByTestId('explain-error')).toHaveText("Gemini Nano didn't start answering within 8 seconds.", { timeout: 10_000 });
  await expect(dialog.getByTestId('explain-waiting')).toBeHidden();
  await fakeModel('available');
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(dialog.getByTestId('explain-answer')).toContainText('An aquifer');
  await page.close();
});

test('model error: a calm line, no broken card; closing mid-answer cancels it', async () => {
  await fakeModel('erroring');
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByTestId('explain-error')).toHaveText("Explain more didn't work this time.");
  await page.keyboard.press('Escape');

  // Closing while the answer is still coming stops it (the port is closed).
  await fakeModel('hang-after-first');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  await expect(card(page).getByTestId('explain-answer')).toHaveText(/^An /);
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await page.close();
});

test('not English: says Explain more works in English, still offers Read aloud', async () => {
  await fakeModel('available');
  const page = await openSample(handle, 'dense-article.html');
  await page.evaluate(() => {
    const p = document.createElement('p');
    p.lang = 'ur';
    p.textContent = 'پانی صاف کرنے کا عمل کئی مرحلوں میں ہوتا ہے';
    document.querySelector('article, main, body')!.prepend(p);
  });
  await selectWords(page, 'پانی صاف کرنے کا عمل');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByTestId('explain-language')).toHaveText(/Explain more works in English on this device\./);
  await expect(dialog.getByRole('button', { name: 'Read aloud' })).toBeVisible();
  expect(await prompts()).toEqual([]);
  await page.close();
});

test('nothing selected: one calm line; flag off: no button, no shortcut; Restore closes the card', async () => {
  await fakeModel('available');
  const page = await openSample(handle, 'dense-article.html');
  await page.keyboard.press('Alt+Shift+E');
  await expect(page.locator('adaptlens-ui[data-adaptlens-host="notice"]').getByText('Select a word or a passage first')).toBeVisible();

  await selectWords(page, 'sedimentation');
  await page.keyboard.press('Alt+Shift+E');
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Alt+Shift+Z');
  await expect(card(page)).toHaveCount(0);

  await handle.worker.evaluate(async () => {
    const { featureFlags } = await chrome.storage.local.get('featureFlags');
    await chrome.storage.local.set({ featureFlags: { ...(featureFlags ?? {}), explain: false } });
  });
  await selectWords(page, 'sedimentation');
  await expect(toolbar(page)).toBeVisible();
  await expect(toolbar(page).getByRole('button', { name: 'Explain' })).toHaveCount(0);
  await page.keyboard.press('Alt+Shift+E');
  await page.waitForTimeout(300);
  await expect(card(page)).toHaveCount(0);
  await handle.worker.evaluate(async () => {
    const { featureFlags } = await chrome.storage.local.get('featureFlags');
    await chrome.storage.local.set({ featureFlags: { ...(featureFlags ?? {}), explain: true } });
  });
  await page.close();
});

test('inside reader view: select there, Alt+Shift+E, Esc closes only the card', async () => {
  await fakeModel('available');
  const page = await openSample(handle, 'dense-article.html');
  const popup = await openPopupFor(handle, page);
  await popup.getByTestId('toggle-reader-view').click();
  await popup.close();
  await page.bringToFront();
  const reader = page.locator('adaptlens-ui[data-adaptlens-host="reader-view"]');
  await expect(reader.getByRole('dialog')).toBeVisible();
  // Select a word inside reader view's shadow root.
  await reader.locator('article p').first().evaluate((paragraph) => {
    const text = paragraph.firstChild as Text;
    const at = text.data.indexOf('treatment');
    const range = document.createRange();
    range.setStart(text, at);
    range.setEnd(text, at + 'treatment'.length);
    const selection = (paragraph.getRootNode() as ShadowRoot & { getSelection(): Selection }).getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog).toBeFocused();
  await expect(dialog.getByTestId('explain-quote')).toHaveText('treatment');
  await expect(dialog.getByTestId('explain-definition')).toContainText('treatment');
  await dialog.getByRole('button', { name: 'Explain more' }).click();
  await expect(dialog.getByTestId('explain-answer')).toContainText('An aquifer');
  expect((await prompts())[0]).toMatch(/It appears in this paragraph:\n<text>Municipal water treatment/);
  // The card sits above reader view.
  const onTop = await page.evaluate(() => {
    const host = document.querySelector('adaptlens-ui[data-adaptlens-host="explain-card"]')!;
    const box = host.shadowRoot!.querySelector('.card')!.getBoundingClientRect();
    return document.elementFromPoint(box.left + 20, box.top + 20) === host;
  });
  expect(onTop).toBe(true);
  // Save as note can't pin a note to reader view's copy of the text: it says so.
  const save = dialog.getByRole('button', { name: 'Save as note' });
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  await expect(save).toHaveAccessibleDescription('Notes can only be saved on the page itself.');
  // Still focusable (so keyboard users hear why), and pressing it does nothing.
  await save.focus();
  await page.keyboard.press('Enter');
  await expect(save).toHaveText('Save as note');
  const saved = await handle.worker.evaluate(async () => {
    const annotations = (await chrome.storage.local.get('annotations')).annotations as { highlights: { quote: string }[] } | undefined;
    return (annotations?.highlights ?? []).filter((highlight) => highlight.quote === 'treatment').length;
  });
  expect(saved).toBe(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(reader.getByRole('dialog')).toBeVisible();
  await page.close();
});

test('answers stop at the depth\'s word cap (Normal: 80 words) and the model is stopped', async () => {
  const sentence = 'Water moves slowly through layers of sand and gravel underground. ';
  await fakeModel('available', sentence.repeat(20)); // 200 words
  // The depth is sampled (Thompson sampling) from what earlier tests taught it:
  // make Normal certain for this kind of site, so the cap under test is Normal's.
  await handle.worker.evaluate(async () => {
    const { userModel } = await chrome.storage.local.get('userModel');
    const never = { kept: 0, undone: 1000 };
    const explainDepth = { other: { normal: { kept: 1000, undone: 0 }, simple: never, detailed: never } };
    await chrome.storage.local.set({ userModel: { ...(userModel ?? { version: 2, traits: [] }), explainDepth } });
  });
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByTestId('explain-ai-label')).toBeVisible();
  await expect(dialog.getByRole('radio', { checked: true })).toHaveAttribute('value', 'normal');
  const answer = (await dialog.getByTestId('explain-answer').textContent()) ?? '';
  const words = answer.trim().split(/\s+/).length;
  expect(words).toBeLessThanOrEqual(80);
  expect(words).toBeGreaterThanOrEqual(48);
  expect(answer.trim().endsWith('.')).toBe(true);
  expect((await prompts())[0]).toContain('about 80 words');
  expect(await handle.worker.evaluate(() => (globalThis as unknown as { __stopped: boolean }).__stopped)).toBe(true);
  await page.close();
  await handle.worker.evaluate(async () => {
    const { userModel } = (await chrome.storage.local.get('userModel')) as { userModel: Record<string, unknown> };
    await chrome.storage.local.set({ userModel: { ...userModel, explainDepth: {} } });
  });
});

test('cold model: "Loading…" while Chrome loads it, and the 8 s limit starts once it is ready', async () => {
  await fakeModel('cold');
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByTestId('explain-stage')).toHaveText('Loading on-device model…');
  // Past 8 s of loading, but no timeout: the answer comes once the model is ready.
  await expect(dialog.getByTestId('explain-answer')).toContainText('An aquifer', { timeout: 15_000 });
  await expect(dialog.getByTestId('explain-error')).toHaveCount(0);
  await expect(dialog.getByTestId('explain-waiting')).toBeHidden();
  await page.close();
});

test('extra: a follow-up question is answered in the card with the conversation as context; Save as note keeps it', async () => {
  await fakeModel('available');
  await handle.worker.evaluate(() => chrome.storage.local.set({ annotations: { highlights: [], flags: [] } }));
  const page = await openSample(handle, 'dense-article.html');
  await selectWords(page, 'sequence of physical, chemical and biological');
  await page.keyboard.press('Alt+Shift+E');
  const dialog = card(page);
  await expect(dialog.getByText('AI-generated, may be wrong.')).toBeVisible();
  const question = dialog.getByRole('textbox', { name: 'Ask a follow-up question' });
  await question.fill('Why does the order matter?');
  await question.press('Enter');
  await expect(dialog.getByTestId('explain-followup-answer')).toHaveText(/An aquifer/);
  const [, followUp] = await prompts();
  expect(followUp).toMatch(/Your earlier answer: An aquifer/);
  expect(followUp).toMatch(/Follow-up question: Why does the order matter\?/);
  // Kept only in the card: nothing about it in storage until Save as note.
  expect(JSON.stringify(await handle.worker.evaluate(() => chrome.storage.local.get(null)))).not.toContain('order matter');

  await dialog.getByRole('button', { name: 'Save as note' }).click();
  await expect(dialog.getByRole('button', { name: 'Saved as note' })).toBeDisabled();
  const highlights = await handle.worker.evaluate(
    async () => ((await chrome.storage.local.get('annotations')).annotations as { highlights: { quote: string; note: string }[] }).highlights,
  );
  expect(highlights).toHaveLength(1);
  expect(highlights[0]!.quote).toBe('sequence of physical, chemical and biological');
  expect(highlights[0]!.note).toMatch(/^Explained by Gemini Nano \(AI-generated, may be wrong\):\n.*Q: Why does the order matter\?/s);
  await page.close();
});
