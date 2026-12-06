// @vitest-environment happy-dom
// File: tests/unit/profiles.test.ts
// Author: Farida
// Tests for applyProfile() in src/content/interventions/profiles.ts (M2).
// The happy-dom line above gives these tests a fake browser page to work with,
// so document.head and <style> elements exist during the tests.

import { describe, it, expect, afterEach } from 'vitest';
import { applyProfile } from '../../src/content/interventions/profiles';
import type { ReadingProfile } from '../../src/shared/types';

// The profile used by every test below.
const profile: ReadingProfile = {
  fontSize: 20,
  lineHeight: 1.8,
  letterSpacing: 0.05,
  wordSpacing: 0.1,
  maxLineWidth: 70,
};

describe('applyProfile (Farida, M2)', () => {
  // Clear the fake page after each test, so one test cannot affect the next.
  afterEach(() => {
    document.head.innerHTML = '';
    document.documentElement.className = '';
  });

  // Test 1: applying a profile writes its values into the page's style.
  it('writes the profile values into the page style', () => {
    applyProfile(profile);
    const css = document.getElementById('adaptlens-profile')?.textContent ?? '';
    expect(css).toContain('font-size: 20px');
    expect(css).toContain('line-height: 1.8');
  });

  // Test 2: the revert function removes both the style and the class.
  it('removes the style and the class when reverted', () => {
    const revert = applyProfile(profile);
    revert();
    expect(document.getElementById('adaptlens-profile')).toBeNull();
    expect(document.documentElement.classList.contains('adaptlens-profile')).toBe(false);
  });

  // Test 3: applying twice leaves only one style element, not two.
  it('keeps only one style element when applied twice', () => {
    applyProfile(profile);
    applyProfile(profile);
    expect(document.querySelectorAll('#adaptlens-profile').length).toBe(1);
  });
});