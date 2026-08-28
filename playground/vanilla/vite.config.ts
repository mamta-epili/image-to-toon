import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Alias straight to the package sources so playground edits hot-reload
// without rebuilding the libraries first.
export default defineConfig({
  resolve: {
    alias: {
      '@code_with_me/image-to-toon-core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
    },
  },
  server: { port: 5170 },
});
