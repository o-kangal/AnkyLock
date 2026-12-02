import { defineConfig } from 'vitest/config';

// Resolve workspace packages to their TypeScript sources, not to possibly stale dist builds.
export default defineConfig({
  resolve: { conditions: ['@ankylock/source'] },
  ssr: { resolve: { conditions: ['@ankylock/source'] } },
  test: {
    // Yjs's lib0 looks for a global localStorage, and Node 25+ warns on that lookup unless it is
    // given a storage file. Without Web Storage, lib0 keeps its in-memory polyfill, as on Node 24.
    execArgv: ['--no-experimental-webstorage'],
  },
});
