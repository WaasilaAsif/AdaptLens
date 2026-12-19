import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json' with { type: 'json' };

export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // No <link rel="modulepreload"> tags: in a content script Vite's preload
    // helper would add them to the host page's <head> when the Explain card is
    // loaded with import(). AdaptLens never changes a page's DOM, and extension
    // files load from disk, so preloading gains nothing.
    modulePreload: false,
    rollupOptions: {
      // The onboarding page is not referenced by the manifest (the service
      // worker opens it on install), so it has to be listed as an extra entry.
      input: {
        onboarding: 'src/onboarding/index.html',
      },
      // Stable file names (no content hashes). Chrome keeps the content-script
      // loader of the *installed* build in memory until the extension is
      // reloaded. With hashed names, every rebuild deleted the chunk that old
      // loader imports, so every page failed with "Failed to fetch dynamically
      // imported module". Hashes only help HTTP caching, which extensions do not use.
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
  server: {
    // Fixed port so the dev-mode extension always finds the dev server.
    port: 5173,
    strictPort: true,
  },
});
