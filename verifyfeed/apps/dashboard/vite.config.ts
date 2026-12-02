import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const demoMediaDir = resolve(import.meta.dirname, '../../packages/contracts/demo-media');

const MEDIA_TYPES: Record<string, string | undefined> = { svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png' };

/** Serves and emits the shared demo photos at /demo-media/*. */
function demoMedia(): Plugin {
  return {
    name: 'verifyfeed-demo-media',
    configureServer(server) {
      server.middlewares.use('/demo-media/', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0]!.replace(/^\//, ''));
        const type = MEDIA_TYPES[name.split('.').pop() ?? ''];
        if (!/^[\w.-]+$/.test(name) || !type) return next();
        try {
          res.setHeader('Content-Type', type);
          res.end(readFileSync(resolve(demoMediaDir, name)));
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const file of readdirSync(demoMediaDir)) {
        this.emitFile({ type: 'asset', fileName: `demo-media/${file}`, source: readFileSync(resolve(demoMediaDir, file)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), demoMedia()],
  // Windows: a lower-case drive letter in the cwd (c:\ vs C:\) makes symlinked
  // workspace packages resolve React under a second module id. Force one copy.
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173 },
  build: {
    // Main chunk (React, Radix, Motion, shared UI) is ~320 kB gzipped; routes are split.
    chunkSizeWarningLimit: 1200,
  },
});
