import { defineConfig } from '@playwright/test';

// Demo rehearsal (not part of `npm run test:e2e`): runs the presentation storyline
// from demo/act-1.js, act-2.js and act-3.js in the built extension, so the team can check
// the night before that every scripted moment happens. Run `npm run build` first, then:
//   npx playwright test -c playwright.demo.config.ts
export default defineConfig({
  testDir: 'tests/demo',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  webServer: {
    command: 'node scripts/serve-samples.mjs',
    url: 'http://127.0.0.1:5500/',
    reuseExistingServer: true,
  },
});
