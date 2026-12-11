import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {root, json} from '../offshore-hollow-core/common.mjs';
import {startServer, newContext} from '../verify-conventional-batch2-browser.mjs';

const output = 'outputs/next-batch-2026-12-10';
const registry = json('data/reel-pages.json');
const pending = json('research/next-batch-2026-12-10/reels-pending-pages.json').pages;
const guideManifest = json('research/next-batch-2026-12-10/line-pages-manifest.json');
const products = json('data/line-page-products.json').products;
const matrix = json(output + '/reels-csv-matrix.json');
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const previews = [];
for (const values of matrix.slice(1)) {
  const row = Object.fromEntries(matrix[0].map((key, i) => [key, values[i]]));
  const slug = row['Product URL'];
  const canonical = registry.siteBaseUrl + '/reel-pages/p/' + slug;
  const file = output + '/native/' + slug + '.html';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(row.Title)}</title><link rel="canonical" href="${canonical}"><style>body{margin:0;font:16px Georgia;background:#f4f4f4}header,footer{padding:20px}main{max-width:1120px;margin:auto;background:white}.product-content-wrapper{display:flex}.product-gallery{width:50%;min-height:400px;background:#fee}.product-meta{width:50%;padding:24px}.hidden-up-md{display:none}@media(max-width:720px){.hidden-up-md{display:block}.hidden-down-md{display:none}}</style><script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'Product',name:row.Title,offers:{'@type':'Offer',price:0}})}</script><script src="../../../js/squarespace-reel-page-loader.js" data-asset-base="../../../" data-page-slug="${slug}" defer></script></head><body><header id="host-header">ReelCalc</header><main class="product-detail tag-reelcalc-reel-guide"><div data-product-detail-layout="simple"><div class="product-content-wrapper"><div class="product-gallery">Product gallery</div><div class="product-meta"><h1 class="product-title">${escape(row.Title)}</h1><div class="product-price">$0.00</div><div class="product-description hidden-down-md">${row.Description}</div><div class="product-add-to-cart"><button>Add to cart</button></div><div class="product-description hidden-up-md">${row.Description}</div></div></div></div></main><footer id="host-footer">ReelCalc</footer></body></html>`;
  fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
  fs.writeFileSync(path.join(root, file), html);
  previews.push({kind: 'reel', id: slug, file, canonical});
}
for (const id of guideManifest.newGuideIds) previews.push({kind: 'line', id, file: 'previews/line-pages/' + id + '-imported.html', canonical: registry.siteBaseUrl + '/lines/p/' + products[id].slug});
assert.equal(previews.length, 53);
for (const row of previews) assert(fs.existsSync(path.join(root, row.file)), row.file);
const batch = {registry, entries: pending.map(page => ({page}))};
const {server, base} = await startServer(batch);
const {chromium} = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'));
const report = {date: '2026-12-10', passed: false, fixture: 'Squarespace native import layout with duplicate responsive descriptions and commerce placeholders', runs: []};
let browser;
try {
  browser = await chromium.launch({headless:true, executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  for (const width of [1440,390]) {
    const {context, errors} = await newContext(browser, batch, base, width);
    const page = await context.newPage();
    for (const row of previews) {
      await page.goto(base + '/' + row.file, {waitUntil:'domcontentloaded'});
      await page.locator(row.kind === 'reel' ? '[data-reelcalc-ready="true"]:visible' : '[data-line-page-ready="true"]:visible').waitFor();
      assert.equal(await page.locator(row.kind === 'reel' ? '[data-reelcalc-calculator]:visible' : '[data-line-page-ready="true"]:visible').count(), 1, row.id);
      assert.equal(await page.locator('#host-header').count(), 1);
      assert.equal(await page.locator('#host-footer').count(), 1);
      assert.equal(await page.locator('link[rel="canonical"]').count(), 1);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), row.canonical);
      assert.equal(await page.locator('.product-price:visible, .product-add-to-cart:visible, .product-gallery:visible, .product-stock:visible').count(), 0, row.id + ' commerce UI');
      assert.doesNotMatch(await page.locator('body').innerText(), /\$0\.00|\bAdd to cart\b/);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), row.id + ' overflow');
      const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
      assert(schemas.every(raw => !/"@type"\s*:\s*"Offer"/.test(raw)), row.id + ' product price schema');
      report.runs.push({width, id:row.id, kind:row.kind, passed:true});
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Passed ' + width + 'px native import fixtures: ' + previews.length);
  }
  report.passed=true;
} catch(error) {report.failure={message:error.message,stack:error.stack};throw error;}
finally {
  fs.writeFileSync(path.join(root,output,'native-preview-results.json'),JSON.stringify(report,null,2)+'\n');
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
