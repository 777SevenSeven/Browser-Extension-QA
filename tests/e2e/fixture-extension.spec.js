// Example e2e: loads the fixture extension in a persistent Chromium context
// and exercises the toggle lifecycle (activate → persist → deactivate).
import { test, expect, chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EXTENSION_PATH = process.env.EXTENSION_PATH ?? 'fixtures/extension-pages';

async function launchWithExtension() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'ext-qa-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false, // extension loading requires headed mode (or xvfb on CI)
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
    ],
  });
  // Resolve the extension id from its service worker URL.
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  return { context, extensionId };
}

test.describe('fixture extension lifecycle', () => {
  test('toggle activates, persists, deactivates', async () => {
    const { context, extensionId } = await launchWithExtension();
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    const toggle = page.getByRole('button', { name: /enable feature/i });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status')).toHaveText('Feature is ON');

    // Persistence: reload the popup — state must survive.
    await page.reload();
    await expect(page.getByRole('button', { name: /disable feature/i }))
      .toHaveAttribute('aria-pressed', 'true');

    // Deactivation.
    await page.getByRole('button', { name: /disable feature/i }).click();
    await expect(page.getByRole('status')).toHaveText('Feature is OFF');

    await context.close();
  });
});
