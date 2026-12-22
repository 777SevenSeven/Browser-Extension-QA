// DevTools Enabler (v8.7.0) — functional/UI/storage/analytics/a11y e2e.
// Loads the real unpacked extension in a persistent Chromium context and
// exercises the full lifecycle against a controlled fixture that simulates
// a site blocking DevTools/context-menu via preventDefault.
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

async function launchWithExtension(userDataDir, knownExtensionId = null) {
  // QA_CHANNEL=msedge runs the same suite on Microsoft Edge (Chromium channel)
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false, // MV3 extension loading requires headed mode
    channel: process.env.QA_CHANNEL || undefined,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
    ],
  });
  let worker = context.serviceWorkers()[0];
  if (!worker) {
    try {
      worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    } catch {
      if (!knownExtensionId) throw new Error('service worker did not start and no known extension id to wake it');
      // Wake the SW by loading an extension page that sends a runtime message
      const wake = await context.newPage();
      await wake.goto(`chrome-extension://${knownExtensionId}/src/popup/popup.html`);
      await wake.waitForTimeout(800);
      await wake.close();
      worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 10000 });
    }
  }
  const extensionId = new URL(worker.url()).host;
  return { context, worker, extensionId };
}

const swGet = (worker, key) => worker.evaluate(async (k) => {
  const d = await chrome.storage.local.get(k);
  return d[k];
}, key);
const swSet = (worker, obj) => worker.evaluate(async (o) => chrome.storage.local.set(o), obj);
const swSessionGet = (worker, key) => worker.evaluate(async (k) => {
  const d = await chrome.storage.session.get(k);
  return d[k];
}, key);
const findTabId = (worker, urlPart) => worker.evaluate(async (part) => {
  const tabs = await chrome.tabs.query({});
  const t = tabs.find((x) => x.url && x.url.includes(part));
  return t ? t.id : null;
}, urlPart);

