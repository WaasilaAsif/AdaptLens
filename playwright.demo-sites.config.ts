import { defineConfig } from '@playwright/test';

// Demo rehearsal on REAL sites (needs internet; not part of `npm run test:e2e`).
// Plays the presentation's real-site scenes from docs/compare-present-dramatic.md on
// Wikipedia and the Guardian with the same console snippets as the talk. The test browser
// fetches the sites; the extension itself still makes no requests. Run `npm run build` first:
//   npx playwright test -c playwright.demo-sites.config.ts
export default defineConfig({
  testDir: 'tests/demo-sites',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
});
