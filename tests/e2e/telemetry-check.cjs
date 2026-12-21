// Verificação end-to-end da telemetria (modelo de contadores anônimos):
// 1) what's-new -> clica numa estrela (prev_version_rating)
// 2) força flush via mudança de endpoint
// 3) intercepta os POSTs para google-analytics.com/mp/collect
// 4) valida: client_id aleatório por batch, só eventos contadores, sem IDs
const { chromium } = require('@playwright/test');
const { mkdtempSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join, resolve } = require('path');

const EXT = resolve(__dirname, '../../../DevToolsEnabler-audit');
const MP_URL = 'https://www.google-analytics.com/mp/collect?measurement_id=G-7Q5S6HEQ46&api_secret=-aOelbE1TiKV3kVJRdlVsw';

(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dte-tel-'));
  const hits = [];
  const context = await chromium.launchPersistentContext(dir, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  try {
    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const id = new URL(worker.url()).host;

    // intercept GA4 collect hits — fetch() is issued by the service worker,
    // so route at context level (covers SW requests in modern Playwright)
    await context.route('**/*', (route) => {
      const u = route.request().url();
      if (u.includes('google-analytics.com/mp/collect') || u.includes('google-analytics.com/g/collect') || u.includes('analytics.google.com')) {
        hits.push(u + ' | body: ' + (route.request().postData() || ''));
      }
      route.continue();
    });
    const page = await context.newPage();

    // Mode: what's-new so the rating widget exists
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ onboardingCompleted: true, lastSeenVersion: '8.7.0' });
    });
    await page.goto(`chrome-extension://${id}/src/onboarding/onboarding.html`);
    await page.waitForTimeout(1000);

    // Privacy regression: consent UI must not exist anymore
    const consentCount = await page.locator('#consent-section').count();
    console.log('consent-section count (expect 0):', consentCount);

    // Rating → prev_version_rating queued (only TRACK_EVENT still allowed)
    await page.locator('#rate-card .rate-star').nth(3).click().catch(e => console.log('star click fail:', e.message));
    await page.waitForTimeout(500);

    // Force flush via endpoint change (undefined → MP_URL triggers onChanged)
    await worker.evaluate(async (url) => {
      await chrome.storage.local.set({ telemetryEndpoint: url });
    }, MP_URL);
    await page.waitForTimeout(3000);

    // queue + retired-keys dump
    const dump = await worker.evaluate(async () => {
      const d = await chrome.storage.local.get(['telemetryConsent', 'telemetryId', 'telemetryRowDismissed', 'telemetryQueue']);
      return {
        retired: { consent: d.telemetryConsent, id: d.telemetryId, dismissed: d.telemetryRowDismissed },
        queue: (d.telemetryQueue || []).map(e => ({ e: e.e, p: e.p })),
      };
    });
    console.log('RETIRED KEYS:', JSON.stringify(dump.retired));
    console.log('QUEUE:', JSON.stringify(dump.queue, null, 1));

    console.log('GA4 HITS:', hits.length);
    hits.slice(0, 6).forEach(h => console.log('  ', decodeURIComponent(h).slice(0, 400)));

    // Assertions
    const mpHits = hits.filter(h => h.includes('/mp/collect'));
    if (mpHits.length === 0) { console.log('FAIL: no mp/collect hit'); process.exitCode = 1; }
    for (const h of mpHits) {
      const body = JSON.parse(h.split('body: ')[1] || '{}');
      if (!/^\d+\.\d+$/.test(body.client_id || '')) { console.log('FAIL: client_id not per-batch random:', body.client_id); process.exitCode = 1; }
      for (const ev of body.events || []) {
        const allowed = ['extension_installed', 'extension_updated', 'value_delivered', 'prev_version_rating'];
        if (!allowed.includes(ev.name)) { console.log('FAIL: banned event sent:', ev.name); process.exitCode = 1; }
      }
    }
    if (consentCount !== 0) { console.log('FAIL: consent UI still present'); process.exitCode = 1; }
    console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS');
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
})();
