/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Seeded runnable-shell Vite config. Extend as the app needs (aliases, env, proxy, build options).
export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.PORT) || 5173 },
  preview: { port: Number(process.env.PORT) || 4173 },
  // Vitest reads this block when the workspace has no vitest.config.* (one, if authored, replaces it).
  // Unit tests are co-located under src/; Playwright specs (e2e/, *.spec.ts) use a different runner.
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', '**/*.spec.ts', 'node_modules/**', 'dist/**'],
    // node by default; any .test.tsx and anything under a UI directory renders DOM, so it gets jsdom.
    environment: 'node',
    environmentMatchGlobs: [
      ['src/**/*.test.tsx', 'jsdom'],
      ['src/{design,ui,client,components,screens,pages}/**', 'jsdom'],
    ],
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
});
