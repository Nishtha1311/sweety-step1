import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the browser talks only to Vite; /api is proxied to the Express server.
// Same origin means the httpOnly session cookie just works and no CORS setup is needed.
const apiTarget = process.env.API_URL ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': apiTarget, '/health': apiTarget },
  },
  preview: {
    port: 4173,
    proxy: { '/api': apiTarget, '/health': apiTarget },
  },
});
