// Repro real: 2 bloqueios REAIS → popup mostra contador mas logs vazios?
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
const OUT_DIR = resolve(REPO_ROOT, 'test-results', 'popup-shots');
mkdirSync(OUT_DIR, { recursive: true });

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

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-real2-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

const page = await context.newPage();
await page.goto(`${base}/protected-page.html`);
await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });
await page.evaluate(async () => {
  for (const t of ['contextmenu', 'selectstart', 'copy']) {
    document.body.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 60));
  }
});
await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });
await worker.evaluate(async () => {
  const d = await chrome.storage.local.get('enabledSites');
  const s = d.enabledSites || {};
  s['127.0.0.1'] = true;
  await chrome.storage.local.set({ enabledSites: s });
});
const tabId = await worker.evaluate(async (part) => {
  const tabs = await chrome.tabs.query({});
  const t = tabs.find((x) => x.url && x.url.includes(part));
  return t ? t.id : null;
}, 'protected-page');

// 2 bloqueios REAIS via dispatch (passam pelo inject.js → LOG_ACTIVITY)
await page.evaluate(async () => {
  const ev = () => document.body.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  ev(); await new Promise(r => setTimeout(r, 300)); ev();
});
await page.waitForTimeout(800);

// estado no storage ANTES do popup
const pre = await worker.evaluate(async (tabId) => {
  const sess = await chrome.storage.session.get(null);
  const local = await chrome.storage.local.get(null);
  return { siteLog: local['siteLog_127.0.0.1'] || null, stats: local.blockStats || null, tabId };
}, tabId);
console.log('[pre-popup storage]', JSON.stringify(pre));

const popup = await context.newPage();
await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
await page.bringToFront();
await popup.reload();
await popup.waitForLoadState('domcontentloaded');
await popup.waitForTimeout(600);

const dump = await popup.evaluate(() => {
  const items = [...document.querySelectorAll('#activity-log .log-item')];
  return {
    statsText: document.getElementById('stats-text').textContent,
    statsRowHidden: document.getElementById('stats-row').hidden,
    logContainerHidden: document.querySelector('.log-container').hidden,
    itemCount: items.length,
    itemTexts: items.map(i => i.textContent.slice(0, 60)),
    logContainerRect: document.querySelector('.log-container').getBoundingClientRect().toJSON(),
    activityLogChildren: document.getElementById('activity-log').children.length,
  };
});
console.log('[popup dump]', JSON.stringify(dump, null, 1));
await popup.screenshot({ path: join(OUT_DIR, 'real-2logs.png') });
await context.close();
server.close();
