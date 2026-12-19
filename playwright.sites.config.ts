import { defineConfig } from '@playwright/test';

// Real-site breakage check (M7): `npm run check:sites`. Kept out of the normal
// E2E run because it needs the internet and real sites change daily.
// The test browser fetches the sites; the extension itself still makes no requests.
export default defineConfig({
  testDir: 'tests/sites',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
});
