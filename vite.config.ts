import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json' with { type: 'json' };

export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      // The onboarding page is not referenced by the manifest (the service
      // worker opens it on install), so it has to be listed as an extra entry.
      input: {
        onboarding: 'src/onboarding/index.html',
      },
    },
  },
  server: {
    // Fixed port so the dev-mode extension always finds the dev server.
    port: 5173,
    strictPort: true,
  },
});
