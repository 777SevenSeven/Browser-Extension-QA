// Repro: extreme mode ON + logs → where do log items render vs extreme-box?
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

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-extreme-'));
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

// Liga EXTREME mode pro host via storage (mesmo caminho do popup)
await worker.evaluate(async () => {
  const d = await chrome.storage.local.get('extremeSites');
  const s = d.extremeSites || {};
  s['127.0.0.1'] = true;
  await chrome.storage.local.set({ extremeSites: s });
});

// Seed 4 logs
await worker.evaluate(async (tabId) => {
  const evts = ['keydown', 'contextmenu', 'keydown', 'copy'];
  const details = ['preventDefault (F12)', 'stopPropagation', 'preventDefault (Ctrl+Shift+I)', 'stopPropagation'];
  const times = ['14:02', '14:03', '14:05', '14:07'];
  await chrome.storage.local.set({
    'siteLog_127.0.0.1': evts.map((event, i) => ({ event, detail: details[i], time: times[i] })),
  });
}, tabId);

const popup = await context.newPage();
await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
await page.bringToFront();
await popup.reload();
await popup.waitForLoadState('domcontentloaded');
await popup.waitForSelector('#activity-log .log-item', { timeout: 8000 }).catch(() => {});
await popup.waitForTimeout(400);

const dump = await popup.evaluate(() => {
  const r = (el) => el ? el.getBoundingClientRect().toJSON() : null;
  const vis = (el) => el ? getComputedStyle(el).display !== 'none' && !el.hidden : false;
  return {
    extremeBox: { rect: r(document.getElementById('extreme-section')), visible: vis(document.getElementById('extreme-section')), hidden: document.getElementById('extreme-section').hidden },
    statsRow: { rect: r(document.getElementById('stats-row')), hidden: document.getElementById('stats-row').hidden },
    logContainer: { rect: r(document.querySelector('.log-container')), hidden: document.querySelector('.log-container').hidden },
    activityLog: { rect: r(document.getElementById('activity-log')) },
    logItems: [...document.querySelectorAll('.log-item')].map((el) => ({ rect: r(el), text: el.textContent.slice(0, 50) })),
    detectedRow: { rect: r(document.getElementById('detected-row')), hidden: document.getElementById('detected-row').hidden },
    sitesBox: { rect: r(document.getElementById('sites-box')), hidden: document.getElementById('sites-box').hidden },
    autoBox: { rect: r(document.querySelector('.auto-box')) },
  };
});
console.log(JSON.stringify(dump, null, 1));
await popup.screenshot({ path: join(OUT_DIR, 'extreme-logs-overlap.png') });
await context.close();
server.close();
