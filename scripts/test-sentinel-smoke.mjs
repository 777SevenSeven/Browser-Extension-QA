import { chromium } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const EXTENSION_PATH = resolve(REPO_ROOT, '..', 'DevToolsEnabler-audit');
const FIXTURE = resolve(REPO_ROOT, 'fixtures/simulated-sites/protected-page.html');

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'dte-sent-')), {
  headless: false,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const page = await ctx.newPage();
await page.goto('file:///' + FIXTURE.split('\\').join('/'));
await page.waitForTimeout(800);

// console shield: wrapper presente mesmo sem flags? probe array sanitizado?
const shield = await page.evaluate(() => {
  const wrapped = console.log.toString().includes('sanitizeArg');
  const big = {};
  for (let i = 0; i < 500; i++) big['k' + i] = i;
  const probeArr = Array(50).fill(big);
  const t0 = performance.now();
  console.table(probeArr);
  const dt = performance.now() - t0;
  console.log({ normal: 'object', n: 42 });
  return { wrapped, tableMs: Math.round(dt * 100) / 100 };
});
console.log('SHIELD (sem flags):', JSON.stringify(shield));

// extreme ON via flag direta (simula o que injectProtection faz) e re-testa
await page.evaluate(() => {
  window.__devtools_enabler_active = true;
  window.__devtools_enabler_extreme = true;
});
const shield2 = await page.evaluate(() => {
  // Date com toString próprio (probe DateToString)
  let hits = 0;
  const d = new Date();
  d.toString = () => { hits++; return ''; };
  console.log(d);
  // array probe no table
  const big = {};
  for (let i = 0; i < 500; i++) big['k' + i] = i;
  const t0 = performance.now();
  console.table(Array(50).fill(big));
  const dt = performance.now() - t0;
  console.log('legit', { a: 1 });
  return { hits, tableMs: Math.round(dt * 100) / 100 };
});
console.log('SHIELD (extreme):', JSON.stringify(shield2));

// regressão: evento protegido sem site trap → comportamento nativo
const ev = await page.evaluate(() => {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return { dp: e.defaultPrevented };
});
console.log('contextmenu fixture:', JSON.stringify(ev));
await page.screenshot({ path: 'test-results/sentinel-smoke.png' });
await ctx.close();
