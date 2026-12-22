import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const SITE = 'https://redecanaisby.casa/como-defender-um-assassino-lista-de-episodios_000008767.html?audio=dub';

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'dte-rede2-')), {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
// bloqueia o redirect malicioso
await ctx.route(/cineveo\.cfd/, (route) => { console.log('[BLOCKED NAV]', route.request().url()); return route.abort(); });
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const page = await ctx.newPage();
page.on('console', (m) => { const t = m.text(); if (/devtool|permission|block/i.test(t)) console.log('[console]', t.slice(0, 120)); });
await page.goto(SITE, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(4000);
const st = await page.evaluate(() => ({
  url: location.href.slice(0, 100),
  dteInstalled: !!window.__dte_installed, dteActive: !!window.__devtools_enabler_active,
  observer: !!window.__dte_observer_installed,
  ddt: typeof DisableDevtool !== 'undefined',
  ddtRunning: typeof DisableDevtool !== 'undefined' ? DisableDevtool.isRunning : null,
}));
console.log('STATE:', JSON.stringify(st));
await page.screenshot({ path: 'test-results/rede2-load.png' });

// habilita proteção e recarrega
await worker.evaluate(async () => {
  const d = await chrome.storage.local.get('enabledSites');
  const s = d.enabledSites || {}; s['redecanaisby.casa'] = true;
  await chrome.storage.local.set({ enabledSites: s });
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
const st2 = await page.evaluate(() => ({
  url: location.href.slice(0, 100),
  dteInstalled: !!window.__dte_installed, dteActive: !!window.__devtools_enabler_active,
  ddt: typeof DisableDevtool !== 'undefined', ddtRunning: typeof DisableDevtool !== 'undefined' ? DisableDevtool.isRunning : null,
}));
console.log('STATE after enable:', JSON.stringify(st2));

const probe = async (label, fn) => {
  const r = await page.evaluate(fn);
  await page.waitForTimeout(700);
  console.log(`${label}:`, JSON.stringify(r), '| url:', page.url().slice(0, 90));
};
await probe('contextmenu', () => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('keydown F12', () => { const e = new KeyboardEvent('keydown', { key: 'F12', code: 'F12', keyCode: 123, bubbles: true, cancelable: true }); window.dispatchEvent(e); document.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('keydown Ctrl+Shift+I', () => { const e = new KeyboardEvent('keydown', { key: 'I', code: 'KeyI', keyCode: 73, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); window.dispatchEvent(e); document.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('selectstart', () => { const e = new Event('selectstart', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return { dp: e.defaultPrevented }; });

const tabId = await worker.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => x.url && x.url.includes('redecanaisby')); return t ? t.id : null; });
const logs = await worker.evaluate(async (tabId) => { const d = await chrome.storage.local.get('siteLog_redecanaisby.casa'); return d['siteLog_redecanaisby.casa'] || []; }, tabId);
console.log('tabLogs:', JSON.stringify(logs.map((l) => `${l.event}:${l.detail}`)));
await page.screenshot({ path: 'test-results/rede2-after.png' });
await ctx.close();
