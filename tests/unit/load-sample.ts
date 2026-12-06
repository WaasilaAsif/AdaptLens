// Loads a sample page into the jsdom document used by a test file.
// Vitest's jsdom runs inline scripts, so they are stripped: the SPA sample stays a
// static snapshot here (its re-rendering is covered by the E2E tests).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadSample(name: string): void {
  const html = readFileSync(resolve('sample-pages', name), 'utf8').replace(
    /<script[\s\S]*?<\/script>/gi,
    '',
  );
  document.open();
  document.write(html);
  document.close();
}

/** The whole page as HTML, used to prove that undo restores it exactly. */
export function pageHtml(): string {
  return document.documentElement.outerHTML;
}
