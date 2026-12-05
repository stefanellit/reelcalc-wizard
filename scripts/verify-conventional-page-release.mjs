import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const staged = process.argv.includes('--staged');
const mode = staged ? 'staged' : 'live';
const release = 'conventional-pages-20261205';
const out = path.resolve('outputs/conventional-pages-release-2026-12-05');
fs.mkdirSync(out, { recursive: true });
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const registry = read('data/reel-pages.json');
const matrix = read('outputs/conventional-expansion-2026-12-04/import-matrix.json');
const columns = matrix[0];
const rows = matrix.slice(1).map(row => Object.fromEntries(columns.map((column, i) => [column, row[i]])));
assert.equal(rows.length, 40);
for (const column of ['Product URL', 'SKU', 'MPN']) assert.equal(new Set(rows.map(row => row[column])).size, 40);
assert(rows.every(row => row.Visible === 'No' && row['Product Type [Non Editable]'] === 'SERVICE' && !row['Product ID [Non Editable]']));
assert(!rows.some(row => /saltiga/i.test(row['Product URL'])));
const assets = ['css/reel-page.css', 'js/reel-page-calculator.js', 'js/reel-page-runtime.js', 'js/squarespace-reel-page-loader.js', 'data/reel-pages.json', 'data/reel-page-embeds.json', 'js/comparison-data.js', 'examples/reel-comparison-loader.js', 'examples/reel-comparison.js', 'examples/reel-comparison.css'];
const mime = file => file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'image/jpeg';
const results = [];
const sha = value => createHash('sha256').update(value).digest('hex');
const server = http.createServer((request, response) => {
  const row = rows.find(row => '/' + row['Product URL'] === request.url);
  if (!row) return response.writeHead(404).end();
  response.setHeader('Content-Type', 'text/html');
  response.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"></head><body style="font-family:Arial;margin:16px"><main><div class="product-detail tag-reelcalc-reel-guide"><div class="product-description">${row.Description}</div></div></main><script src="${registry.assetBaseUrl}/js/squarespace-reel-page-loader.js?v=${release}" data-page-slug="${row['Product URL']}"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const local = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const api = await browser.newContext();
  const sitemap = await api.request.get('https://www.reelcalc.com/sitemap.xml');
  assert.equal(sitemap.status(), 200);
  const sitemapText = await sitemap.text();
  const collisions = rows.filter(row => sitemapText.includes('/reel-pages/p/' + row['Product URL'] + '<'));
  assert.deepEqual(collisions, [], 'New pages must not already appear in the public sitemap');
  results.push({ check: 'csv-and-public-sitemap', newRows: rows.length, collisions: 0, hidden: true });
  if (!staged) {
    for (const file of assets) {
      const response = await api.request.get(registry.assetBaseUrl + '/' + file + '?v=' + release);
      assert.equal(response.status(), 200, file);
      const remote = await response.body();
      assert.equal(sha(remote.toString('utf8').replace(/\r\n/g, '\n')), sha(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')), 'Published content differs: ' + file);
    }
    const images = [...new Set(rows.map(row => row['Hosted Image URLs']))];
    for (const url of images) {
      const response = await api.request.get(url);
      assert.equal(response.status(), 200, url);
      assert.match(response.headers()['content-type'], /^image\//);
    }
    results.push({ check: 'published-assets', exactFiles: assets.length, images: images.length });
  }
  await api.close();
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, isMobile: width === 390, hasTouch: width === 390, serviceWorkers: 'block' });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (/google-analytics\.com|analytics\.google\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|mediavine\.com|grow\.me/.test(url.hostname) || /\/collect(?:\?|$)/.test(url.href)) return route.abort();
      if (staged && url.href.startsWith(registry.assetBaseUrl + '/')) {
        const file = decodeURIComponent(url.pathname.slice(new URL(registry.assetBaseUrl).pathname.length + 1));
        if (assets.includes(file) || file.startsWith('assets/conventional-reels/')) return route.fulfill({ contentType: mime(file), body: fs.readFileSync(file) });
      }
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => { if (/reel-page|comparison/.test(error.stack || '')) errors.push(error.message); });
    for (const slug of ['daiwa-saltiga-ld-80-2spd', 'penn-battle-iv-5000', 'penn-fathom-ii-lever-drag-2-speed-15', 'shimano-talica-ii-a-12ii-a', 'okuma-makaira-lever-drag-20ii']) {
      const imported = rows.some(row => row['Product URL'] === slug);
      const url = imported ? local + '/' + slug : 'https://www.reelcalc.com/reel-pages/p/' + slug;
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      assert.equal(response.status(), 200, url);
      const mount = page.locator('[data-reelcalc-calculator]:visible').first();
      await page.locator('[data-reelcalc-ready="true"]:visible').first().waitFor({ timeout: 45000 });
      const conventional = slug !== 'penn-battle-iv-5000';
      if (conventional) {
        assert.equal(await mount.getAttribute('data-reel-category'), 'conventional');
        assert.equal(await mount.locator('[data-role="main-strength"]').inputValue(), '');
        await mount.locator('[data-action="toggle-custom"][data-line-role="main"]').click();
        await mount.locator('[data-role="main-custom-lb"]').fill('80');
        await mount.locator('[data-role="main-custom-dia"]').fill('0.020');
        await mount.locator('[data-action="calculate"]').click();
        assert(await mount.locator('.result-number').count() > 0, 'Capacity result missing: ' + slug);
        await mount.locator('[data-action="unit"][data-unit="metric"]').click();
        assert.equal(Number(await mount.locator('[data-role="main-custom-dia"]').inputValue()), 0.508);
        if (slug.includes('talica')) assert(await page.locator('a[href*="en-GB/product/reels/multiplier/leverdrag/a075f00003iit9tqae.html"]').count() > 0);
        if (slug.includes('saltiga')) assert.match(await page.locator('[data-section="specifications"]').first().innerText(), /58\.4/);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'Horizontal overflow: ' + slug);
      assert.deepEqual(errors, []);
      await mount.screenshot({ path: path.join(out, `${mode}-${slug}-${width}.png`) });
      results.push({ check: imported ? 'exact-csv-with-hosted-assets' : 'actual-squarespace-page', slug, width, status: 200, passed: true });
    }
    await page.goto('https://www.reelcalc.com/reel-comparison?reel1=daiwa-saltiga-ld-80-2spd-sagld80-2spd&reel2=daiwa-bg-3000-bg3000-185', { waitUntil: 'domcontentloaded' });
    await page.locator('#reel-a-selector [data-reel-type="conventional"]').waitFor({ timeout: 45000 });
    await page.waitForFunction(() => document.querySelector('#reel-a-exact')?.value === 'daiwa-saltiga-ld-80-2spd-sagld80-2spd');
    assert.equal(await page.locator('#comparison-results').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    const loaded = await page.locator('script[src*="/examples/reel-comparison.js"]').getAttribute('src');
    assert(loaded.includes(release));
    results.push({ check: 'actual-squarespace-comparison', width, script: loaded, passed: true });
    await page.locator('#reel-comparison').screenshot({ path: path.join(out, `${mode}-comparison-${width}.png`) });
    await context.close();
  }
} finally {
  fs.writeFileSync(path.join(out, `${mode}-verification.json`), JSON.stringify({ mode, results }, null, 2) + '\n');
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
console.log(JSON.stringify({ mode, checks: results.length, passed: true }));
