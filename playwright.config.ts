import { defineConfig } from '@playwright/test';

// E2E tests load the built extension from dist/ (run `npm run build` first;
// `npm run test:e2e` does that) and open the sample pages from a local server.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  // One browser profile per test file, and extension state is shared inside it.
  workers: 1,
  reporter: 'list',
  webServer: {
    command: 'node scripts/serve-samples.mjs',
    url: 'http://127.0.0.1:5500/',
    reuseExistingServer: true,
  },
});
