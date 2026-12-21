// Verificação end-to-end da telemetria GA4:
// 1) first-run -> clica "Compartilhar estatísticas" (consent)
// 2) clica numa estrela (prev_version_rating) e num store-chip
// 3) intercepta os POSTs para google-analytics.com (mp/collect — Measurement Protocol)
// 4) dump da telemetryQueue em storage.local
const { chromium } = require('@playwright/test');
const { mkdtempSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join, resolve } = require('path');

const EXT = resolve(__dirname, '../../../DevToolsEnabler-audit');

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

    // 2) interactions first — events queue locally pre-consent
    await page.locator('#rate-card .rate-star').nth(3).click().catch(e => console.log('star click fail:', e.message));
    await page.waitForTimeout(300);
    await page.locator('.store-chip[data-store="chrome"]').first().click().catch(() => {});
    await page.waitForTimeout(500);

    // 3) consent grant — storage.onChanged triggers init+flush of the queue
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ telemetryConsent: true });
    });
    await page.waitForTimeout(3000);

    // 3) queue dump
    const dump = await worker.evaluate(async () => {
      const d = await chrome.storage.local.get(['telemetryConsent', 'telemetryQueue']);
      return { consent: d.telemetryConsent, queue: (d.telemetryQueue || []).map(e => ({ e: e.e, p: e.p })) };
    });
    console.log('CONSENT:', dump.consent);
    console.log('QUEUE:', JSON.stringify(dump.queue, null, 1));

    // 4) GA4 hits (flush happens at >= TELEMETRY_FLUSH_AT or on consent grant?)
    console.log('GA4 HITS:', hits.length);
    hits.slice(0, 6).forEach(h => console.log('  ', decodeURIComponent(h).slice(0, 220)));
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
})();
