import { chromium } from '@playwright/test';
import { resolve } from 'path';

const file = resolve('../DevToolsEnabler-audit/docs/uninstall/index.html');
const url = 'file:///' + file.replace(/\\/g, '/');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
await page.goto(url);
await page.waitForTimeout(600);
await page.screenshot({
  path: resolve('../DevToolsEnabler-audit/docs/assets/uninstall-survey-fullpage.png'),
  fullPage: true,
});
await browser.close();
console.log('saved uninstall-survey-fullpage.png');
