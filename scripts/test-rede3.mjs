import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const SITE = 'https://redecanaisby.casa/como-defender-um-assassino-lista-de-episodios_000008767.html?audio=dub';

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'dte-rede3-')), {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const page = await ctx.newPage();
await page.goto(SITE, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(2500);
// se redirecionou, volta
if (!page.url().includes('redecanaisby')) { console.log('[redirect on load -> going back]'); await page.goBack().catch(()=>{}); await page.waitForTimeout(2000); }
console.log('url:', page.url().slice(0, 100));

// habilita proteção + EXTREME pro domínio
await worker.evaluate(async () => {
  const d = await chrome.storage.local.get('enabledSites');
  const s = d.enabledSites || {}; s['redecanaisby.casa'] = true;
  const ex = (await chrome.storage.local.get('extremeSites')).extremeSites || {};
  ex['redecanaisby.casa'] = true;
  await chrome.storage.local.set({ enabledSites: s, extremeSites: ex });
});
await page.reload({ waitUntil: 'domcontentloaded' }).catch(async () => {
  if (!page.url().includes('redecanaisby')) await page.goBack().catch(()=>{});
});
await page.waitForTimeout(3000);
if (!page.url().includes('redecanaisby')) { console.log('[redirect again -> back]'); await page.goBack().catch(()=>{}); await page.waitForTimeout(2000); }
const st = await page.evaluate(() => ({
  url: location.href.slice(0, 90),
  dteInstalled: !!window.__dte_installed, dteActive: !!window.__devtools_enabler_active,
  dteExtreme: !!window.__devtools_enabler_extreme,
  ddt: typeof DisableDevtool !== 'undefined', ddtRunning: typeof DisableDevtool !== 'undefined' ? DisableDevtool.isRunning : null,
}));
console.log('STATE extreme:', JSON.stringify(st));

const probe = async (label, build) => {
  const r = await page.evaluate(build);
  await page.waitForTimeout(800);
  console.log(`${label}:`, JSON.stringify(r), '| url:', page.url().slice(0, 90));
};
await probe('contextmenu', () => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('keydown F12', () => { const e = new KeyboardEvent('keydown', { key: 'F12', code: 'F12', keyCode: 123, which: 123, bubbles: true, cancelable: true }); window.dispatchEvent(e); document.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('keydown Ctrl+Shift+I', () => { const e = new KeyboardEvent('keydown', { key: 'I', code: 'KeyI', keyCode: 73, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); window.dispatchEvent(e); document.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('keydown Ctrl+U', () => { const e = new KeyboardEvent('keydown', { key: 'u', code: 'KeyU', keyCode: 85, ctrlKey: true, bubbles: true, cancelable: true }); window.dispatchEvent(e); document.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('copy', () => { const e = new Event('copy', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return { dp: e.defaultPrevented }; });
await probe('selectstart', () => { const e = new Event('selectstart', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return { dp: e.defaultPrevented }; });

const tabId = await worker.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => x.url && x.url.includes('redecanaisby')); return t ? t.id : null; });
const logs = await worker.evaluate(async (tabId) => { const d = await chrome.storage.local.get('siteLog_redecanaisby.casa'); return d['siteLog_redecanaisby.casa'] || []; }, tabId);
console.log('tabLogs:', JSON.stringify(logs.map((l) => `${l.event}:${l.detail}`)));
await page.screenshot({ path: 'test-results/rede3-extreme.png' });
await ctx.close();
