import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify('D · ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC') },
  build: { target: 'es2022', chunkSizeWarningLimit: 8000 },
  server: { host: true },
});
