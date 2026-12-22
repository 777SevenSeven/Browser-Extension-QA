import { chromium } from '@playwright/test';
import { mkdtempSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const FIXTURE_DIR = resolve(REPO_ROOT, 'fixtures', 'simulated-sites');
mkdirSync(resolve(REPO_ROOT, 'test-results/popup-shots'), { recursive: true });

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

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'dte-dbg2-')), {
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
  const ex = (await chrome.storage.local.get('extremeSites')).extremeSites || {};
  ex['127.0.0.1'] = true;
  const stats = (await chrome.storage.local.get('blockStats')).blockStats || {};
  stats['127.0.0.1'] = { total: 2, events: { keydown: 2 } };
  const det = (await chrome.storage.local.get('detectedSites')).detectedSites || {};
  det['foo.com'] = { count: 3, lastSeen: Date.now() };
  await chrome.storage.local.set({ enabledSites: s, extremeSites: ex, blockStats: stats, detectedSites: det });
  await chrome.storage.local.set({ 'siteLog_127.0.0.1': [
    { event: 'keydown', detail: 'stopPropagation (F12)', time: '09:43' },
    { event: 'contextmenu', detail: 'preventDefault', time: '09:44' },
    { event: 'copy', detail: 'stopPropagation', time: '09:45' },
    { event: 'selectstart', detail: 'preventDefault', time: '09:46' },
    { event: 'keydown', detail: 'preventDefault (Ctrl+U)', time: '09:47' },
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

const dump = await popup.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.height === 0 || r.width === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const txt = el.children.length === 0 ? el.textContent.trim().slice(0, 45) : '';
    out.push({ tag: el.tagName.toLowerCase(), id: el.id || '', cls: (el.className || '').toString().slice(0, 45), y: Math.round(r.top), h: Math.round(r.height), bg: cs.backgroundColor, txt });
  }
  return out;
});
for (const d of dump) console.log(JSON.stringify(d));
await popup.screenshot({ path: 'test-results/popup-shots/debug-dom2.png' });
await ctx.close();
server.close();
