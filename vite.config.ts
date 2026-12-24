import { defineConfig } from 'vite';

// `npm run server` runs the multiplayer server next to the page during development.
const proxy = { '/ws': { target: 'ws://localhost:8080', ws: true } };

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { proxy },
  preview: { proxy },
});
