import { defineConfig } from 'vite';

// Writes precache.json: every built file, so the service worker can cache the whole app
// (including parts loaded on demand, like model importers and the video encoder) for offline use.
const precache = () => ({
  name: 'precache-list',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => f.startsWith('assets/'));
    this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) });
  },
});

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify('F · ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC') },
  build: { target: 'es2022', chunkSizeWarningLimit: 8000 },
  server: { host: true },
  plugins: [precache()],
});
