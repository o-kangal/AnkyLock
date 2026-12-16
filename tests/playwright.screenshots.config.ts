import { defineConfig } from '@playwright/test';
import { CLIENT_ID } from './browser/fakeGoogle.js';
import { APP_ORIGIN, APP_PORT } from './browser/origins.js';

// Makes the screenshots in docs/screenshots from the production web app with made-up notes:
// `pnpm screenshots` at the repository root. Chromium only; not part of the test runs.
export default defineConfig({
  testDir: 'screenshots',
  testMatch: '**/*.shot.ts',
  timeout: 180_000,
  reporter: 'list',
  use: { baseURL: APP_ORIGIN, browserName: 'chromium', serviceWorkers: 'block' },
  webServer: {
    command: `pnpm --filter @ankylock/web exec vite build && pnpm --filter @ankylock/web exec vite preview --port ${String(APP_PORT)} --strictPort`,
    url: APP_ORIGIN,
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
    env: { VITE_GOOGLE_CLIENT_ID: CLIENT_ID, VITE_RELAY_URL: '' },
  },
});
