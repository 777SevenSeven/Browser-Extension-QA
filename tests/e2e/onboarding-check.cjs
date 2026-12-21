// Quick verification: onboarding page renders both modes, no console errors.
const { chromium } = require('playwright');
const { mkdtempSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join, resolve } = require('path');

const EXT = resolve(__dirname, '../../../DevToolsEnabler-audit');

(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dte-onb-'));
  const errors = [];
  const context = await chromium.launchPersistentContext(dir, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  try {
    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const id = new URL(worker.url()).host;
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));

    // Mode 1: fresh install -> onboarding
    await page.goto(`chrome-extension://${id}/src/onboarding/onboarding.html`);
    await page.waitForTimeout(800);
    const obVisible = await page.locator('#onboarding-section').isVisible();
    const wnVisible = await page.locator('#whatsnew-section').isVisible();
    const title = await page.locator('#page-title').textContent();
    console.log('FIRST-RUN:', { obVisible, wnVisible, title });

    // Mode 2: simulate post-update -> whatsnew
    await page.evaluate(async () => {
      await chrome.storage.local.set({ onboardingCompleted: true, lastSeenVersion: '8.6.0', blockStats: { 'example.com': { total: 42, events: {} } } });
    });
    await page.reload();
    await page.waitForTimeout(800);
    const ob2 = await page.locator('#onboarding-section').isVisible();
    const wn2 = await page.locator('#whatsnew-section').isVisible();
    const notes = await page.locator('#release-notes').innerText();
    const stats = await page.locator('#your-stats').innerText();
    const title2 = await page.locator('#page-title').textContent();
    console.log('WHATSNEW:', { ob2, wn2, title2, notes: notes.slice(0, 120), stats });

    // Star-rating widget should appear in what's-new mode and record the
    // private rating (prevVersionRating) on click — hover previews, click locks.
    const rateVisible = await page.locator('#rate-card').isVisible();
    const starCount = await page.locator('#rate-card .rate-star').count();
    await page.locator('#rate-card .rate-star').nth(3).click();
    await page.waitForTimeout(200);
    const thanksVisible = await page.locator('#rate-thanks').isVisible();
    const litCount = await page.locator('#rate-card svg.lit').count();
    const saved = await page.evaluate(async () => (await chrome.storage.local.get('prevVersionRating')).prevVersionRating);
    const storeHref = await page.locator('#rate-store').getAttribute('href');
    const headerChips = await page.locator('#header-chips .flag-chip, #header-chips .os-chip').count();
    console.log('RATE WIDGET visible:', rateVisible, '| stars:', starCount,
      '| thanks:', thanksVisible, '| lit:', litCount, '| saved:', saved,
      '| storeHref:', storeHref, '| headerChips:', headerChips);

    // Re-choice: click a lower star — rating must update and re-commit dimmed
    await page.locator('#rate-card .rate-star').nth(1).click();
    await page.waitForTimeout(200);
    const saved2 = await page.evaluate(async () => (await chrome.storage.local.get('prevVersionRating')).prevVersionRating);
    const lit2 = await page.locator('#rate-card svg.lit').count();
    console.log('RE-CHOICE saved:', saved2, '| lit:', lit2);
    console.log('CONSOLE ERRORS:', errors.length ? errors : 'none');
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
})();
