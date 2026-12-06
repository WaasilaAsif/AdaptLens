import { describe, expect, it } from 'vitest';
import { pageAccess } from '../../src/shared/page-access';

describe('pageAccess', () => {
  it('recognises browser pages and the Web Store', () => {
    for (const url of [
      'chrome://extensions/',
      'chrome-extension://abc/src/popup/index.html',
      'about:blank',
      'edge://settings',
      'view-source:https://example.com',
      'https://chromewebstore.google.com/detail/x',
      'https://chrome.google.com/webstore/category/extensions',
    ]) {
      expect(pageAccess(url), url).toBe('browser-page');
    }
  });

  it('treats local files separately and everything else as normal', () => {
    expect(pageAccess('file:///C:/page.html')).toBe('file');
    expect(pageAccess('https://developer.mozilla.org/')).toBe('normal');
    expect(pageAccess('http://localhost:5500/spa.html')).toBe('normal');
    expect(pageAccess(undefined)).toBe('normal');
  });
});
