// Popup privacy-toggle check: opens the real popup, verifies the telemetry
// consent switch reflects storage, flips it, and confirms storage + event.
// Usage: node scripts/popup-privacy-check.mjs
import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-priv-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

const page = await context.newPage();
await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(800);

const toggle = page.locator('#telemetry-toggle');
console.log('toggle visible:', await toggle.isVisible());
console.log('initial checked:', await toggle.isChecked());
console.log('privacy link href:', await page.locator('#privacy-link').getAttribute('href'));

await toggle.check();
await page.waitForTimeout(600);
const consent = await worker.evaluate(() => chrome.storage.local.get('telemetryConsent'));
console.log('after ON → telemetryConsent:', consent.telemetryConsent);
const q = await worker.evaluate(() => chrome.storage.local.get('telemetryQueue'));
console.log('queue tail:', JSON.stringify((q.telemetryQueue || []).slice(-2)));

await toggle.uncheck();
await page.waitForTimeout(600);
const consent2 = await worker.evaluate(() => chrome.storage.local.get('telemetryConsent'));
console.log('after OFF → telemetryConsent:', consent2.telemetryConsent);

// Privacy page renders (local file)
const pp = await context.newPage();
await pp.goto(`file:///${resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit', 'docs', 'privacy', 'index.html').replace(/\\/g, '/')}`);
await pp.waitForTimeout(400);
console.log('privacy title:', await pp.locator('#title').textContent());
console.log('sections:', await pp.locator('#content h2').count());

console.log('browser left open');
await new Promise(() => {});
