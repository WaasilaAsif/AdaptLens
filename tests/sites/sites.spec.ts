// Real-site breakage check (M7): `npm run check:sites`.
//
// Opens a list of real, varied sites with the development build loaded and,
// for every adaptation, checks that:
//   - it applies (or declines with a clear reason, e.g. "No article found"),
//   - the article text stays visible (paragraphs of 80+ characters),
//   - it adds no sideways scrolling,
//   - switching it off leaves no AdaptLens markers and, on pages that do not
//     change themselves while idle, the exact same HTML,
//   - no AdaptLens error appears in the console,
// and records how long page analysis takes. Results go to
// docs/breakage-report.md. Real sites change daily: a failure is a lead to
// investigate, not proof of a bug.
import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { engineOff, giveConsent, launchExtension, tabIdOf, type ExtensionHandle } from '../e2e/fixtures';

interface Site {
  name: string;
  /** Fixed address, or a front page plus a pattern to pick the first matching article link. */
  url: string;
  pickLink?: RegExp;
  /** 'html' = normal page; 'text' = plain .txt (shown by Chrome as HTML); 'svg' = must be left alone. */
  kind: 'html' | 'text' | 'svg';
}

const SITES: Site[] = [
  { name: 'Wikipedia article', url: 'https://en.wikipedia.org/wiki/Dyslexia', kind: 'html' },
  { name: 'MDN reference', url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p', kind: 'html' },
  { name: 'BBC News article', url: 'https://www.bbc.com/news', pickLink: /\/news\/articles\/[a-z0-9]+$/, kind: 'html' },
  { name: 'Guardian article', url: 'https://www.theguardian.com/international', pickLink: /theguardian\.com\/[a-z-]+\/\d{4}\/[a-z]{3}\/\d{2}\/[a-z0-9-]+$/, kind: 'html' },
  { name: 'GitHub README', url: 'https://github.com/microsoft/TypeScript', kind: 'html' },
  { name: 'Stack Overflow question', url: 'https://stackoverflow.com/questions/11227809/why-is-processing-a-sorted-array-faster-than-processing-an-unsorted-array', kind: 'html' },
  { name: 'Hacker News', url: 'https://news.ycombinator.com/', kind: 'html' },
  { name: 'GOV.UK guidance', url: 'https://www.gov.uk/help/accessibility-statement', kind: 'html' },
  { name: 'NHS condition page', url: 'https://www.nhs.uk/conditions/dyslexia/', kind: 'html' },
  { name: 'W3C WAI intro', url: 'https://www.w3.org/WAI/fundamentals/accessibility-intro/', kind: 'html' },
  { name: 'Reddit community', url: 'https://www.reddit.com/r/dyslexia/', kind: 'html' },
  { name: 'Plain text file (RFC)', url: 'https://www.rfc-editor.org/rfc/rfc2616.txt', kind: 'text' },
  { name: 'SVG image', url: 'https://upload.wikimedia.org/wikipedia/commons/0/02/SVG_logo.svg', kind: 'svg' },
];

const VARIANTS: { id: string; label: string; options?: Record<string, unknown> }[] = [
  { id: 'reading-profile', label: 'Reading profile' },
  { id: 'focus-mode', label: 'Focus mode' },
  { id: 'reading-ruler', label: 'Reading ruler' },
  { id: 'low-vision', label: 'Low-vision' },
  { id: 'migraine', label: 'Migraine' },
  { id: 'reader-view', label: 'Reader view' },
];

interface Cell {
  ok: boolean;
  text: string;
}
interface SiteResult {
  site: Site;
  url: string;
  started: string;
  noisy: boolean;
  analysisMs: number[];
  cells: Record<string, Cell>;
  errors: string[];
  notes: string[];
}

const results: SiteResult[] = [];
let handle: ExtensionHandle;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  handle = await launchExtension();
  await giveConsent(handle);
  await engineOff(handle);
});

test.afterAll(async () => {
  await writeFile('docs/breakage-report.md', renderReport(results), 'utf8');
  await handle?.context.close();
});

// --- measurements made in the page (the page's own world) -------------------

/** Characters of visible article-like text: paragraphs of 80+ characters. */
const articleText = (page: Page) =>
  page.evaluate(() => {
    let total = 0;
    for (const p of document.querySelectorAll('p, pre')) {
      const text = (p as HTMLElement).innerText ?? '';
      const visible = (p as HTMLElement).checkVisibility?.({ checkVisibilityCSS: true }) ?? true;
      if (visible && text.length >= 80) total += text.length;
    }
    return total;
  });

const sidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 5);

/** The element reaching furthest past the right edge (for the report), e.g. "pre.code (1450 px)". */
const widestOverflow = (page: Page) =>
  page.evaluate(() => {
    let worst: { name: string; right: number } | null = null;
    for (const element of document.body.querySelectorAll('*')) {
      const right = element.getBoundingClientRect().right;
      if (right > window.innerWidth + 5 && (worst === null || right > worst.right)) {
        const classes = typeof element.className === 'string' ? element.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        worst = { name: `${element.tagName.toLowerCase()}${classes ? `.${classes}` : ''}`, right: Math.round(right) };
      }
    }
    return worst ? `${worst.name} (${worst.right} px)` : 'unknown element';
  });

const outerHtml = (page: Page) => page.evaluate(() => document.documentElement.outerHTML);

const markersLeft = (page: Page) =>
  page.evaluate(() => (document.documentElement.outerHTML.match(/data-adaptlens[\w-]*|<adaptlens-ui/g) ?? []).length);

const readerTextLength = (page: Page) =>
  page.evaluate(
    () => document.querySelector('adaptlens-ui[data-adaptlens-host="reader-view"]')?.shadowRoot?.textContent?.length ?? 0,
  );

async function toggle(tabId: number, id: string, on: boolean, options?: Record<string, unknown>) {
  return handle.worker.evaluate(
    ({ tabId, message }) => chrome.tabs.sendMessage(tabId, message),
    { tabId, message: { type: 'TOGGLE_INTERVENTION', id, on, options } },
  ) as Promise<{ ok: boolean; reason?: string }>;
}

/** Follows a front page to its first article link when the site has no fixed article address. */
async function resolveUrl(site: Site): Promise<string> {
  if (!site.pickLink) return site.url;
  const page = await handle.context.newPage();
  try {
    await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).href));
    return links.find((href) => site.pickLink!.test(href)) ?? site.url;
  } finally {
    await page.close();
  }
}

// --- one test per site -------------------------------------------------------

