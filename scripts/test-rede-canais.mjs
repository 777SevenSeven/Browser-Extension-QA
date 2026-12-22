// Teste real: extensão vs redecanaisby.casa (disable-devtool + traps inline)
import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const SITE = 'https://redecanaisby.casa/como-defender-um-assassino-lista-de-episodios_000008767.html?audio=dub';

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'dte-rede-')), {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const extId = new URL(worker.url()).host;

const page = await ctx.newPage();
page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('[NAV]', f.url().slice(0, 110)); });
await page.goto(SITE, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(3000);

const st = await page.evaluate(() => ({
  dteInstalled: !!window.__dte_installed,
  dteActive: !!window.__devtools_enabler_active,
  dteExtreme: !!window.__devtools_enabler_extreme,
  observer: !!window.__dte_observer_installed,
  ddt: typeof DisableDevtool !== 'undefined',
  url: location.href.slice(0, 100),
}));
console.log('STATE after load:', JSON.stringify(st));

// habilita proteção pro domínio e recarrega
await worker.evaluate(async () => {
  const d = await chrome.storage.local.get('enabledSites');
  const s = d.enabledSites || {};
  s['redecanaisby.casa'] = true;
  await chrome.storage.local.set({ enabledSites: s });
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
const st2 = await page.evaluate(() => ({
  dteInstalled: !!window.__dte_installed, dteActive: !!window.__devtools_enabler_active,
  observer: !!window.__dte_observer_installed, ddt: typeof DisableDevtool !== 'undefined',
  url: location.href.slice(0, 100),
}));
console.log('STATE after enable+reload:', JSON.stringify(st2));

// dispara eventos protegidos e mede se o site consegue agir
const probe = async (label, fn) => {
  const r = await page.evaluate(fn);
  await page.waitForTimeout(600);
  const url = page.url();
  console.log(`${label}:`, JSON.stringify(r), '| url now:', url.slice(0, 90));
};

await probe('contextmenu', () => {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return { defaultPrevented: e.defaultPrevented };
});
await probe('keydown F12', () => {
  const e = new KeyboardEvent('keydown', { key: 'F12', code: 'F12', keyCode: 123, which: 123, bubbles: true, cancelable: true });
  window.dispatchEvent(e);
  document.dispatchEvent(e);
  return { defaultPrevented: e.defaultPrevented };
});
await probe('keydown Ctrl+Shift+I', () => {
  const e = new KeyboardEvent('keydown', { key: 'I', code: 'KeyI', keyCode: 73, which: 73, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
  window.dispatchEvent(e);
  document.dispatchEvent(e);
  return { defaultPrevented: e.defaultPrevented };
});
await probe('copy', () => {
  const e = new Event('copy', { bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return { defaultPrevented: e.defaultPrevented };
});

// logs gravados?
const tabId = await worker.evaluate(async (u) => {
  const t = (await chrome.tabs.query({})).find((x) => x.url && x.url.includes(u));
  return t ? t.id : null;
}, 'redecanaisby');
const logs = await worker.evaluate(async (tabId) => {
  const d = await chrome.storage.local.get('siteLog_redecanaisby.casa');
  return d['siteLog_redecanaisby.casa'] || [];
}, tabId);
console.log('tabLogs:', JSON.stringify(logs.map((l) => `${l.event}:${l.detail}`)));

await page.screenshot({ path: 'test-results/rede-normal.png', fullPage: false });
await ctx.close();
