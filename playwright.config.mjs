import { defineConfig } from '@playwright/test';

// E2E config for extension testing. Extension-under-test path comes from the
// project config (projects/<name>/project.config.json → extensionPath).
const extensionPath = process.env.EXTENSION_PATH ?? 'fixtures/extension-pages';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: 'reports/playwright-results.json' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'edge', use: { channel: 'msedge' } },
  ],
});
