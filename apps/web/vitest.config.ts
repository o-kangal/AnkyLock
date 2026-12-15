import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vitest/config';

// Resolve workspace packages to their TypeScript sources, not to possibly stale dist builds.
export default defineConfig({
  plugins: [solid()],
  resolve: { conditions: ['@ankylock/source', 'browser'] },
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'] },
});
