import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Devtools are only enabled for the dev server, never for production builds.
    apply: 'serve',
  },
  build: {
    // three.js alone is ~600 kB minified; one game bundle is expected and fine for this project.
    chunkSizeWarningLimit: 1000,
  },
});
