// Telemetry check (anonymous counters model): launches the extension, opens the
// what's-new page, clicks a rating star, forces a flush via endpoint change,
// intercepts the /mp/collect request to prove the payload is counter-only.
// Usage: node scripts/mp-check.mjs
import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-mp-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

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

// What's-new mode so the rating widget exists
await worker.evaluate(async () => {
  await chrome.storage.local.set({ onboardingCompleted: true, lastSeenVersion: '8.7.0' });
});
await page.goto(`chrome-extension://${extensionId}/src/onboarding/onboarding.html`);
await page.waitForLoadState('domcontentloaded');
await page.waitForTimeout(1500);

// Privacy regression: no consent UI may exist anymore
console.log('consent-section exists:', await page.locator('#consent-section').count());

// Rate the previous version → prev_version_rating queued
const star = page.locator('#rate-card .rate-star').nth(3);
if (await star.isVisible().catch(() => false)) {
  await star.click();
  await page.waitForTimeout(500);
}

// Force a flush: endpoint change triggers init+flush (built-in MP is default)
await worker.evaluate(async () => {
  await chrome.storage.local.set({ telemetryEndpoint: 'https://www.google-analytics.com/mp/collect?measurement_id=G-7Q5S6HEQ46&api_secret=-aOelbE1TiKV3kVJRdlVsw' });
});
await page.waitForTimeout(2500);

const st = await worker.evaluate(() => chrome.storage.local.get(['telemetryConsent', 'telemetryId', 'telemetryQueue', 'telemetryRowDismissed']));
console.log('retired keys present:', JSON.stringify({ consent: st.telemetryConsent, id: st.telemetryId, dismissed: st.telemetryRowDismissed }));
console.log('queue after flush:', (st.telemetryQueue || []).length);

console.log('GA4 HITS:', hits.length);
hits.forEach(h => console.log('  ', decodeURIComponent(h).slice(0, 400)));
console.log('browser left open — check GA4 Realtime');
await new Promise(() => {});
