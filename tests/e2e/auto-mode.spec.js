// DevTools Enabler — auto-mode observer e2e.
// Validates the spike: passive MAIN-world detection → background auto-
// activation (no reload) → immediate opt-out. Runs against controlled
// fixtures only; evidence = storage dumps + in-page flags + event probes.
import { test, expect, chromium } from '@playwright/test';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const PROJECT_CONFIG = join(REPO_ROOT, 'projects', 'devtools-enabler', 'project.config.json');
const cfg = JSON.parse(readFileSync(PROJECT_CONFIG, 'utf8'));
const EXTENSION_PATH = resolve(dirname(PROJECT_CONFIG), cfg.extensionPath);
const FIXTURE_DIR = resolve(REPO_ROOT, 'fixtures', 'simulated-sites');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css' };

function serveFixtures() {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const file = join(FIXTURE_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!existsSync(file)) { res.writeHead(404); res.end('nf'); return; }
    const ext = file.slice(file.lastIndexOf('.'));
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

async function launchWithExtension(userDataDir) {
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    channel: process.env.QA_CHANNEL || undefined,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
    ],
  });
  let worker = context.serviceWorkers()[0];
  if (!worker) {
    worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
  }
  const extensionId = new URL(worker.url()).host;
  return { context, worker, extensionId };
}

const swGet = (worker, key) => worker.evaluate(async (k) => {
  const d = await chrome.storage.local.get(k);
  return d[k];
}, key);
const swSet = (worker, obj) => worker.evaluate(async (o) => chrome.storage.local.set(o), obj);
const findTabId = (worker, urlPart) => worker.evaluate(async (part) => {
  const tabs = await chrome.tabs.query({});
  const t = tabs.find((x) => x.url && x.url.includes(part));
  return t ? t.id : null;
}, urlPart);

