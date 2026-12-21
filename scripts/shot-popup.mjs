// Screenshot helper: renders the real popup UI in two states for visual review.
// Usage: node scripts/shot-popup.mjs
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
const OUT_DIR = resolve(REPO_ROOT, 'test-results', 'popup-shots');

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

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-shot-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
let worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

const openPopup = async (targetPage) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  // O popup real não é uma aba — mas aqui ele é. Para chrome.tabs.query
  // retornar a aba do site (e não o próprio popup), ativamos a aba alvo
  // e recarregamos o popup para o DOMContentLoaded rodar de novo.
  if (targetPage) {
    await targetPage.bringToFront();
    await popup.reload();
  }
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForTimeout(400);
  return popup;
};

// State 1 — clean: protection OFF, no logs, no domain name
{
  const page = await context.newPage();
  await page.goto(`${base}/index.html`);
  const popup = await openPopup(page);
  await popup.screenshot({ path: join(OUT_DIR, 'popup-off.png') });
  await popup.close();
  await page.close();
}

// State 2 — active: domain enabled + fake session logs → red log section visible
{
  const page = await context.newPage();
  await page.goto(`${base}/protected-page.html`);
  await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });
  // trigger real auto-activation so state is genuine
  await page.evaluate(async () => {
    for (const t of ['contextmenu', 'selectstart', 'copy']) {
      const e = new MouseEvent(t, { bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });
  // seed a couple of realistic tab logs for the visual
  const tabId = await worker.evaluate(async (part) => {
    const tabs = await chrome.tabs.query({});
    const t = tabs.find((x) => x.url && x.url.includes(part));
    return t ? t.id : null;
  }, 'protected-page');
  await worker.evaluate(async ({ tabId }) => {
    await chrome.storage.session.set({
      tabLogs: {
        [tabId]: [
          { event: 'contextmenu', detail: 'preventDefault', time: '14:02' },
          { event: 'keydown', detail: 'preventDefault (Ctrl+Shift+I)', time: '14:03' },
          { event: 'copy', detail: 'stopPropagation', time: '14:05' },
          { event: 'selectstart', detail: 'preventDefault', time: '14:07' },
          { event: 'paste', detail: 'stopImmediatePropagation', time: '14:09' },
          { event: 'contextmenu', detail: 'preventDefault', time: '14:11' },
        ],
      },
    });
  }, { tabId });
  const popup = await openPopup(page);
  await popup.screenshot({ path: join(OUT_DIR, 'popup-active-logs.png') });
  await popup.close();
  await page.close();
}

await context.close();
server.close();
console.log(`screenshots in ${OUT_DIR}`);
