import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {root, json, loadCore} from '../offshore-hollow-core/common.mjs';
import {startServer, newContext, wizardFrame} from '../verify-conventional-batch2-browser.mjs';

const out = path.join(root, 'outputs/next-batch-2026-12-10');
const reelsOnly = process.argv.includes('--reels-only');
const skipReels = process.argv.includes('--skip-reels');
assert(!(reelsOnly && skipReels));
const oldReels = json('outputs/next-batch-2026-12-10/originals/data/reels.json');
const oldPages = json('outputs/next-batch-2026-12-10/originals/data/reel-pages.json');
const registry = json('data/reel-pages.json');
const reels = [...json('data/reels.json'), ...json('data/conventional-guide-reels.json')];
const lines = json('data/lines.json');
const products = json('data/line-page-products.json').products;
const lineManifest = json('research/next-batch-2026-12-10/lines-catalog-manifest.json');
const guideManifest = json('research/next-batch-2026-12-10/line-pages-manifest.json');
const pages = json('research/next-batch-2026-12-10/reels-pending-pages.json').pages;
const additions = reels.filter(reel => !oldReels.some(old => old.id === reel.id) && !json('data/conventional-guide-reels.json').some(old => old.id === reel.id));
assert.equal(pages.length, 30);
assert.equal(additions.length, 29);
const batch = {registry, entries: pages.map(page => ({page, reel: reels.find(reel => reel.id === page.reelId)})), lines};
const {ReelCalcCore: core} = loadCore();
const mono = lines.find(line => line.id === 'berkley-trilene-xl-monofilament-10');
const testedIds = new Set(lineManifest.families.flatMap(family => family.line_ids));
const testedLines = lines.filter(line => testedIds.has(line.id));
assert.equal(testedLines.length, 166);
const familySamples = lineManifest.families.map(family => lines.find(line => family.line_ids.includes(line.id)));
const report = {date: '2026-12-10', scope: reelsOnly ? 'reel pages' : skipReels ? 'line pages, Wizard, comparison and database' : 'complete batch', passed: false, viewports: [], errors: [], screenshots: [], noAdsOrRetailerClicks: true};
fs.mkdirSync(path.join(out, 'screenshots'), {recursive: true});
const {server, base} = await startServer(batch);
const {chromium} = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'));
let browser;
function save() { fs.writeFileSync(path.join(out, reelsOnly ? 'reels-browser-results.json' : 'browser-results.json'), JSON.stringify(report, null, 2) + '\n'); }
async function snapshot(page, name) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal page overflow: ' + page.url());
  const file = path.join(out, 'screenshots', name + '.png');
  const bytes = await page.screenshot({path: file, fullPage: true, animations: 'disabled'});
  assert(bytes.length > 10000);
  report.screenshots.push(path.relative(root, file).replaceAll('\\', '/'));
}
async function images(page, selector) {
  const result = await page.locator(selector).evaluateAll(async nodes => {
    const result = [];
    for (const node of nodes) {
      try { await node.decode(); } catch {}
      result.push({src: node.src, ok: node.naturalWidth > 0 && node.naturalHeight > 0, alt: node.alt});
    }
    return result;
  });
  assert(result.length && result.every(image => image.ok && image.alt), JSON.stringify(result));
}
async function offerCheck(page) {
  const offers = await page.locator('a[href*="amazon.com"]').evaluateAll(nodes => nodes.map(node => ({href: node.href, text: node.textContent, rel: node.rel})));
  for (const offer of offers) {
    const url = new URL(offer.href);
    assert.equal(url.searchParams.get('tag'), 'reelcalc-20', offer.href);
    assert.match(offer.rel, /sponsored|nofollow/, offer.href);
    if (url.pathname === '/s') assert.match(offer.text, /search/i, offer.text);
  }
  return offers.length;
}
async function pageLine(page, mount, role, line) {
  const choice = await page.evaluate(line => {
    const selector = window.ReelCalcLineSelector;
    const prepared = selector.prepareLines([line])[0];
    return {key: selector.productKey(prepared), material: prepared.material};
  }, line);
  await mount.locator(`[data-action="material"][data-line-role="${role}"][data-material="${choice.material}"]`).click();
  await mount.locator(`[data-role="${role}-product"]`).selectOption(choice.key);
  await mount.locator(`[data-role="${role}-strength"]`).selectOption(line.id);
}
async function wizardLine(frame, line, backing = false) {
  const prefix = backing ? 'backing' : 'line';
  await frame.locator(`#${prefix}Brand`).selectOption(line.brand);
  await frame.locator(`#${prefix}Model`).selectOption(line.model);
  await frame.locator(`#${prefix}Lb`).selectOption(String(line.lb));
  assert.equal(await frame.locator(`#${prefix}Lb option:checked`).innerText(), line.lb + ' lb');
  assert.equal(await frame.evaluate(backing => (backing ? getBackingLine() : getActiveMainLine())?.id, backing), line.id);
}
try {
  browser = await chromium.launch({headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  for (const width of [1440, 390]) {
    const run = {width, reelPages: [], linePages: [], wizard: {}, comparison: [], databaseFamilies: []};
    report.viewports.push(run);
    const {context, errors} = await newContext(browser, batch, base, width);
    // Only this local preview includes unpublished guides in the comparison registry.
    await context.route('**/data/reel-pages.json*', route => route.fulfill({contentType: 'application/json', body: JSON.stringify({...registry, pages: [...registry.pages, ...pages]})}));
    const page = await context.newPage();
    for (const [index, entry] of (skipReels ? [] : batch.entries).entries()) {
      assert.equal((await page.goto(base + '/generated' + entry.page.path + '-preview.html', {waitUntil: 'domcontentloaded'})).status(), 200);
      await page.locator('[data-reelcalc-ready="true"]').waitFor();
      const mount = page.locator('[data-reelcalc-calculator]');
      assert.equal(await mount.count(), 1);
      assert.equal(await mount.getAttribute('data-reel-id'), entry.reel.id);
      const canonical = page.locator('link[rel="canonical"]');
      if (await canonical.count()) assert.equal(await canonical.getAttribute('href'), registry.siteBaseUrl + entry.page.path);
      else assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex, nofollow');
      assert((await page.locator('h1').innerText()).includes(entry.reel.brand));
      await images(page, '.reelcalc-product-image');
      await mount.locator('[data-action="mode"][data-mode="capacity"]').click();
      await pageLine(page, mount, 'main', mono);
      await mount.locator('[data-action="calculate"]').click();
      let event = await page.evaluate(() => window.batch2Calculations.at(-1));
      const full = core.capacityBasisForActualLine(entry.reel, mono, lines).capacityYards;
      assert.equal(event?.reelId, entry.reel.id);
      assert(Math.abs(event.mainLineYards - full) <= 0.051, entry.reel.id);
      const backing = familySamples[index % familySamples.length];
      await mount.locator('[data-action="mode"][data-mode="backing"]').click();
      await pageLine(page, mount, 'backing', backing);
      const desired = Math.max(1, Math.floor(full * 0.4));
      await mount.locator('[data-role="main-yards"]').fill(String(desired));
      await mount.locator('[data-action="calculate"]').click();
      event = await page.evaluate(() => window.batch2Calculations.at(-1));
      const expected = core.calculateActualLineCalibratedBacking(entry.reel, mono, desired, backing, lines).backingYards;
      assert(Math.abs(event.backingYards - expected) <= 0.051, entry.reel.id + ' backing');
      if (backing.construction === 'hollow-core') assert.match((await mount.locator('[data-hollow-core-warning]').allTextContents()).join(' '), /Hollow-core braid capacity is estimated/);
      assert.equal(await page.locator('.sqs-add-to-cart-button, .product-quantity-input, .product-stock').count(), 0);
      const offers = await offerCheck(page);
      await snapshot(page, `reel-${entry.reel.id}-${width}`);
      run.reelPages.push({id: entry.reel.id, capacity: full, backing: expected, offers, passed: true});
      save();
    }
    if (reelsOnly) {
      report.errors.push(...errors);
      assert.deepEqual(errors, []);
      await context.close();
      save();
      console.log(`Passed ${width}px: ${run.reelPages.length} reel pages.`);
      continue;
    }
    for (const id of [...guideManifest.newGuideIds, ...guideManifest.existingGuideUpdates]) {
      const product = products[id];
      assert(product, id);
      assert.equal((await page.goto(`${base}/previews/line-pages/${id}-hosted.html`, {waitUntil: 'domcontentloaded'})).status(), 200);
      await page.locator('[data-line-page-ready="true"]').waitFor();
      await images(page, '.rc-line-page img');
      const family = lineManifest.families.find(family => family.page_id === id);
      const options = await page.locator('#rcStrength option').evaluateAll(nodes => nodes.map(node => node.value).filter(Boolean));
      for (const lineId of family.line_ids) assert(options.includes(lineId), id + ' missing ' + lineId);
      assert.equal(options.length, family.line_ids.length, id + ' unexpected strengths');
      for (const lineId of family.line_ids) {
        await page.locator('#rcStrength').selectOption(lineId);
        const actual = await page.evaluate(() => ({line: window.ReelCalcLinePage.state.selectedLine, result: window.ReelCalcLinePage.state.lastResult}));
        const line = lines.find(line => line.id === lineId);
        assert((await page.locator('#rcStrength option:checked').innerText()).startsWith(line.lb + ' lb'));
        assert.equal(actual.line.id, lineId);
        assert.equal(actual.line.dia_in, line.dia_in);
        if (actual.result?.ok) assert.equal(actual.result.fullCapacity, core.calculateFullSpoolCapacity(actual.result.reel, line, {lineCatalog: lines}));
        if (line.construction === 'hollow-core') assert.match(await page.locator('.rc-line-page').innerText(), /Hollow-core braid capacity is estimated/);
      }
      assert.equal(await page.locator('#host-header').count(), 1);
      assert.equal(await page.locator('#host-footer').count(), 1);
      assert.equal(await page.locator('.sqs-add-to-cart-button, .product-quantity-input, .product-stock').count(), 0);
      const offers = await offerCheck(page);
      await snapshot(page, `line-${id}-${width}`);
      run.linePages.push({id, strengths: options.length, offers, passed: true});
      save();
    }
    const reel = additions[0];
    const frame = await wizardFrame(page, base + '/reelcalc-wizard?' + new URLSearchParams({reel: reel.id, line: familySamples[0].id}));
    const ids = await frame.evaluate(() => ({reels: state.reels.map(row => row.id), lines: state.lines.map(row => row.id)}));
    assert.equal(ids.reels.length, new Set(ids.reels).size);
    assert.equal(ids.lines.length, new Set(ids.lines).size);
    for (const row of additions) assert(ids.reels.includes(row.id), row.id);
    for (const line of testedLines) assert(ids.lines.includes(line.id), line.id);
    for (const entry of batch.entries) {
      const category = /baitcast|casting/i.test(entry.reel.reel_type) ? 'baitcasting' : 'spinning';
      await frame.locator(`[data-reel-category="${category}"]`).click();
      await frame.locator('#reelBrand').selectOption(entry.reel.brand);
      await frame.locator('#reelModel').selectOption(entry.reel.model);
      await frame.locator('#reelSize').selectOption(entry.reel.id);
      assert.equal(await frame.evaluate(() => getActiveReel()?.id), entry.reel.id);
    }
    const selectedReel = batch.entries.at(-1).reel;
    for (const line of testedLines) {
      await wizardLine(frame, line);
      const capacity = await frame.evaluate(() => calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()));
      assert.equal(capacity, core.calculateFullSpoolCapacity(selectedReel, line, {lineCatalog: lines}));
      if (line.construction === 'hollow-core') {
        const warning = frame.locator('[data-hollow-core-warning="main"]');
        assert(await warning.isVisible());
        assert.match(await warning.innerText(), /Hollow-core braid capacity is estimated/);
      }
    }
    await wizardLine(frame, mono);
    await frame.locator('[data-backing="yes"]').click();
    const backingSamples = familySamples.filter(line => /braid|mono/i.test(line.type));
    for (const line of backingSamples) {
      await wizardLine(frame, line, true);
      const full = core.calculateFullSpoolCapacity(selectedReel, mono, {lineCatalog: lines});
      const desired = Math.max(1, Math.floor(full * 0.4));
      await frame.locator('#mainLineYards').fill(String(desired));
      await frame.locator('#mainLineYards').dispatchEvent('change');
      const result = await frame.evaluate(() => calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards, getBackingLine(), state.lines).backingYards);
      assert.equal(result, core.calculateActualLineCalibratedBacking(selectedReel, mono, desired, line, lines).backingYards);
      if (line.construction === 'hollow-core') {
        const warning = frame.locator('[data-hollow-core-warning="backing"]');
        assert(await warning.isVisible());
        assert.match(await warning.innerText(), /Hollow-core braid capacity is estimated/);
      }
    }
    const before = await frame.evaluate(() => ({main: getActiveMainLine().dia_in, backing: getBackingLine().dia_in, capacity: calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine())}));
    await frame.locator('[data-unit="metric"]').click();
    await frame.locator('[data-unit="standard"]').click();
    assert.deepEqual(await frame.evaluate(() => ({main: getActiveMainLine().dia_in, backing: getBackingLine().dia_in, capacity: calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine())})), before);
    assert(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const navigation = await frame.locator('.site-footer .quick-links a,.brand-link').evaluateAll(nodes => nodes.map(node => ({href: node.href, target: node.target})));
    assert.equal(navigation.length, 4);
    assert(navigation.every(link => link.target === '_top'));
    await snapshot(page, `wizard-expanded-${width}`);
    run.wizard = {passed: true, reelSelections: batch.entries.length, mainlineSelections: testedLines.length, backingFamilies: backingSamples.length, unitRoundtrip: true, navigation};
    save();
    for (const line of familySamples) {
      await page.goto(base + '/examples/reel-comparison.html?' + new URLSearchParams({reel1: additions[0].id, reel2: additions.at(-1).id, mainLine: line.id, backing: 'off'}));
      await page.locator('.rc-fit-primary').first().waitFor();
      const text = await page.locator('.rc-fit-primary').first().innerText();
      const shown = Number(text.replaceAll(',', '').match(/[\d.]+/)?.[0]);
      const expected = Math.round(core.calculateFullSpoolCapacity(additions[0], line, {lineCatalog: lines}));
      assert.equal(shown, expected, line.id + ': ' + text);
      run.comparison.push({lineId: line.id, shown, passed: true});
    }
    await snapshot(page, `comparison-${width}`);
    await page.goto(base + '/examples/line-database.html');
    await page.locator('#reelcalc-line-database tr.rcdb-data-row').first().waitFor();
    for (const family of lineManifest.families) {
      await page.locator('#lineSearch').fill(family.brand + ' ' + family.model);
      const count = await page.locator('#reelcalc-line-database tr.rcdb-data-row:visible').count();
      assert(count >= family.line_ids.length, family.page_id + ' missing database rows');
      run.databaseFamilies.push({id: family.page_id, rows: count});
    }
    await snapshot(page, `database-${width}`);
    report.errors.push(...errors);
    assert.deepEqual(errors, []);
    await context.close();
    save();
    console.log(`Passed ${width}px: ${run.reelPages.length} reel pages, ${run.linePages.length} line pages, ${testedLines.length} Wizard strengths.`);
  }
  report.passed = true;
} catch (error) {
  report.failure = {message: error.message, stack: error.stack};
  throw error;
} finally {
  save();
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