for (const site of SITES) {
  test(site.name, async () => {
    const url = await resolveUrl(site);
    const result: SiteResult = { site, url, started: '', noisy: false, analysisMs: [], cells: {}, errors: [], notes: [] };
    results.push(result);

    const page = await handle.context.newPage();
    page.on('console', (message) => {
      const text = message.text();
      const timing = /^AdaptLens timing: page analysis ([\d.]+) ms$/.exec(text);
      if (timing) result.analysisMs.push(Number(timing[1]));
      if (message.type() === 'error' && (text.startsWith('AdaptLens:') || text.includes('chrome-extension://'))) {
        result.errors.push(text.slice(0, 200));
      }
    });
    page.on('pageerror', (error) => {
      if ((error.stack ?? '').includes('chrome-extension://')) result.errors.push(error.message.slice(0, 200));
    });

    const started = page
      .waitForEvent('console', { predicate: (m) => m.text() === 'AdaptLens active', timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
    } catch (error) {
      result.started = 'page did not load';
      result.notes.push(String(error).split('\n')[0]!);
      await page.close();
      return;
    }

    if (site.kind === 'svg') {
      // Must be left alone: no start, no markers, no errors.
      await page.waitForTimeout(3000);
      result.started = (await started) ? 'STARTED (should not)' : 'left alone (by design)';
      if ((await markersLeft(page)) > 0) result.notes.push('AdaptLens markers on an SVG');
      await page.close();
      return;
    }

    result.started = (await started) ? 'yes' : 'NO';
    if (result.started !== 'yes') {
      await page.close();
      return;
    }

    try {
      await checkAdaptations(page, result);
    } catch (error) {
      // E.g. a bot check that reloads the page in the middle of the run.
      result.notes.push(`check interrupted: ${String(error).split('\n')[0]}`);
    }
    await page.close();
  });
}

async function checkAdaptations(page: Page, result: SiteResult): Promise<void> {
  // Cookie banners etc. are not touched: we test the page as a first-time visitor sees it.
  const tabId = await tabIdOf(handle, page);
  const baseline = await outerHtml(page);
  await page.waitForTimeout(1500);
  result.noisy = (await outerHtml(page)) !== baseline;
  const baseText = await articleText(page);
  const baseSideways = await sidewaysScroll(page);
  if (baseText === 0) result.notes.push('no article-like paragraphs found (page may block automated browsers)');

  for (const variant of VARIANTS) {
    const before = await outerHtml(page);
    const startedAt = Date.now();
    const applied = await toggle(tabId, variant.id, true, variant.options);
    const took = Date.now() - startedAt;
    await page.waitForTimeout(600);

    const problems: string[] = [];
    let summary = '';
    if (!applied.ok) {
      const declinedNicely = variant.id === 'reader-view' && /no article/i.test(applied.reason ?? '');
      summary = declinedNicely ? 'no article (declined)' : `failed: ${applied.reason}`;
      if (!declinedNicely) problems.push(summary);
    } else if (variant.id === 'reader-view') {
      const length = await readerTextLength(page);
      summary = `${length} chars shown`;
      if (length < 300) problems.push(`reader view shows only ${length} characters`);
    } else {
      const kept = baseText === 0 ? 1 : (await articleText(page)) / baseText;
      summary = `text ${Math.round(kept * 100)} %`;
      if (kept < 0.7) problems.push(`only ${Math.round(kept * 100)} % of article text visible`);
      if (!baseSideways && (await sidewaysScroll(page))) problems.push(`adds sideways scrolling: ${await widestOverflow(page)}`);
    }

    await toggle(tabId, variant.id, false);
    await page.waitForTimeout(400);
    const left = await markersLeft(page);
    if (left > 0) problems.push(`${left} AdaptLens markers left after Off`);
    else if (applied.ok && !result.noisy) {
      const after = await outerHtml(page);
      if (after !== before) {
        problems.push('HTML differs after Off');
        result.notes.push(`${variant.label}: ${firstDifference(before, after)}`);
      }
    }

    result.cells[variant.label] = {
      ok: problems.length === 0,
      text: [summary, `${took} ms`, ...problems].filter(Boolean).join('; '),
    };
  }
}

// Sites are only recorded above (so one broken site does not skip the rest);
// this last test fails if anything needs a look.
test('summary: no breakage found', () => {
  const problems = results.flatMap((row) => [
    ...(row.started === 'yes' || row.started.startsWith('left alone') || row.started === 'page did not load'
      ? []
      : [`${row.site.name}: started = ${row.started}`]),
    ...Object.entries(row.cells).filter(([, cell]) => !cell.ok).map(([label, cell]) => `${row.site.name} / ${label}: ${cell.text}`),
    ...row.errors.map((error) => `${row.site.name}: ${error}`),
    ...row.notes.filter((note) => note.includes('markers')).map((note) => `${row.site.name}: ${note}`),
  ]);
  expect(problems, 'see docs/breakage-report.md').toEqual([]);
});

/** Where two HTML strings first differ, short enough for the report. */
function firstDifference(before: string, after: string): string {
  let index = 0;
  while (index < before.length && before[index] === after[index]) index++;
  const clip = (text: string) => text.slice(Math.max(0, index - 60), index + 60).replace(/\s+/g, ' ').replace(/\|/g, '\\|');
  return `first difference at character ${index}: before \`…${clip(before)}…\` after \`…${clip(after)}…\``;
}

// --- report ------------------------------------------------------------------

function renderReport(rows: SiteResult[]): string {
  const date = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const head = ['Site', 'Started', ...VARIANTS.map((v) => v.label), 'Page analysis (max)', 'Errors'];
  const lines = [
    '# Real-site breakage report',
    '',
    `Generated by \`npm run check:sites\` on ${date} UTC (development build, Playwright Chromium, 1280×720, first visit, no cookies).`,
    'Real sites change daily: re-run before relying on a result. ✓ = passed every check, ✗ = see the reason.',
    '"text NN %" = share of article paragraphs still visible while the adaptation is on; "NN ms" = time to apply, including the message round trip.',
    '',
    `| ${head.join(' | ')} |`,
    `|${head.map(() => '---').join('|')}|`,
  ];
  for (const row of rows) {
    const cells = VARIANTS.map((v) => {
      const cell = row.cells[v.label];
      return cell ? `${cell.ok ? '✓' : '✗'} ${cell.text}` : '–';
    });
    const analysis = row.analysisMs.length > 0 ? `${Math.max(...row.analysisMs).toFixed(0)} ms` : '–';
    const name = `[${row.site.name}](${row.url})${row.noisy ? ' (changes itself)' : ''}`;
    lines.push(`| ${[name, row.started, ...cells, analysis, row.errors.length === 0 ? 'none' : row.errors.join('<br>')].join(' | ')} |`);
  }
  const notes = rows.flatMap((row) => row.notes.map((note) => `- ${row.site.name}: ${note}`));
  if (notes.length > 0) lines.push('', '## Notes', '', ...notes);
  lines.push('');
  return lines.join('\n');
}
