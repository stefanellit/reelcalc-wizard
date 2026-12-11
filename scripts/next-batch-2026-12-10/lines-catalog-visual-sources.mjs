import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { root, directory } from './lines-catalog-evidence.mjs';
const require = createRequire('C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const {chromium} = require('./index.js');
const browser = await chromium.launch({executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true});
const context = await browser.newContext({viewport: {width: 1400, height: 1050}});
await context.route('**/*', route => /google-analytics|googletagmanager|doubleclick|facebook|clarity\.ms|hotjar|adsystem/.test(route.request().url()) ? route.abort() : route.continue());
try {
  const page = await context.newPage();
  const charts = [
    ['fins-icetamer', 'https://cdn.shopify.com/s/files/1/0678/8156/6519/files/Icetamer_Tensile_Chart_2026.png?v=1787924073'],
    ['sunline-fc-ice-premium', 'https://cdn.shopify.com/s/files/1/0532/9777/4771/files/Dia_FC_Ice.jpg?v=1744602266'],
    ['sunline-model-fc', 'https://cdn.shopify.com/s/files/1/0532/9777/4771/files/Dia_Model_FC.jpg?v=1744596915'],
    ['varivas-super-trout-advance-twitch-master-marking', 'https://www.varivas.fishing/wp-content/uploads/2025/07/twitch-master-marking3.jpg']
  ];
  for (const [id, url] of charts) {
    await page.goto(url, {waitUntil: 'load'});
    await page.locator('img').evaluate(img => img.decode());
    const file = path.join(root, directory, 'sources', `lines-catalog-visual-${id}.png`);
    await page.screenshot({path: file});
    console.log(JSON.stringify({id, url, file}));
  }
  await page.goto('https://jblineone.com/pages/line-specifications', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.body.innerText.includes('0.102'));
  const rows = await page.locator('table').evaluateAll(tables => tables.map(table => [...table.rows].map(row => [...row.cells].map(cell => cell.innerText))));
  const file = path.join(root, directory, 'lines-catalog-jerry-brown-rendered.json');
  fs.writeFileSync(file, JSON.stringify({source: page.url(), checked_at: new Date().toISOString(), tables: rows, text: await page.locator('main').innerText()}, null, 2) + '\n');
  console.log(JSON.stringify({file, rows}));
} finally { await browser.close(); }
