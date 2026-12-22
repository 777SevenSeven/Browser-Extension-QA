// Popup activity-log visibility spec check.
// Verifies: hidden when empty/off → visible with logs → max ~2 items shown,
// rest reachable via internal scroll. Prints measurements + screenshots.
// Usage: node scripts/check-popup-logs.mjs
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

const userDataDir = mkdtempSync(join(tmpdir(), 'dte-logs-'));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(worker.url()).host;

const openPopup = async (targetPage) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  if (targetPage) { await targetPage.bringToFront(); await popup.reload(); }
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForTimeout(400);
  return popup;
};

const measure = async (popup, label) => {
  const m = await popup.evaluate(() => {
    const c = document.querySelector('.log-container');
    const log = document.getElementById('activity-log');
    if (!c || !log) return { container: !!c, logEl: !!log };
    const items = [...log.querySelectorAll('.log-item')];
    const cs = getComputedStyle(log);
    const fullyVisible = items.filter((el) => {
      const r = el.getBoundingClientRect();
      const lr = log.getBoundingClientRect();
      return r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1;
    }).length;
    return {
      containerHidden: c.hidden,
      containerDisplay: getComputedStyle(c).display,
      itemCount: items.length,
      fullyVisible,
      clientHeight: log.clientHeight,
      scrollHeight: log.scrollHeight,
      scrollable: log.scrollHeight > log.clientHeight + 1,
      maxHeight: cs.maxHeight,
      overflowY: cs.overflowY,
    };
  });
  console.log(`[${label}]`, JSON.stringify(m));
  return m;
};

// --- Cenário A: proteção ON, 0 logs → container DEVE ficar hidden ---
{
  const page = await context.newPage();
  await page.goto(`${base}/protected-page.html`);
  // ativa proteção real via auto-mode (eventos bloqueantes disparam auto-ativação)
  await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });
  await page.evaluate(async () => {
    for (const t of ['contextmenu', 'selectstart', 'copy']) {
      document.body.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });
  // garante enabledSites para o host
  await worker.evaluate(async () => {
    const d = await chrome.storage.local.get('enabledSites');
    const s = d.enabledSites || {};
    s['127.0.0.1'] = true;
    await chrome.storage.local.set({ enabledSites: s });
  });
  // limpa qualquer log residual da sessão
  const tabId = await worker.evaluate(async (part) => {
    const tabs = await chrome.tabs.query({});
    const t = tabs.find((x) => x.url && x.url.includes(part));
    return t ? t.id : null;
  }, 'protected-page');
  await worker.evaluate(async (tabId) => {
    await chrome.storage.session.remove(`tabLog_${tabId}`);
  }, tabId);

  let popup = await openPopup(page);
  const a = await measure(popup, 'A: enabled, 0 logs');
  await popup.screenshot({ path: join(OUT_DIR, 'logs-A-empty.png') });
  await popup.close();

  // --- Cenário B: seed 6 logs → container visível, máx ~2 + scroll ---
  // re-adquire o service worker: o anterior pode ter sido reciclado (MV3 idle)
  const sw2 = context.serviceWorkers().find((w) => w.url().includes(extensionId))
    ?? context.serviceWorkers()[0]
    ?? await context.waitForEvent('serviceworker', { timeout: 10000 });
  await sw2.evaluate(async (tabId) => {
    const evts = ['contextmenu', 'keydown', 'copy', 'selectstart', 'paste', 'contextmenu'];
    const details = ['preventDefault', 'preventDefault (Ctrl+Shift+I)', 'stopPropagation', 'preventDefault', 'stopImmediatePropagation', 'preventDefault'];
    const times = ['14:02', '14:03', '14:05', '14:07', '14:09', '14:11'];
    await chrome.storage.session.set({
      [`tabLog_${tabId}`]: evts.map((event, i) => ({ event, detail: details[i], time: times[i] })),
    });
  }, tabId);
  const rb = await sw2.evaluate(async (tabId) => {
    const d = await chrome.storage.session.get(`tabLog_${tabId}`);
    return (d[`tabLog_${tabId}`] || []).length;
  }, tabId);
  console.log('[B post-seed log count]', rb);

  popup = await openPopup(page);
  // GET_STATE é async — espera os itens renderizarem de verdade
  await popup.waitForSelector('#activity-log .log-item', { timeout: 8000 }).catch(() => {});
  await popup.waitForTimeout(300);
  const dbg = await popup.evaluate(async (tabId) => {
    const t = await chrome.tabs.query({ active: true, currentWindow: true });
    const st = await new Promise((res) => chrome.runtime.sendMessage(
      { action: 'GET_STATE', tabId: t[0] && t[0].id, hostname: '127.0.0.1' },
      (s) => res(s ? { en: s.enabled, n: s.logs ? s.logs.length : -1 } : null)));
    const d = await chrome.storage.session.get(`tabLog_${tabId}`);
    return { active: t.map((x) => ({ id: x.id, url: x.url })), seededTabId: tabId, manual: st, storedCount: (d[`tabLog_${tabId}`] || []).length };
  }, tabId);
  console.log('[B debug]', JSON.stringify(dbg));
  const b = await measure(popup, 'B: enabled, 6 logs');
  await popup.screenshot({ path: join(OUT_DIR, 'logs-B-6items.png') });
  // scroll interno até o fim p/ evidência
  await popup.evaluate(() => { const l = document.getElementById('activity-log'); l.scrollTop = l.scrollHeight; });
  await popup.waitForTimeout(150);
  await popup.screenshot({ path: join(OUT_DIR, 'logs-B-scrolled.png') });
  await popup.close();

  // veredito
  const passA = a.containerHidden === true || a.containerDisplay === 'none';
  const passB = b.containerHidden === false && b.itemCount === 6 && b.fullyVisible <= 3 && b.scrollable;
  console.log(`\nVERDICT A (hidden when empty): ${passA ? 'PASS' : 'FAIL'}`);
  console.log(`VERDICT B (visible, ~2 shown, scrollable): ${passB ? 'PASS' : 'FAIL'} (fullyVisible=${b.fullyVisible})`);
  await page.close();
}

await context.close();
server.close();
