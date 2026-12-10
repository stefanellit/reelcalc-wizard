import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, ids, json } from './prepare-publication.mjs';
import { newContext } from '../verify-conventional-batch2-browser.mjs';

const mode = process.argv[2];
assert(['pages', 'directories'].includes(mode));
const output = 'outputs/offshore-hollow-core-2026-12-10/post-import';
const products = json('data/line-page-products.json').products;
const registry = Object.values(json('data/line-page-imports.json').pages);
const report = { observedAt: new Date().toISOString(), mode, pages: [], directories: [], errors: [], loadedAssets: [],
  method: 'Anonymous actual reelcalc.com pages with unmodified production assets; only ads/analytics and non-GET requests blocked.',
  physicalIPhoneSafariTested: false, noRetailerClicks: true, noTestVotes: true };
const modulePath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const { chromium } = await import(pathToFileURL(modulePath).href);
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
fs.mkdirSync(path.join(root, output, 'screenshots'), { recursive: true });
async function screenshot(page, file, fullPage = false) {
  await page.screenshot({ path: path.join(root, output, 'screenshots', file), fullPage, animations: 'disabled' });
  return output + '/screenshots/' + file;
}
try {
  for (const width of [1440, 390]) {
    const { context, errors, responses } = await newContext(browser, { registry: json('data/reel-pages.json'), entries: [] }, '', width, true);
    try {
      const page = await context.newPage();
      if (mode === 'pages') {
        for (const id of ids) {
          const entry = registry.find(item => item.id === id), product = products[id];
          const packet = json(`research/line-pages/${id}.json`);
          const response = await page.goto(entry.url, { waitUntil: 'domcontentloaded' });
          assert.equal(response.status(), 200);
          assert(!/noindex/i.test(response.headers()['x-robots-tag'] || ''));
          await page.locator('[data-line-page-ready="true"]').waitFor();
          await page.waitForFunction(() => {
            const image = document.querySelector('.rc-product-figure img');
            return image?.complete && image.naturalWidth > 0;
          });
          const initial = await page.evaluate(() => {
            const state = window.ReelCalcLinePage.state;
            const visible = node => node.getBoundingClientRect().height > 0 && getComputedStyle(node).display !== 'none' && getComputedStyle(node).visibility !== 'hidden';
            return { h1: [...document.querySelectorAll('h1')].filter(visible).map(node => node.textContent.trim()),
              title: document.title, canonical: [...document.querySelectorAll('link[rel="canonical"]')].map(node => node.href),
              robots: [...document.querySelectorAll('meta[name="robots"],meta[name="googlebot"]')].map(node => node.content),
              productIds: state.productLines.map(row => row.id), selectedPackageYards: state.selectedSpoolYards,
              initialOfferCount: document.querySelectorAll('#rcSelectedLineOffer a').length, defaultReelType: state.reelType,
              warning: document.querySelector('[data-hollow-core-warning="main"]')?.textContent,
              image: document.querySelector('.rc-product-figure img').src,
              packageLinks: [...document.querySelectorAll('#verified-packages a[rel~="sponsored"]')].map(node => node.href),
              rawChart: [...document.querySelectorAll('[data-chart-line]')].map(row => ({ id: row.dataset.chartLine, cells: [...row.querySelectorAll('td')].map(node => node.textContent) })),
              commerceVisible: [...document.querySelectorAll('.product-price,.ProductItem-product-price,.product-add-to-cart,.sqs-add-to-cart-button-wrapper,.product-quantity-input')].some(visible),
              productSchema: [...document.querySelectorAll('script[type="application/ld+json"]')].some(node => /"@type"\s*:\s*"Product"/.test(node.textContent)),
              overflow: document.documentElement.scrollWidth > innerWidth + 1 };
          });
          assert.deepEqual(initial.h1, [product.h1]);
          assert.equal(initial.title, product.seoTitle);
          assert(initial.canonical.length && initial.canonical.every(url => url === entry.url));
          assert(!initial.robots.some(value => /noindex/i.test(value)));
          assert.deepEqual(initial.productIds, product.offshore.verifiedLineIds);
          assert.equal(initial.selectedPackageYards, 0);
          assert.equal(initial.initialOfferCount, 0);
          assert.equal(initial.defaultReelType, 'conventional');
          assert(initial.warning.includes('Confirm final spool fill'));
          assert(!initial.commerceVisible && !initial.productSchema && !initial.overflow);
          assert.deepEqual(initial.packageLinks, packet.affiliateSearches.map(item => item.url));
          for (const row of packet.verifiedRows) {
            const chart = initial.rawChart.find(item => item.id === row.id);
            assert.equal(chart.cells[0], row.published_diameter.inches ?? `${row.dia_in} (converted)`);
            assert.equal(chart.cells[1], row.published_diameter.millimeters ?? `${row.dia_mm} (converted)`);
          }
          const topScreenshot = await screenshot(page, `${id}-${width}-top.png`);
          await page.locator('#verified-packages summary').first().click();
          assert(await page.locator('#verified-packages details').first().evaluate(node => node.open));
          const reel = await page.evaluate(() => window.ReelCalcLinePage.state.reels.find(row => row.id === 'shimano-tiagra-50wa-ti50wa'));
          await page.locator('#rcReelBrand').selectOption(reel.brand);
          await page.locator('#rcReelModel').selectOption(reel.model);
          await page.locator('#rcReelSize').selectOption(reel.id);
          const calculations = [];
          for (const row of packet.verifiedRows) {
            await page.locator('#rcStrength').selectOption(row.id);
            assert.deepEqual(await page.locator('#rcSpool option').evaluateAll(nodes => nodes.map(node => Number(node.value)).filter(value => value > 0)), row.spool_sizes_yd);
            await page.locator('#rcSpool').selectOption(String(row.spool_sizes_yd[0]));
            await page.locator('#rcCalculate').click();
            const result = await page.evaluate(() => {
              const state = window.ReelCalcLinePage.state;
              return { id: state.selectedLine.id, diameter: state.selectedLine.dia_in, ok: state.lastResult?.ok,
                capacity: state.lastResult?.fullCapacity,
                expected: window.ReelCalcCore.calculateFullSpoolCapacity(state.selectedReel, state.selectedLine, { lineCatalog: state.calibrationLines }),
                warning: document.querySelector('#rcResults [data-hollow-core-warning="main"]')?.textContent,
                overflow: document.documentElement.scrollWidth > innerWidth + 1 };
            });
            assert.equal(result.id, row.id);
            assert.equal(result.diameter, row.dia_in);
            assert(result.ok && result.capacity > 0);
            assert.equal(result.capacity, result.expected);
            assert(result.warning.includes('Confirm final spool fill') && !result.overflow);
            calculations.push(result);
          }
          await page.locator('#rcResults').scrollIntoViewIfNeeded();
          const resultsScreenshot = await screenshot(page, `${id}-${width}-results.png`);
          report.pages.push({ id, url: entry.url, width, status: response.status(), initial, calculations, topScreenshot, resultsScreenshot });
          console.log(`${id} ${width}: public, correct metadata, ${calculations.length} strengths, no visible commerce controls`);
        }
      } else {
        const expected = registry.filter(entry => json('data/line-page-release.json').publishedProducts.includes(entry.id)).map(entry => entry.url).sort();
        assert.equal((await page.goto('https://www.reelcalc.com/fishing-line-setup-guides', { waitUntil: 'domcontentloaded' })).status(), 200);
        await page.locator('#rc-hub-lines-search').waitFor();
        const actual = await page.locator('#reelcalc-line-guide-directory a[href*="/lines/p/"]').evaluateAll(nodes => nodes.map(node => node.href).sort());
        assert.deepEqual(actual, expected, 'All 142 published line guide links must appear exactly once');
        const brands = await page.locator('#reelcalc-line-guide-directory .rc-hub-brand-name').allTextContents();
        assert.deepEqual(brands, [...brands].sort(new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare));
        const reelsBefore = await page.locator('#reelcalc-reel-guide-directory a[data-reel-id]').count();
        const searches = [];
        for (const id of ids) {
          const entry = registry.find(item => item.id === id);
          await page.locator('#rc-hub-lines-search').fill(entry.title);
          const links = page.locator('#reelcalc-line-guide-directory .rc-hub-family:not([hidden]) li:not([hidden]) a');
          assert.equal(await links.count(), 1, id + ' exact search');
          assert.equal(await links.first().getAttribute('href'), entry.url);
          assert(await links.first().isVisible());
          searches.push({ id, matched: 1 });
        }
        assert.equal(await page.locator('#reelcalc-reel-guide-directory a[data-reel-id]').count(), reelsBefore);
        await page.locator('#rc-hub-lines-search').scrollIntoViewIfNeeded();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        const hubScreenshot = await screenshot(page, `setup-hub-${width}.png`);
        await page.locator('#rc-hub-lines-search').fill('');
        const collectionResponse = await page.goto('https://www.reelcalc.com/lines', { waitUntil: 'domcontentloaded' });
        assert.equal(collectionResponse.status(), 200);
        await page.locator('.reelcalc-collection-directory-link').waitFor();
        assert.equal(await page.locator('.reelcalc-collection-directory-link').getAttribute('href'), '/fishing-line-setup-guides#reelcalc-line-guide-directory');
        const collectionLinks = await page.locator('a[href*="/lines/p/"]').evaluateAll(nodes => [...new Set(nodes.map(node => new URL(node.href).pathname))]);
        for (const id of ids) assert(collectionLinks.includes(new URL(registry.find(entry => entry.id === id).url).pathname), id + ' missing from native line collection');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        report.directories.push({ width, hubLineLinks: actual.length, reelLinksRetained: reelsBefore, alphabeticalBrands: true, searches,
          hubScreenshot, nativeLineCollectionIncludesAllSix: true, collectionScreenshot: await screenshot(page, `line-directory-${width}.png`) });
        console.log(`${width}: all 142 hub links, six exact searches and native collection links passed`);
      }
      await page.close();
      assert.deepEqual(errors, []);
    } finally {
      report.errors.push(...errors);
      report.loadedAssets.push(...responses);
      await context.close();
    }
  }
  if (mode === 'directories') {
    const response = await fetch('https://www.reelcalc.com/sitemap.xml', { cache: 'no-cache' });
    assert.equal(response.status, 200);
    const xml = await response.text();
    report.sitemap = ids.map(id => {
      const url = registry.find(entry => entry.id === id).url;
      assert(xml.includes('<loc>' + url + '</loc>'), 'Missing sitemap URL: ' + url);
      return { id, url, present: true };
    });
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = error.stack;
  throw error;
} finally {
  report.loadedAssets = [...new Set(report.loadedAssets)];
  fs.writeFileSync(path.join(root, output, `live-${mode}.json`), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