// Dispatches a cancelable protected event in the page (same semantics as the
// existing spec's probeEvent, minus the state dump).
const dispatchProtected = (page, type) => page.evaluate(async (t) => {
  const e = t === 'keydown'
    ? new KeyboardEvent('keydown', { key: 'F12', bubbles: true, cancelable: true })
    : new MouseEvent(t, { bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return e.defaultPrevented;
}, type);

const observerState = (page) => page.evaluate(() => ({
  installed: !!window.__dte_observer_installed,
  reported: !!window.__dte_observer_reported,
  counts: window.__dte_observer_counts || null,
  dteInstalled: !!window.__dte_installed,
  dteActive: !!window.__devtools_enabler_active,
}));

async function resetAutoState(worker) {
  await swSet(worker, { enabledSites: {}, extremeSites: {}, autoBlockedSites: {}, autoMode: true, detectedSites: {} });
}

test.describe('devtools-enabler auto-mode', () => {
  let server, base, userDataDir;
  let context, worker, extensionId;

  test.beforeAll(async () => {
    server = await serveFixtures();
    base = `http://127.0.0.1:${server.address().port}`;
    userDataDir = mkdtempSync(join(tmpdir(), 'dte-auto-'));
    ({ context, worker, extensionId } = await launchWithExtension(userDataDir));
  });

  test.afterAll(async () => {
    if (context) await context.close();
    server.close();
  });

  test.beforeEach(async () => {
    await resetAutoState(worker);
  });

  test('observer installs on every page and passes events through untouched', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    const st = await observerState(page);
    expect(st.installed).toBe(true);
    expect(st.reported).toBe(false);
    expect(st.dteInstalled).toBe(false); // observer must NOT install protection

    // One protected interaction: counted, but below threshold → no activation,
    // and the site's own preventDefault still wins (pure passthrough).
    const prevented = await dispatchProtected(page, 'contextmenu');
    expect(prevented).toBe(true);
    await page.waitForTimeout(400);

    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled ?? {}).toEqual({});
    const st2 = await observerState(page);
    expect(st2.counts.contextmenu).toBe(1);
    expect(st2.dteInstalled).toBe(false);
    await page.close();
  });

  test('below threshold stays dormant; benign page never reports', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/index.html`);
    await page.waitForTimeout(800);
    const st = await observerState(page);
    expect(st.installed).toBe(true);
    expect(st.reported).toBe(false);
    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled ?? {}).toEqual({});
    await page.close();
  });

  test('threshold reached → auto-activation WITHOUT reload → protection live', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    // Three protected interactions → observer reports → background enables + injects.
    await dispatchProtected(page, 'contextmenu');
    await dispatchProtected(page, 'selectstart');
    await dispatchProtected(page, 'copy');

    // Hot-injection: __dte_installed appears WITHOUT any reload/navigation.
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });

    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled['127.0.0.1']).toBe(true);

    // Now neutralized: site's preventDefault no longer wins.
    const prevented = await dispatchProtected(page, 'contextmenu');
    expect(prevented).toBe(false);
    await page.close();
  });

  test('load-time protection fixture → auto-activates during page load', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/load-time-protection.html`);
    // Activation may race with load; wait for either flag.
    await page.waitForFunction(
      () => window.__dte_installed === true || window.__dte_observer_reported === true,
      null, { timeout: 10000 }
    );
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });
    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled['127.0.0.1']).toBe(true);
    await page.close();
  });

  test('AUTO_BLOCK_SITE → immediate deactivation + domain never auto-activates again', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    // Trigger auto-activation
    await dispatchProtected(page, 'contextmenu');
    await dispatchProtected(page, 'selectstart');
    await dispatchProtected(page, 'copy');
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });
    expect((await dispatchProtected(page, 'contextmenu'))).toBe(false);

    // User opts out via the real message path
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    const tabId = await findTabId(worker, 'protected-page');
    const resp = await popup.evaluate(async ({ tabId }) => {
      return chrome.runtime.sendMessage({ action: 'AUTO_BLOCK_SITE', tabId, hostname: '127.0.0.1' });
    }, { tabId });
    expect(resp.success).toBe(true);
    await popup.close();
    await page.waitForTimeout(400);

    // Immediate deactivation: site's preventDefault works again, no reload.
    const prevented = await dispatchProtected(page, 'contextmenu');
    expect(prevented).toBe(true);

    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled['127.0.0.1']).toBeUndefined();
    const blocked = await swGet(worker, 'autoBlockedSites');
    expect(blocked['127.0.0.1']).toBeTruthy();

    // Persistence across reload: observer reports again but background refuses.
    await page.reload();
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });
    await dispatchProtected(page, 'contextmenu');
    await dispatchProtected(page, 'selectstart');
    await dispatchProtected(page, 'copy');
    await page.waitForTimeout(1200);
    const enabled2 = await swGet(worker, 'enabledSites');
    expect(enabled2['127.0.0.1']).toBeUndefined();
    const st = await observerState(page);
    expect(st.dteInstalled).toBe(false);
    await page.close();
  });

  test('autoMode=false → observer may report but nothing activates', async () => {
    await swSet(worker, { autoMode: false });
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    await dispatchProtected(page, 'contextmenu');
    await dispatchProtected(page, 'selectstart');
    await dispatchProtected(page, 'copy');
    await page.waitForTimeout(1000);

    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled ?? {}).toEqual({});
    const st = await observerState(page);
    expect(st.dteInstalled).toBe(false);
    // Passthrough still intact — site prevention works
    expect(await dispatchProtected(page, 'contextmenu')).toBe(true);
    await page.close();
  });

  test('manual enable on a blocked domain clears the auto-block', async () => {
    await swSet(worker, { autoBlockedSites: { '127.0.0.1': { at: Date.now(), source: 'user' } } });
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    const tabId = await findTabId(worker, 'protected-page');
    const resp = await popup.evaluate(async ({ tabId }) => {
      return chrome.runtime.sendMessage({ action: 'TOGGLE_SITE', tabId, hostname: '127.0.0.1', enabled: true });
    }, { tabId });
    expect(resp.success).toBe(true);
    await popup.close();

    // TOGGLE_SITE reloads the tab; wait for protection on the reloaded page
    await page.waitForLoadState('load');
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });
    const blocked = await swGet(worker, 'autoBlockedSites');
    expect(blocked['127.0.0.1']).toBeUndefined();
    await page.close();
  });

  test('detection with protection OFF records domain in detectedSites history', async () => {
    await swSet(worker, { autoBlockedSites: { '127.0.0.1': { at: Date.now(), source: 'user' } } });
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    await dispatchProtected(page, 'contextmenu');
    await dispatchProtected(page, 'selectstart');
    await dispatchProtected(page, 'copy');
    await page.waitForTimeout(1000);

    const detected = await swGet(worker, 'detectedSites');
    expect(detected['127.0.0.1']).toBeTruthy();
    expect(detected['127.0.0.1'].count).toBeGreaterThanOrEqual(1);
    expect(detected['127.0.0.1'].lastSeen).toBeGreaterThan(0);
    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled?.['127.0.0.1']).toBeUndefined();
    await page.close();
  });

  test('auto-activation does NOT record the domain as detected-OFF', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_observer_installed === true, null, { timeout: 10000 });

    await dispatchProtected(page, 'contextmenu');
    await dispatchProtected(page, 'selectstart');
    await dispatchProtected(page, 'copy');
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });

    const detected = await swGet(worker, 'detectedSites');
    expect(detected?.['127.0.0.1']).toBeUndefined();
    await page.close();
  });

  test('GET_STATE exposes autoMode/autoBlocked/detected for popup UI', async () => {
    await swSet(worker, {
      autoBlockedSites: { '127.0.0.1': { at: 1, source: 'user' } },
      detectedSites: { '127.0.0.1': { count: 3, lastSeen: 5 }, 'example.com': { count: 1, lastSeen: 9 } }
    });
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    const state = await popup.evaluate(() => {
      return new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'GET_STATE', tabId: 1, hostname: '127.0.0.1' }, resolve);
      });
    });
    expect(state.autoMode).toBe(true);
    expect(state.autoBlocked).toBe(true);
    expect(state.detected.count).toBe(2);
    expect(state.detected.hosts[0]).toBe('example.com'); // sorted by lastSeen desc
    await popup.close();
  });

  test('SET_AUTOMODE / ENABLE_SITE / REMOVE_SITE manage granular config', async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);

    // SET_AUTOMODE off → autoMode=false in storage
    let resp = await popup.evaluate(() =>
      chrome.runtime.sendMessage({ action: 'SET_AUTOMODE', enabled: false }));
    expect(resp.success).toBe(true);
    expect((await swGet(worker, 'autoMode'))).toBe(false);

    // ENABLE_SITE → domain protected + auto-block cleared
    await swSet(worker, { autoBlockedSites: { 'example.com': { at: 1, source: 'user' } } });
    resp = await popup.evaluate(() =>
      chrome.runtime.sendMessage({ action: 'ENABLE_SITE', hostname: 'example.com' }));
    expect(resp.success).toBe(true);
    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled['example.com']).toBe(true);
    const blocked = await swGet(worker, 'autoBlockedSites');
    expect(blocked['example.com']).toBeUndefined();

    // REMOVE_SITE → disabled + opted out of auto-activation
    resp = await popup.evaluate(() =>
      chrome.runtime.sendMessage({ action: 'REMOVE_SITE', hostname: 'example.com' }));
    expect(resp.success).toBe(true);
    const enabled2 = await swGet(worker, 'enabledSites');
    expect(enabled2['example.com']).toBeUndefined();
    const blocked2 = await swGet(worker, 'autoBlockedSites');
    expect(blocked2['example.com']).toBeTruthy();

    // GET_STATE exposes enabledHosts for the managed-sites list
    const state = await popup.evaluate(() =>
      new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'GET_STATE', tabId: 1, hostname: 'x' }, resolve);
      }));
    expect(Array.isArray(state.enabledHosts)).toBe(true);
    expect(state.enabledHosts).not.toContain('example.com'); // removed above
    await popup.close();
  });
});
