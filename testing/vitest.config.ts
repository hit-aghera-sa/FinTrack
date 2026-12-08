// vitest.config.ts: unit tests only (co-located src/**/*.test.*); the Playwright suite under e2e/ never runs here.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', '**/*.spec.ts', 'node_modules/**', 'dist/**'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
