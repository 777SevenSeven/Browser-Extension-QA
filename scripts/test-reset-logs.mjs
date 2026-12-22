import { chromium } from '@playwright/test';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const FIXTURE_DIR = resolve(REPO_ROOT, 'fixtures', 'simulated-sites');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = join(FIXTURE_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!existsSync(file)) { res.writeHead(404); res.end('nf'); return; }
  const ext = file.slice(file.lastIndexOf('.'));
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'dte-reset-')), {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;
const page = await ctx.newPage();
await page.goto(`${base}/protected-page.html`);
await page.waitForTimeout(600);

const tabId = await worker.evaluate(async () => {
  const t = (await chrome.tabs.query({})).find((x) => x.url && x.url.includes('protected-page'));
  return t ? t.id : null;
});
await worker.evaluate(async (tabId) => {
  const d = await chrome.storage.local.get('enabledSites');
  const s = d.enabledSites || {}; s['127.0.0.1'] = true;
  const stats = (await chrome.storage.local.get('blockStats')).blockStats || {};
  stats['127.0.0.1'] = { total: 3, events: { keydown: 3 } };
  await chrome.storage.local.set({ enabledSites: s, blockStats: stats });
  await chrome.storage.local.set({ 'siteLog_127.0.0.1': [
    { event: 'keydown', detail: 'preventDefault (F12)', time: '09:43' },
    { event: 'contextmenu', detail: 'preventDefault', time: '09:44' },
  ]});
}, tabId);
await page.reload();
await page.waitForTimeout(800);
await page.bringToFront();

const popup = await ctx.newPage();
await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
await page.bringToFront();
await popup.reload();
await popup.waitForTimeout(600);

const before = await popup.evaluate(() => ({
  statsVisible: !document.getElementById('stats-row').hidden,
  logVisible: !document.querySelector('.log-container').hidden,
  items: document.querySelectorAll('.log-item').length,
}));
console.log('BEFORE reset:', JSON.stringify(before));

await popup.click('#stats-reset');
await popup.waitForTimeout(800);

const after = await popup.evaluate(() => ({
  statsVisible: !document.getElementById('stats-row').hidden,
  logVisible: !document.querySelector('.log-container').hidden,
  items: document.querySelectorAll('.log-item').length,
}));
console.log('AFTER reset:', JSON.stringify(after));

const stored = await worker.evaluate(async (tabId) => {
  const s = await chrome.storage.local.get('siteLog_127.0.0.1');
  const b = await chrome.storage.local.get('blockStats');
  return { logs: s['siteLog_127.0.0.1'] || null, stats: b.blockStats?.['127.0.0.1'] || null };
}, tabId);
console.log('STORAGE after:', JSON.stringify(stored));
await ctx.close();
server.close();
