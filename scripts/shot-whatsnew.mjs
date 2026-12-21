// Screenshot helper: renders the what's-new (product update) page for visual review.
// Leaves the browser open so the user can inspect it live.
// Usage: node scripts/shot-whatsnew.mjs
import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const OUT_DIR = resolve(REPO_ROOT, 'test-results', 'onboarding-shots');

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-wn-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

// Simulate an existing user seeing the update: completed onboarding + older version
await worker.evaluate(async () => {
  await chrome.storage.local.set({ onboardingCompleted: true, lastSeenVersion: '8.7.0' });
});

const page = await context.newPage();
await page.goto(`chrome-extension://${extensionId}/src/onboarding/onboarding.html`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(900);
await page.screenshot({ path: join(OUT_DIR, 'whatsnew-product-update.png'), fullPage: true });
console.log('screenshot saved; browser left open — close window to exit');

await new Promise(() => {});
