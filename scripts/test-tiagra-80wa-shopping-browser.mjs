import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'outputs/tiagra-80wa-shopping-review-2026-12-06');
fs.mkdirSync(path.join(out, 'screenshots'), {recursive:true});
const types = {'.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.png':'image/png', '.jpg':'image/jpeg'};
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end(); return;
  }
  res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store'});
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
const results = [];
async function selectLine(page, prefix, brand, model, lb) {
  await page.locator(`#${prefix}Brand`).selectOption(brand);
  await page.locator(`#${prefix}Model`).selectOption(model);
  await page.locator(`#${prefix}Lb`).selectOption(String(lb));
}
async function inspect(page, held) {
  if (await page.evaluate(() => state.backingMode === 'yes')) {
    await page.locator('#mainLineYards').fill('2445');
    await page.locator('#mainLineYards').dispatchEvent('change');
  }
  const result = await page.locator('#capacityResult').innerText();
  assert.equal(await page.locator('#capacityResult [data-tiagra-shopping-hold]').count(), held ? 1 : 0);
  assert.equal(await page.locator('[data-line-affiliate-link]').count(), held ? 0 : 1);
  if (held) {
    assert.doesNotMatch(result, /Look for at least|Shop this main-line setup|Search Amazon/);
    assert.match(result, /This estimate may be too high/);
    assert.match(result, /missing diameters using other braids in its database/);
    assert.match(result, /Those assumptions give conflicting capacities/);
    assert.match(result, /Do not use the capacity or backing estimate to decide how much line to buy/);
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'Page overflow');
  const warningOverflow = await page.locator('[data-tiagra-shopping-hold]').evaluateAll(nodes => nodes.some(node => node.scrollWidth > node.clientWidth + 1));
  assert.equal(warningOverflow, false, 'Warning text overflow');
}
try {
  browser = await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless:true});
  for (const [name, viewport] of [['desktop', {width:1440,height:1000}], ['mobile', {width:390,height:844}]]) {
    const context = await browser.newContext({viewport});
    // Keep analytics, ads, stores and all other remote services out of the test.
    await context.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/?reel=shimano-tiagra-80wa-ti80wa', {waitUntil:'networkidle'});
    await page.waitForFunction(() => state.lineSourcesInitialized && state.reels.length > 1000);
    await selectLine(page, 'line', 'PowerPro', 'Spectra', 100);
    await inspect(page, true);
    assert.equal(await page.locator('.capacity-number').innerText(), '4,204');
    // Prevent the existing sticky header from being stitched across an element-only capture.
    const captureStyle = '.site-header { position: static !important; }';
    await page.locator('#resultPanel').screenshot({path:path.join(out, 'screenshots', `${name}-capacity.png`), style:captureStyle});
    await page.locator('[data-unit="metric"]').click();
    await inspect(page, true);
    await page.locator('[data-unit="standard"]').click();
    await page.locator('[data-backing="yes"]').click();
    await selectLine(page, 'backing', 'Maxima', 'Ultragreen', 80);
    await page.locator('#mainLineYards').fill('2445');
    await page.locator('#mainLineYards').dispatchEvent('change');
    await inspect(page, true);
    assert.match(await page.locator('#backingResult').innerText(), /397\.5 yd/);
    assert.equal(await page.locator('#backingResult [data-tiagra-shopping-hold]').count(), 1);
    await page.locator('#backingResult').screenshot({path:path.join(out, 'screenshots', `${name}-backing.png`), style:captureStyle});
    await selectLine(page, 'line', 'PowerPro', 'Spectra', 80);
    await inspect(page, false);
    await selectLine(page, 'line', 'PowerPro', 'Spectra', 100);
    await inspect(page, true);
    await page.locator('#reelSize').selectOption({label:'50WA'});
    await inspect(page, false);
    await page.locator('#reelSize').selectOption({label:'80WA'});
    await inspect(page, true);
    await selectLine(page, 'line', 'Maxima', 'Ultragreen', 80);
    await selectLine(page, 'backing', 'PowerPro', 'Spectra', 100);
    await inspect(page, false);
    await selectLine(page, 'line', 'PowerPro', 'Spectra', 100);
    await inspect(page, true);
    await page.locator('[aria-label="main line diameter source"]').selectOption('line_laboratory');
    assert.equal(await page.locator('[data-tiagra-shopping-hold]').count(), 0);
    assert.equal(await page.locator('[data-line-affiliate-link]').count(), 0);
    const labId = await page.locator('[aria-label="main Line Laboratory test"] option').evaluateAll(options => options.find(option => option.value)?.value);
    assert(labId, 'A real laboratory record must be available');
    await page.locator('[aria-label="main Line Laboratory test"]').selectOption(labId);
    assert.equal(await page.locator('[data-tiagra-shopping-hold]').count(), 0);
    assert.equal(await page.locator('[data-line-affiliate-link]').count(), 0);
    await page.locator('[aria-label="main line diameter source"]').selectOption('manufacturer');
    await selectLine(page, 'line', 'PowerPro', 'Spectra', 100);
    await inspect(page, true);
    await page.locator('#manualLineToggle').click();
    await page.locator('#manualLineType').selectOption('Braid');
    await page.locator('#manualLineLb').fill('100');
    await page.locator('#manualLineDiameter').fill('0.018');
    await page.locator('#manualLineDiameter').dispatchEvent('change');
    await inspect(page, false);
    await page.locator('#manualLineToggle').click();
    await selectLine(page, 'line', 'PowerPro', 'Spectra', 100);
    await inspect(page, true);
    await page.goto(base + '/?reel=shimano-tiagra-80wa-ti80wa&line=powerpro-spectra-braid-100', {waitUntil:'networkidle'});
    await page.waitForFunction(() => state.lineSourcesInitialized);
    await inspect(page, true);
    // Test the real, currently disabled capacity bridge without editing release configuration.
    await page.route('**/js/capacity-config.js*', route => route.fulfill({contentType:'text/javascript',
      body:'window.ReelCalcCapacityConfig = Object.freeze({capacityOnlyEnabled:true});'}));
    await page.reload({waitUntil:'networkidle'});
    await page.waitForFunction(() => state.lineSourcesInitialized);
    assert(await page.evaluate(() => Boolean(wizardCapacity(getActiveReel(), getActiveMainLine()))));
    await inspect(page, true);
    await page.locator('[data-backing="yes"]').click();
    await selectLine(page, 'backing', 'Maxima', 'Ultragreen', 80);
    await inspect(page, true);
    assert.equal(await page.evaluate(() => wizardCapacity(getActiveReel(), getActiveMainLine())), null);
    assert.deepEqual(errors, []);
    results.push({name, status:'passed', checks:['first selection', 'URL preload', 'full spool', 'backing', 'units', 'neighboring reel and strength', 'backing-only role', 'source switch with actual laboratory record', 'manual line', 'stale shopping removal', 'real alternate capacity bridge', 'no overflow', 'no page errors']});
    await context.close();
  }
  fs.writeFileSync(path.join(out, 'browser-results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
