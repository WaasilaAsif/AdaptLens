// Automated version of the manual "undo exactness" check (testing.md section 9):
// turns every adaptation, in several option variants, on and then off on each
// page and reports any difference in the page's HTML (outerHTML).
//
//   npm run check:undo                                   sample pages only
//   $env:UNDO_URLS="https://a.example,https://b.example"; npm run check:undo
//                                                        samples + real pages (PowerShell)
//
// It also runs as part of `npm run test:e2e` (sample pages only).
import { expect, test, type Page } from '@playwright/test';
import {
  expectRestoreCleansUp,
  expectNoExtensionErrors,
  engineOff,
  giveConsent,
  launchExtension,
  openSample,
  tabIdOf,
  type ExtensionHandle,
  pageHtml,
} from './fixtures';

/** The SPA sample rewrites itself every 5 s, so it is checked in interventions.spec.ts instead. */
const SAMPLE_PAGES = ['dense-article.html', 'cluttered.html'];
const EXTRA_URLS = (process.env.UNDO_URLS ?? '').split(',').map((url) => url.trim()).filter(Boolean);

/** Each adaptation in the option variants that change the most. */
const VARIANTS: { id: string; label: string; options?: Record<string, unknown> }[] = [
  { id: 'reading-profile', label: 'profile: comfortable' },
  { id: 'reading-profile', label: 'profile: dyslexia-friendly', options: { font: 'opendyslexic', lineHeight: 2, softContrast: true } },
  { id: 'reading-profile', label: 'profile: page font', options: { font: 'page', softContrast: false } },
  { id: 'focus-mode', label: 'focus: unstick headers' },
  { id: 'focus-mode', label: 'focus: hide headers', options: { hideStickyHeaders: true } },
  { id: 'reading-ruler', label: 'reading ruler' },
  { id: 'low-vision', label: 'low vision: dark 150%' },
  { id: 'low-vision', label: 'low vision: yellow 250%', options: { theme: 'yellow-on-black', zoomPercent: 250 } },
  { id: 'migraine', label: 'migraine: dim, tint, dim images' },
  { id: 'migraine', label: 'migraine: soft, strong tint', options: { tone: 'soft', warmthPercent: 40, dimImages: false } },
  { id: 'reader-view', label: 'reader view' },
];

let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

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

// The hard-parts rail (no adaptation) is left out; every other AdaptLens host still counts (fixtures.ts).
const outerHtml = pageHtml;
const settle = (page: Page) => page.waitForTimeout(300);

/** Sends a toggle straight to the page's content script (no popup involved). */
async function toggle(tabId: number, id: string, on: boolean, options?: Record<string, unknown>) {
  return handle.worker.evaluate(
    ({ tabId, message }) => chrome.tabs.sendMessage(tabId, message),
    { tabId, message: { type: 'TOGGLE_INTERVENTION', id, on, options } },
  ) as Promise<{ ok: boolean; reason?: string }>;
}

/** A short, readable description of where two HTML strings first differ. */
function describeDifference(before: string, after: string): string {
  let index = 0;
  while (index < before.length && before[index] === after[index]) index++;
  const from = Math.max(0, index - 80);
  const leftovers = (after.match(/data-adaptlens[\w-]*|<adaptlens-ui/g) ?? []).join(', ');
  return [
    `first difference at character ${index} (lengths ${before.length} → ${after.length})`,
    `  before: …${before.slice(from, index + 80).replace(/\s+/g, ' ')}…`,
    `  after:  …${after.slice(from, index + 80).replace(/\s+/g, ' ')}…`,
    leftovers ? `  AdaptLens leftovers: ${leftovers}` : '  no AdaptLens markers left (page changed something itself?)',
  ].join('\n');
}

async function checkPage(page: Page): Promise<void> {
  const tabId = await tabIdOf(handle, page);

  // If the page changes its own HTML while idle (timers, live content), a
  // difference would not be our fault: detect that first and say so.
  const baseline = await outerHtml(page);
  await page.waitForTimeout(1000);
  const stable = (await outerHtml(page)) === baseline;
  test.info().annotations.push({
    type: 'baseline',
    description: stable ? 'page HTML stable while idle' : 'page changes its own HTML while idle: results may be noisy',
  });

  const problems: string[] = [];
  for (const variant of VARIANTS) {
    const before = await outerHtml(page);
    const result = await toggle(tabId, variant.id, true, variant.options);
    await settle(page);
    await toggle(tabId, variant.id, false);
    await settle(page);
    const after = await outerHtml(page);

    const status = !result.ok ? `skipped (${result.reason})` : before === after ? 'identical' : 'DIFFERENT';
    console.log(`  ${status.padEnd(10)} ${variant.label}`);
    if (result.ok && before !== after) problems.push(`${variant.label}: ${describeDifference(before, after)}`);
  }

  expect(problems, `Undo left the page different:\n${problems.join('\n\n')}`).toEqual([]);
  expectNoExtensionErrors(handle);
}

for (const sample of SAMPLE_PAGES) {
  test(`undo restores ${sample} exactly for every adaptation`, async () => {
    console.log(`${sample}:`);
    const page = await openSample(handle, sample);
    await checkPage(page);
    await page.close();
  });
}

for (const url of EXTRA_URLS) {
  test(`undo restores ${url} exactly for every adaptation`, async () => {
    console.log(`${url}:`);
    const page = await handle.context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForEvent('console', { predicate: (m) => m.text() === 'AdaptLens active', timeout: 15_000 }).catch(() => {
      // The page may have logged it before we started listening; the toggles below will tell.
    });
    await checkPage(page);
    await page.close();
  });
}
