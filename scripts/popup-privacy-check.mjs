// Popup privacy-toggle check: discreet stats row, × dismiss persistence,
// consent toggle writes storage, re-show when consent granted.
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

const openPopup = async () => {
  const p = await context.newPage();
  await p.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  await p.waitForLoadState('domcontentloaded');
  await p.waitForTimeout(700);
  return p;
};
const store = (keys) => worker.evaluate((k) => chrome.storage.local.get(k), keys);

// 1) Fresh state: row visible (undecided), unchecked, × visible
let page = await openPopup();
console.log('row visible:', await page.locator('#privacy-row').isVisible());
console.log('toggle checked:', await page.locator('#telemetry-toggle').isChecked());
console.log('dismiss visible:', await page.locator('#telemetry-dismiss').isVisible());

// 2) × dismisses + persists
await page.locator('#telemetry-dismiss').click();
await page.waitForTimeout(300);
console.log('after × row hidden:', !(await page.locator('#privacy-row').isVisible()));
console.log('dismissed flag:', (await store(['telemetryRowDismissed'])).telemetryRowDismissed);
await page.close();

// 3) Reopen → still hidden
page = await openPopup();
console.log('reopen row visible:', await page.locator('#privacy-row').isVisible());
await page.close();

// 4) Grant consent via storage → row reappears WITHOUT × (active = no dismiss)
await worker.evaluate(() => chrome.storage.local.set({ telemetryConsent: true }));
page = await openPopup();
console.log('consent ON → row visible:', await page.locator('#privacy-row').isVisible());
console.log('consent ON → toggle checked:', await page.locator('#telemetry-toggle').isChecked());
console.log('consent ON → × hidden:', !(await page.locator('#telemetry-dismiss').isVisible()));

// 5) Toggle OFF in popup → consent false, × returns
await page.locator('#telemetry-toggle').uncheck();
await page.waitForTimeout(500);
console.log('after OFF consent:', (await store(['telemetryConsent'])).telemetryConsent);
console.log('after OFF × visible:', await page.locator('#telemetry-dismiss').isVisible());

console.log('browser left open');
await new Promise(() => {});
