// Telemetry MP check: launches the extension, seeds telemetryEndpoint (GA4
// Measurement Protocol) + consent, clicks the consent button, intercepts the
// /mp/collect request to prove the payload, and leaves the browser open.
// Usage: node scripts/mp-check.mjs
import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');

const MP_URL = 'https://www.google-analytics.com/mp/collect?measurement_id=G-7Q5S6HEQ46&api_secret=-aOelbE1TiKV3kVJRdlVsw';

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-mp-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

// Seed the MP endpoint (provider becomes 'generic' -> mp/collect branch).
await worker.evaluate(async (url) => {
  await chrome.storage.local.set({ telemetryEndpoint: url });
}, MP_URL);

const hits = [];
await context.route('**/*', (route) => {
  const u = route.request().url();
  if (u.includes('google-analytics.com') || u.includes('analytics.google.com')) {
    hits.push(u + ' | body: ' + (route.request().postData() || ''));
  }
  route.continue();
});

const page = await context.newPage();
page.on('console', m => { if (m.type() === 'error') console.log('PAGE ERR:', m.text()); });
page.on('pageerror', e => console.log('PAGE EXC:', e.message));
await page.goto(`chrome-extension://${extensionId}/src/onboarding/onboarding.html`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(2000);

// Click "share stats" → consent granted → queue flushes via MP.
console.log('consent-section hidden:', await page.locator('#consent-section').getAttribute('hidden').then(v => v !== null).catch(() => 'n/a'));
const yes = page.locator('#consent-yes');
console.log('consent visible:', await yes.isVisible().catch(() => false));
if (await yes.isVisible().catch(() => false)) {
  await yes.click();
  await page.waitForTimeout(1500);
}
const st = await worker.evaluate(() => chrome.storage.local.get(['telemetryConsent', 'telemetryEndpoint', 'telemetryQueue']));
console.log('storage:', JSON.stringify(st).slice(0, 400));

console.log('GA4 HITS:', hits.length);
hits.forEach(h => console.log('  ', h.slice(0, 300)));
console.log('browser left open — check GA4 Realtime');
await new Promise(() => {});
