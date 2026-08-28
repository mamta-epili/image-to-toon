import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/, so CI sets BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@code_with_me/image-to-toon-core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
      '@code_with_me/image-to-toon-react': fileURLToPath(new URL('../../packages/react/src/index.ts', import.meta.url)),
    },
  },
  server: { port: 5171 },
});
