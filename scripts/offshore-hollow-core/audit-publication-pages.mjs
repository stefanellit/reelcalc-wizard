import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { root, ids, read, json, write, signature, reviewDirectory } from './prepare-publication.mjs';

const [mode] = process.argv.slice(2);
assert(process.argv.length === 3 && ['hosted', 'imported'].includes(mode), 'Use hosted or imported; only the six approved local pages are audited.');
const modulePath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const { chromium } = await import(pathToFileURL(modulePath).href);
const products = json('data/line-page-products.json').products;
const results = [];
const evidencePath = `${reviewDirectory}/offshore-hollow-core-production-${mode}-browser.json`;
const server = http.createServer((req, res) => {
  try {
    const target = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    assert(target.startsWith(root + path.sep) && fs.statSync(target).isFile());
    res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' })[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(target));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  for (const id of ids) {
    const product = products[id], packet = json(`research/line-pages/${id}.json`);
    const canonical = 'https://www.reelcalc.com/lines/p/' + product.slug;
    for (const file of [`examples/line-pages/${id}.html`, `components/line-pages/${id}.html`]) {
      assert(!/Offline review draft|data-offshore-preview|noindex|\.preview\.json/i.test(read(file)), `Draft markup in production artifact: ${file}`);
    }
    assert(read(`examples/line-pages/${id}.html`).includes(`<link rel="canonical" href="${canonical}">`));
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      const errors = [], failedLocalRequests = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (response.url().startsWith(base) && response.status() >= 400) failedLocalRequests.push({ url: response.url(), status: response.status() }); });
      await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
      await page.goto(`${base}/previews/line-pages/${id}-${mode}.html`);
      await page.locator('[data-line-page-ready="true"]').waitFor({ timeout: 30000 });
      const initial = await page.evaluate(() => {
        const state = window.ReelCalcLinePage.state;
        const image = document.querySelector('.rc-product-figure img');
        return { heading: [...document.querySelectorAll('h1')].map(node => node.textContent),
          image: { loaded: image.complete && image.naturalWidth > 0, naturalWidth: image.naturalWidth, url: image.src },
          productIds: state.productLines.map(row => row.id), selectedPackageYards: state.selectedSpoolYards,
          initialOfferCount: document.querySelectorAll('#rcSelectedLineOffer a').length,
          defaultReelType: state.reelType, conventionalSelector: !!document.querySelector('[data-reel-type="conventional"]'),
          warning: document.querySelector('[data-hollow-core-warning="main"]')?.textContent,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          invalidPackageLabel: [...document.querySelectorAll('#rcSpool option')].some(option => /undefined|NaN/.test(option.textContent)),
          packageLinks: [...document.querySelectorAll('#verified-packages a[rel~="sponsored"]')].map(link => link.href),
          rawChart: [...document.querySelectorAll('[data-chart-line]')].map(row => ({ id: row.dataset.chartLine, cells: [...row.querySelectorAll('td')].map(cell => cell.textContent) })),
          title: document.title, canonical: document.querySelector('link[rel="canonical"]')?.href,
          commerceVisible: [...document.querySelectorAll('.product-price, .product-add-to-cart, .product-gallery')].some(node => node.getBoundingClientRect().height > 0 && getComputedStyle(node).display !== 'none'),
          productSchema: [...document.querySelectorAll('script[type="application/ld+json"]')].some(node => /"@type"\s*:\s*"Product"/.test(node.textContent)) };
      });
      assert.deepEqual(initial.heading, [product.h1]);
      assert(initial.image.loaded && initial.image.url.startsWith(base));
      assert.deepEqual(initial.productIds, product.offshore.verifiedLineIds);
      assert.equal(initial.selectedPackageYards, 0);
      assert.equal(initial.initialOfferCount, 0);
      assert.equal(initial.defaultReelType, 'conventional');
      assert(initial.conventionalSelector && initial.warning?.includes('Confirm final spool fill'));
      assert(!initial.overflow && !initial.invalidPackageLabel);
      assert.deepEqual(initial.packageLinks, packet.affiliateSearches.map(search => search.url));
      for (const row of packet.verifiedRows) {
        const chart = initial.rawChart.find(item => item.id === row.id);
        assert.equal(chart.cells[0], row.published_diameter.inches ?? `${row.dia_in} (converted)`);
        assert.equal(chart.cells[1], row.published_diameter.millimeters ?? `${row.dia_mm} (converted)`);
      }
      if (mode === 'imported') {
        assert.equal(initial.title, product.seoTitle);
        assert.equal(initial.canonical, canonical);
        assert.equal(initial.commerceVisible, false, 'Imported commerce controls must be hidden by the existing site loader');
        assert.equal(initial.productSchema, false);
      }
      await page.locator('#verified-packages summary').first().click();
      assert(await page.locator('#verified-packages details').first().evaluate(node => node.open));
      const reel = await page.evaluate(() => window.ReelCalcLinePage.state.reels.find(row => row.id === 'shimano-tiagra-50wa-ti50wa'));
      assert(reel);
      await page.locator('#rcReelBrand').selectOption(reel.brand);
      await page.locator('#rcReelModel').selectOption(reel.model);
      await page.locator('#rcReelSize').selectOption(reel.id);
      const calculations = [];
      for (const row of packet.verifiedRows) {
        await page.locator('#rcStrength').selectOption(row.id);
        assert.deepEqual(await page.locator('#rcSpool option').evaluateAll(options => options.map(option => Number(option.value)).filter(value => value > 0)), row.spool_sizes_yd);
        await page.locator('#rcSpool').selectOption(String(row.spool_sizes_yd[0]));
        await page.locator('#rcCalculate').click();
        const result = await page.evaluate(() => {
          const state = window.ReelCalcLinePage.state;
          return { id: state.selectedLine.id, diameter: state.selectedLine.dia_in, ok: state.lastResult?.ok,
            actual: state.lastResult?.fullCapacity,
            expected: window.ReelCalcCore.calculateFullSpoolCapacity(state.selectedReel, state.selectedLine, { lineCatalog: state.calibrationLines }),
            warning: document.querySelector('#rcResults [data-hollow-core-warning="main"]')?.textContent,
            overflow: document.documentElement.scrollWidth > innerWidth + 1 };
        });
        assert.equal(result.id, row.id);
        assert.equal(result.diameter, row.dia_in);
        assert(result.ok && result.actual > 0);
        assert.equal(result.actual, result.expected);
        assert(result.warning?.includes('Confirm final spool fill') && !result.overflow);
        calculations.push(result);
      }
      await page.evaluate(() => scrollTo(0, 0));
      const screenshot = `previews/line-pages/${id}-${mode}-${width}.png`;
      await page.screenshot({ path: path.join(root, screenshot), fullPage: true });
      assert.deepEqual(errors, []);
      assert.deepEqual(failedLocalRequests, []);
      results.push({ id, width, mode, initial, calculations, pageErrors: errors, failedLocalRequests,
        screenshot: signature(screenshot), sourcePack: signature(`research/line-pages/${id}.json`),
        component: signature(`components/line-pages/${id}.html`), fixture: signature(`previews/line-pages/${id}-${mode}.html`) });
      await page.close();
      console.log(`${id} ${mode} ${width}: ${calculations.length} strengths, ${initial.packageLinks.length} package links`);
    }
  }
  write(evidencePath, { auditedAt: new Date().toISOString(), passed: true, method: 'Local Playwright browser checks of generated production pages using the actual shared runtime and local manufacturer-image originals. No live site or account was opened.',
    viewportWidths: [390, 1440], runtimeEvidence: ['js/calculator-core.js', 'js/line-page-engine.js', 'js/affiliate-links.js', 'css/line-page-embed.css'].map(signature), results });
  const reviews = json('research/line-pages/review-status.json');
  for (const id of ids) {
    assert.equal(reviews[id].sourcePackSha256, signature(`research/line-pages/${id}.json`).sha256);
    const evidence = { proof: evidencePath, proofSha256: signature(evidencePath).sha256, surfaces: [mode === 'hosted' ? 'hosted-component' : 'native-import-fixture'], viewportWidths: [390, 1440] };
    if (mode === 'hosted') Object.assign(reviews[id], { status: 'audited-awaiting-bulk-release', browserAudit: true, browserEvidence: evidence });
    else reviews[id].importedBrowserEvidence = evidence;
  }
  write('research/line-pages/review-status.json', reviews);
} catch (error) {
  write(evidencePath, { auditedAt: new Date().toISOString(), passed: false, error: error.message, results });
  throw error;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
