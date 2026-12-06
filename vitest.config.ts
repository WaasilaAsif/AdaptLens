import { defineConfig } from 'vitest/config';

// Kept separate from vite.config.ts so unit tests do not run the CRXJS plugin.
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
