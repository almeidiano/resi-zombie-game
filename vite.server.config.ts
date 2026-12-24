import { defineConfig } from 'vite';

// Bundles the server and its dependencies into one file, so the instance never runs npm.
export default defineConfig({
  ssr: { noExternal: true },
  build: { ssr: 'server/index.ts', outDir: 'dist-server', target: 'node22', rollupOptions: { external: ['bufferutil', 'utf-8-validate'], output: { entryFileNames: 'server.mjs' } } },
});
