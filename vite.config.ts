import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // online API (Cloudflare Pages Functions via `npm run dev:api` / `npm run dev:online` on :8788), incl. the
    // realtime WebSockets (/api/rt/lobby, /api/rt/room/:id); same-origin in production
    proxy: {
      '/api': { target: 'http://localhost:8788', changeOrigin: false, ws: true },
    },
    watch: {
      // tens of thousands of sprite/vendor files: never watch them (reloads + CPU)
      ignored: ['**/vendor/**', '**/public/sprites/**', '**/public/audio/**', '**/art/**', '**/docs/**'],
    },
  },
  build: {
    chunkSizeWarningLimit: 4000,
  },
});