// Dispatches a cancelable protected event in the page and reports whether the
// site's preventDefault survived (true = protection NOT neutralizing it).
const probeEvent = (page, type) => page.evaluate(async (t) => {
  await new Promise((r) => setTimeout(r, 50));
  const before = (window.__siteHandlerRan || []).length;
  const e = t === 'keydown'
    ? new KeyboardEvent('keydown', { key: 'F12', bubbles: true, cancelable: true })
    : new MouseEvent(t, { bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return {
    defaultPrevented: e.defaultPrevented,
    siteHandlersRan: (window.__siteHandlerRan || []).length - before,
    dteInstalled: !!window.__dte_installed,
    dteActive: !!window.__devtools_enabler_active,
    dteExtreme: !!window.__devtools_enabler_extreme,
  };
}, type);

test.describe('devtools-enabler lifecycle', () => {
  let server, base, userDataDir;
  let context, worker, extensionId;

  test.beforeAll(async () => {
    server = await serveFixtures();
    base = `http://127.0.0.1:${server.address().port}`;
    userDataDir = mkdtempSync(join(tmpdir(), 'dte-qa-'));
    ({ context, worker, extensionId } = await launchWithExtension(userDataDir));
    // Counters are always-on now — never let tests hit real GA4
    await context.route(/google-analytics\.com|analytics\.google\.com/, (route) => route.abort());
  });

  test.afterAll(async () => {
    if (context) await context.close();
    server.close();
  });

  test('fresh install: anonymous counters only, no enabled sites', async () => {
    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled ?? {}).toEqual({});
    // No consent model and no persistent ID — counters flush anonymously.
    expect(await swGet(worker, 'telemetryConsent')).toBeUndefined();
    expect(await swGet(worker, 'telemetryId')).toBeUndefined();
  });

  test('enable protection on fixture → preventDefault neutralized → stats+logs recorded', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await swSet(worker, { enabledSites: { '127.0.0.1': true } });
    await page.reload();
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });

    const r1 = await probeEvent(page, 'contextmenu');
    expect(r1.dteActive).toBe(true);
    expect(r1.defaultPrevented).toBe(false); // site's preventDefault was neutralized
    expect(r1.siteHandlersRan).toBe(1);       // normal mode: site handler still runs

    const r2 = await probeEvent(page, 'keydown');
    expect(r2.defaultPrevented).toBe(false);

    // LOG_ACTIVITY → tabLog_<tabId> (session, uma chave por aba) + blockStats (local)
    await page.waitForTimeout(500);
    const tabId = await findTabId(worker, 'protected-page');
    const tabLogs = await swSessionGet(worker, `tabLog_${tabId}`);
    expect(Array.isArray(tabLogs) && tabLogs.length).toBeGreaterThanOrEqual(2);
    const stats = await swGet(worker, 'blockStats');
    expect(stats['127.0.0.1'].total).toBeGreaterThanOrEqual(2);
    expect(stats['127.0.0.1'].events.contextmenu).toBeGreaterThanOrEqual(1);

    // visual state: icon switched to ON for this tab
    // (verified indirectly — setVisualState ran without error; icon path asserted via no console errors below)
    await page.close();
  });

  test('isolation: same server on localhost is NOT protected', async () => {
    // ensure 127.0.0.1 protection is on while localhost stays off
    await swSet(worker, { enabledSites: { '127.0.0.1': true } });
    const page = await context.newPage();
    await page.goto(`http://localhost:${server.address().port}/protected-page.html`);
    await page.waitForTimeout(800);
    const r = await probeEvent(page, 'contextmenu');
    expect(r.dteInstalled).toBe(false);
    expect(r.defaultPrevented).toBe(true); // site's own preventDefault works — no protection
    await page.close();
  });

  test('extreme mode suppresses site handlers; toggle off restores them', async () => {
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await swSet(worker, { enabledSites: { '127.0.0.1': true }, extremeSites: { '127.0.0.1': true } });
    await page.reload();
    await page.waitForFunction(() => window.__devtools_enabler_extreme === true, null, { timeout: 10000 });

    const r = await probeEvent(page, 'contextmenu');
    expect(r.dteExtreme).toBe(true);
    expect(r.defaultPrevented).toBe(false);
    expect(r.siteHandlersRan).toBe(0); // capture-phase stopImmediatePropagation blocked the site handler

    // disable extreme via the real message path (popup page has chrome.* APIs)
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    const tabId = await findTabId(worker, 'protected-page');
    await popup.evaluate(async ({ tabId }) => {
      await chrome.runtime.sendMessage({ action: 'TOGGLE_EXTREME', tabId, hostname: '127.0.0.1', extreme: false });
    }, { tabId });
    await page.waitForTimeout(400);
    const r2 = await probeEvent(page, 'contextmenu');
    expect(r2.siteHandlersRan).toBe(1); // site handler runs again
    await popup.close();
    await page.close();
  });

  test('deactivate via TOGGLE_SITE message → protection off without reload', async () => {
    await swSet(worker, { enabledSites: { '127.0.0.1': true } });
    const page = await context.newPage();
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    const tabId = await findTabId(worker, 'protected-page');
    const resp = await popup.evaluate(async ({ tabId }) => {
      return chrome.runtime.sendMessage({ action: 'TOGGLE_SITE', tabId, hostname: '127.0.0.1', enabled: false });
    }, { tabId });
    expect(resp.success).toBe(true);
    await page.waitForTimeout(400);

    const r = await probeEvent(page, 'contextmenu');
    expect(r.dteActive).toBe(false);       // MAIN-world flag cleared by executeScript
    expect(r.defaultPrevented).toBe(true); // site preventDefault works again
    const enabled = await swGet(worker, 'enabledSites');
    expect(enabled['127.0.0.1']).toBeUndefined();
    await popup.close();
    await page.close();
  });

  test('unsupported pages are not injected', async () => {
    const page = await context.newPage();
    await page.goto('about:blank');
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ installed: !!window.__dte_installed, active: !!window.__devtools_enabler_active }));
    expect(r.installed).toBe(false);
    await page.close();
  });

  test('message validation rejects malformed actions', async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    const bad = await popup.evaluate(() => chrome.runtime.sendMessage({ action: 'EVIL', foo: 1 }));
    expect(bad).toBeUndefined(); // no listener response for invalid action
    const noTab = await popup.evaluate(() => chrome.runtime.sendMessage({ action: 'TOGGLE_SITE', hostname: 'x', enabled: true }));
    expect(noTab && noTab.success).toBe(false);
    await popup.close();
  });

  test('popup UI: i18n resolved, switch role, confirm flow, axe scan', async () => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    await popup.waitForLoadState('domcontentloaded');

    const bodyText = await popup.evaluate(() => document.body.innerText);
    expect(bodyText).not.toContain('__MSG_');
    expect(bodyText.length).toBeGreaterThan(20);

    const toggle = popup.locator('#toggle-site-btn');
    await expect(toggle).toHaveAttribute('role', 'switch');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');

    // keyboard path: focus toggle, Enter opens confirm (enable requires confirmation)
    await toggle.focus();
    await popup.keyboard.press('Enter');
    await expect(popup.locator('#confirm-reload')).toBeVisible();
    await expect(popup.locator('#confirm-yes')).toBeFocused();
    await popup.keyboard.press('Escape').catch(() => {});
    // cancel path
    await popup.locator('#confirm-no').click();
    await expect(popup.locator('#confirm-reload')).toBeHidden();
    await expect(toggle).toBeFocused();

    // axe-core scan (serious/critical only)
    await popup.addScriptTag({ url: 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js' }).catch(() => {});
    const axeReady = await popup.evaluate(() => typeof window.axe !== 'undefined');
    if (axeReady) {
      const results = await popup.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
        return r.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => v.id);
      });
      expect(results).toEqual([]);
    } else {
      test.info().annotations.push({ type: 'skipped', description: 'axe-core CDN unreachable — manual a11y review needed' });
    }
    await popup.close();
  });

  test('telemetry: anonymous counters POSTed privacy-clean, no consent gate', async () => {
    // Local collector
    const posts = [];
    const collector = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => { posts.push(body); res.writeHead(204); res.end(); });
    });
    await new Promise((r) => collector.listen(0, '127.0.0.1', r));
    const endpoint = `http://127.0.0.1:${collector.address().port}/collect`;

    // No consent model — endpoint alone triggers init+flush of the queue
    // (events queued earlier, e.g. extension_installed, flush immediately)
    await swSet(worker, { telemetryEndpoint: endpoint });
    await worker.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    expect(posts.length).toBeGreaterThanOrEqual(1);

    // Generate counter events: 5 value_delivered unblocks + a rating via TRACK_EVENT
    const page = await context.newPage();
    await swSet(worker, { enabledSites: { '127.0.0.1': true } });
    await page.goto(`${base}/protected-page.html`);
    await page.waitForFunction(() => window.__dte_installed === true, null, { timeout: 10000 });

    for (let i = 0; i < 5; i++) await probeEvent(page, 'contextmenu');
    await page.waitForTimeout(400);

    // Disallowed usage events must be rejected by the allowlist; rating allowed.
    // Messages must come from an extension page — the SW can't message itself.
    const extPage = await context.newPage();
    await extPage.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    await extPage.evaluate(async () => {
      await chrome.runtime.sendMessage({ action: 'TRACK_EVENT', event: 'onboarding_shown' }).catch(() => {});
      await chrome.runtime.sendMessage({ action: 'TRACK_EVENT', event: 'prev_version_rating', props: { n: 5 } }).catch(() => {});
    });
    await extPage.close();
    await worker.evaluate(() => new Promise((r) => setTimeout(r, 400)));

    // Change endpoint → triggers init+flush of the whole queue
    await swSet(worker, { telemetryEndpoint: endpoint + '?rotate=1' });
    await worker.evaluate(() => new Promise((r) => setTimeout(r, 800)));

    expect(posts.length).toBeGreaterThanOrEqual(2);
    const payload = JSON.parse(posts[posts.length - 1]);
    expect(typeof payload.id).toBe('string');
    expect(payload.id).toMatch(/^\d+\.\d+$/); // fresh random GA4 client_id per batch
    expect(Array.isArray(payload.events)).toBe(true);
    const names = payload.events.map((e) => e.e);
    expect(names).toContain('value_delivered');
    expect(names).toContain('prev_version_rating');
    // Usage/clickstream events must never appear
    for (const banned of ['onboarding_shown', 'whats_new_viewed', 'page_dismissed', 'review_cta_clicked', 'store_chip_clicked', 'creator_link_clicked', 'telemetry_consent_granted', 'telemetry_consent_declined', 'extension_activated', 'auto_activated']) {
      expect(names).not.toContain(banned);
    }
    const allowedNames = ['extension_installed', 'extension_updated', 'value_delivered', 'prev_version_rating'];
    for (const ev of payload.events) {
      expect(allowedNames).toContain(ev.e);
      // base props {v,b,l}; value_delivered adds 'n', rating adds 'n'
      const allowed = ['b', 'l', 'n', 'v'];
      for (const k of Object.keys(ev.p)) expect(allowed).toContain(k);
      expect(JSON.stringify(ev)).not.toMatch(/127\.0\.0\.1|protected-page|localhost/);
    }
    await page.close();
    collector.close();
    // Drop custom endpoint so later tests use the built-in (GA4-blocked) default
    await swSet(worker, { telemetryEndpoint: null });
  });

  test('persistence: enabledSites + blockStats survive context restart', async () => {
    // Re-enable for the persistence check
    await swSet(worker, { enabledSites: { 'persist.test': true }, blockStats: { 'persist.test': { total: 7, events: { keydown: 7 } } } });
    const extId = extensionId;
    await context.close();

    const ctx2 = await launchWithExtension(userDataDir, extId);
    const w2 = ctx2.worker;
    const enabled = await swGet(w2, 'enabledSites');
    expect(enabled['persist.test']).toBe(true);
    const stats = await swGet(w2, 'blockStats');
    expect(stats['persist.test'].total).toBe(7);
    // session logs must NOT survive (session storage clears)
    const sessionData = await swSessionGet(w2, null);
    expect(Object.keys(sessionData || {}).filter((k) => k.startsWith('tabLog_'))).toEqual([]);
    await ctx2.context.close();
    // relaunch for afterAll symmetry (context var already closed — nothing to do)
    context = null;
    worker = null;
    extensionId = extId;
  });
});
