import { defineConfig } from 'vite';

/**
 * Public path of the production build. The game is published as a GitHub Pages project site at
 * https://t1b4lt.github.io/beating-olive-trees/, so every built URL needs this prefix. The dev server keeps `/`.
 */
const PAGES_BASE = '/beating-olive-trees/';

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? PAGES_BASE : '/',
  devtools: {
    // Devtools are only enabled for the dev server, never for production builds.
    apply: 'serve',
  },
  build: {
    // three.js alone is ~600 kB minified; one game bundle is expected and fine for this project.
    chunkSizeWarningLimit: 1000,
  },
}));
