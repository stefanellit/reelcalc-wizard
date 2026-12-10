import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const lines = json('data/lines.json');
const reels = json('data/reels.json');
const conventional = json('data/conventional-guide-reels.json');
const products = json('data/line-page-products.json');
const affiliateData = json('data/reel-affiliates.json');
const engine = read('js/line-page-engine.js');
const warning = "Hollow-core braid capacity is estimated using the manufacturer's published diameter. Actual capacity may vary with braid construction, spooling tension and compression. Confirm final spool fill before cutting line or purchasing bulk quantities.";
const hollow = lines.filter(line => line.construction === 'hollow-core');
const hollowFamilies = [...new Map(hollow.map(line => [line.brand + '|' + line.model, line])).values()];
const c16 = hollow.find(line => line.model === 'C16 Super Braid' && line.lb === 200);
const c16Heavy = hollow.find(line => line.model === 'C16 Super Braid' && line.lb === 300);
const mono = lines.find(line => line.id === 'maxima-ultragreen-monofilament-80');
const solid = lines.find(line => line.id === 'powerpro-spectra-braid-30');
const reel = conventional.find(item => item.id === 'shimano-tiagra-130a-ti130a');
const heldReel = conventional.find(item => item.id === 'shimano-tiagra-80wa-ti80wa');
const heldLine = lines.find(item => item.id === 'powerpro-spectra-braid-100');
assert(c16 && c16Heavy && mono && solid && reel, 'Required catalog fixtures are missing.');

function linePage(source = engine) {
  const context = vm.createContext({window: {}, URL, URLSearchParams, console,
    document: {baseURI: 'https://test.invalid/', querySelector: () => null}});
  for (const file of ['js/calculator-core.js', 'js/affiliate-links.js']) vm.runInContext(read(file), context);
  const marker = 'var ready = init();';
  assert.equal(source.split(marker).length, 2);
  const extra = source === engine ? ', isVerifiedHollowCore, hollowCoreWarningHtml, backingCandidates, closestProductLine, renderRecommendation, nearestAlternatives, renderDiameterIntelligence' : '';
  vm.runInContext(source.replace(marker,
    `var ready; global.testPage = {state, el, calculateSetup, backingLineOffer${extra}};`), context);
  context.window.ReelCalcLinePages.mount({dataset: {}});
  const api = context.window.testPage;
  Object.assign(api.state, {lines, reels, calibrationLines: lines, affiliateData});
  return {api, window: context.window};
}

const {api, window: runtime} = linePage();
const core = runtime.ReelCalcCore;
assert.equal(core.hollowCoreWarning(c16), warning);
assert.equal(core.hollowCoreWarning(solid), '');
for (const line of hollow) assert(api.isVerifiedHollowCore(line), line.id);
for (const published_diameter of [{inches: null, millimeters: '0.508'}, {inches: '.020', millimeters: null}]) {
  assert(api.isVerifiedHollowCore({...c16, published_diameter}), 'Printed units are not required when the normalized manufacturer diameter is usable.');
}
for (const patch of [{diameter_source: 'estimate'}, {product_source_url: ''}, {diameter_source_url: ''},
  {recommendation_eligible: true}, {calibration_eligible: true, reference_calibration_eligible: true},
  {dia_in: 0}, {type: 'Monofilament'}]) {
  assert.equal(api.isVerifiedHollowCore({...c16, ...patch}), false, JSON.stringify(patch));
}
assert(api.isVerifiedHollowCore({...c16, calibration_eligible: false, reference_calibration_eligible: undefined}));
assert(api.isVerifiedHollowCore({...c16, calibration_eligible: undefined, reference_calibration_eligible: false}));
const realWarning = core.hollowCoreWarning;
core.hollowCoreWarning = () => '<img src=x onerror="bad()"> & caution';
assert.match(api.hollowCoreWarningHtml(c16, 'main'), /&lt;img/);
assert(!api.hollowCoreWarningHtml(c16, 'main').includes('<img'));
core.hollowCoreWarning = realWarning;

// High-strength mono fixtures exercise the UI without inventing production specifications.
const heavyMono = [200, 300].map(lb => ({...mono, id: `test-mono-${lb}`, lb, dia_in: lb / 5000,
  dia_mm: lb / 5000 * 25.4, spool_sizes_yd: [600]}));
api.state.lines = [...lines, ...heavyMono];
for (const line of [c16, c16Heavy, solid, ...heavyMono]) {
  assert(api.backingCandidates().some(item => item.id === line.id), line.id);
}
for (const line of [...heavyMono, c16, c16Heavy]) {
  const capacity = core.calculateFullSpoolCapacity(reel, line, {lineCatalog: lines});
  const result = api.calculateSetup({reel, line, spoolYards: 600,
    workingYards: Math.min(capacity / 2, 100), backingLine: c16Heavy});
  assert(result.ok && result.backingYards > 0, line.id);
  assert.equal(result.fullCapacity, capacity);
  assert.equal(result.backingYards, core.calculateActualLineCalibratedBacking(
    reel, line, result.workingYards, c16Heavy, lines).backingYards);
  assert.equal(api.backingLineOffer(result), null, 'Hollow-core backing cannot auto-select a bulk package.');
}
let mixedHollowOfferChecks = 0;
for (const line of hollowFamilies) {
  const capacity = core.calculateFullSpoolCapacity(reel, line, {lineCatalog: lines});
  const result = api.calculateSetup({reel, line, spoolYards: line.spool_sizes_yd[0],
    workingYards: Math.min(capacity / 2, 100), backingLine: mono});
  assert(result.ok && result.backingYards > 0);
  assert.equal(api.backingLineOffer(result), null, 'Mono backing must not inherit a hollow capacity-derived purchase quantity.');
  mixedHollowOfferChecks++;
}
const explicitTopshot = api.calculateSetup({reel, line: mono, spoolYards: mono.spool_sizes_yd[0], workingYards: 50, backingLine: c16Heavy});
assert(explicitTopshot.ok && explicitTopshot.offer && explicitTopshot.backingYards > 0);
assert.equal(explicitTopshot.offer.suggestedSpoolYards, mono.spool_sizes_yd[0]);
assert.equal(api.backingLineOffer(explicitTopshot), null);
mixedHollowOfferChecks++;
let legacyBackingOffers = 0;
for (const line of lines.filter(item => item.source_scope_label && item.construction !== 'hollow-core')) {
  const offer = api.backingLineOffer({assessmentTone: 'success', needsBacking: true, backingLine: line, backingYards: 40});
  assert(offer, `Legacy backing offer missing: ${line.id}`);
  if (offer.matchType === 'generic_search') {
    assert(!offer.query.includes(line.source_scope_label), `Display scope leaked into shopping query: ${line.id}`);
    assert.equal(offer.suggestedSpoolYards, null);
  }
  legacyBackingOffers++;
}
let recommendationPool;
let recommendationCalls = 0;
runtime.ReelCalcRecommendations = {recommendSetups(options) {
  recommendationCalls++;
  recommendationPool = options.lines;
  return [{line: solid}];
}};
Object.assign(api.state, {selectedReel: reels[0], selectedLine: c16, productLines: hollow,
  product: {brand: c16.brand, model: c16.model}});
Object.assign(api.el, {recommendation: {}, fishingType: {value: 'offshore'}, priority: {value: 'capacity'}});
api.renderRecommendation();
assert(recommendationPool.length > 0 && recommendationPool.every(line => line.recommendation_eligible !== false));
assert.equal(api.closestProductLine(80), null, 'A solid-line recommendation must not map onto a hollow-core product.');
assert.match(api.el.recommendation.textContent, /not available/);
assert(api.nearestAlternatives(solid, 100).every(line => line.recommendation_eligible !== false));
api.state.selectedLine = {...solid, lb: c16.lb};
Object.assign(api.el, {diameterSummary: {}, alternatives: {}});
api.renderDiameterIntelligence();
assert(!api.el.diameterSummary.innerHTML.includes(c16.id));
assert(!api.el.alternatives.innerHTML.includes(c16.model));
api.state.selectedReel = reel;
api.renderRecommendation();
assert.equal(recommendationCalls, 1, 'Conventional reels must not enter automatic recommendations.');
assert.match(api.el.recommendation.textContent, /conventional reel/);

let shoppingHoldCases = 0;
for (const conventionalReel of conventional) {
  for (const line of lines.filter(item => item.brand === 'PowerPro' && item.model === 'Spectra')) {
    const risk = core.assessConventionalShoppingRisk(conventionalReel, line);
    if (!risk?.shoppingHold) continue;
    const options = {reel: conventionalReel, line, spoolYards: 600, workingYards: 100, backingLine: mono};
    const result = api.calculateSetup(options);
    assert(result.ok && result.shoppingRisk.shoppingHold, conventionalReel.id);
    assert.equal(result.offer, null);
    assert.equal(api.backingLineOffer(result), null);
    assert.equal(result.assessmentTone, 'warning');
    assert.equal(result.fullCapacity, core.calculateFullSpoolCapacity(conventionalReel, line, {lineCatalog: lines}));
    assert.equal(result.backingYards, core.calculateActualLineCalibratedBacking(conventionalReel, line, 100, mono, lines).backingYards);
    shoppingHoldCases++;
  }
}
assert(shoppingHoldCases >= 6);
const backingHold = api.calculateSetup({reel: heldReel, line: mono, spoolYards: 600, workingYards: 100, backingLine: heldLine});
assert(backingHold.shoppingRisk.shoppingHold && backingHold.offer === null);

const baselineSource = execFileSync('git', ['show', 'HEAD:js/line-page-engine.js'], {cwd: root, encoding: 'utf8'});
const baseline = linePage(baselineSource).api;
const legacyCases = [
  ['shimano-vanford-fa-2500hga-vf2500hga-691', 'powerpro-spectra-braid-10', 100],
  ['shimano-slx-a-150-6-3-rh-slx150a', 'seaguar-invizx-fluorocarbon-12', 75],
  ['shimano-slx-a-150-6-3-rh-slx150a', 'berkley-trilene-xl-monofilament-17', 50]
];
for (const [reelId, lineId, workingYards] of legacyCases) {
  const options = {reel: reels.find(item => item.id === reelId), line: lines.find(item => item.id === lineId),
    workingYards, spoolYards: 600, backingLine: mono};
  assert.equal(JSON.stringify(api.calculateSetup(options)), JSON.stringify(baseline.calculateSetup(options)), lineId);
}
const toolsContext = vm.createContext({window: {}, URL, URLSearchParams});
vm.runInContext(read('js/line-database-tools.js'), toolsContext);
const handoff = toolsContext.window.ReelCalcLineTools;
const routes = {homepage: 'https://test.invalid/home', wizard: 'https://test.invalid/wizard', pe: 'https://test.invalid/pe'};
function selectionSearch(line, metric = false) {
  const url = new URL(handoff.buildDestination(line, false, 'calculator', line, routes));
  if (metric) {
    url.searchParams.set('rcDiameterUnit', 'mm');
    url.searchParams.set('rcDiameter', String(line.dia_mm));
  }
  return url.search;
}

const excluded = {...c16, id: 'test-excluded-hollow'};
const unverified = {...c16, id: 'test-unverified-hollow', diameter_source_url: ''};
const unreviewed = {...solid, id: 'test-unreviewed-solid', brand: 'Unreviewed fixture', model: 'Unreviewed fixture'};
const fixtureLines = [...lines, ...heavyMono, excluded, unverified, unreviewed];
const fixtureProducts = {...products, products: {...products.products, 'test-hollow': {
  ...products.products['powerpro-spectra'], brand: c16.brand, model: c16.model, lineType: c16.type,
  slug: 'test-hollow', defaultLineId: c16.id, defaultSpoolYards: c16.spool_sizes_yd[0], defaultMode: 'backing',
  excludedLineIds: [excluded.id], exampleSetups: [{reelId: reel.id, lineId: c16.id, spoolYards: 600, workingYards: 100}]
}}};
fixtureProducts.products['powerpro-spectra'] = {...products.products['powerpro-spectra'],
  exampleSetups: [{reelId: heldReel.id, lineId: solid.id, spoolYards: 600, workingYards: 100}]};
const pageHtml = read('examples/line-pages/powerpro-spectra.html')
  .replace('data-product-id="powerpro-spectra"', 'data-product-id="test-hollow"');
const homeHtml = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<link rel="stylesheet" href="/css/homepage-calculator-v2.css"></head><body>' + read('components/homepage-calculator-v2.html') +
  '<script src="/js/calculator-core.js"></script><script src="/js/homepage-calculator-v2.js"></script>' +
  '<script src="/js/line-database-tools.js"></script></body></html>';
const peHtml = '<!doctype html><div class="calculator-container"><div class="calc-group"><h3>Line</h3>' +
  '<select id="workingPe"><option value="1">1</option><option value="1.5">1.5</option></select></div>' +
  '<select id="reelPe"><option value="2">2</option></select><input id="reelLength" value="100">' +
  '<input id="workingLength" value="100"><input id="backingDia" value="0.3"><input id="reelIPT" value="30">' +
  '<div id="output">Old result</div></div><script src="/js/calculator-core.js"></script>' +
  '<script src="/js/line-database-tools.js"></script>';
const content = new Map([
  ['/data/lines.json', JSON.stringify(fixtureLines)],
  ['/data/line-page-products.json', JSON.stringify(fixtureProducts)],
  ['/data/conventional-guide-reels.json', JSON.stringify([
    {...reels[0], model: 'Must not replace existing'}, ...conventional, {...reel, model: 'Must not replace first conventional'}
  ])],
  ['/examples/line-pages/test-hollow.html', pageHtml], ['/home', homeHtml], ['/pe', peHtml],
  ['/examples/line-pages/test-held.html', read('examples/line-pages/powerpro-spectra.html').replace('data-example-mode="capacity"', 'data-example-mode="plan"')],
  ['/home-manual', homeHtml.replace('<input id="mainDiameter"', '<input value="0.01" id="mainDiameter"')],
  ['/js/line-guide-links.js', '/* Optional guide links deliberately unavailable in this fixture. */']
]);
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + decodeURIComponent(pathname));
  let body = content.get(pathname);
  if (body === undefined && file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile()) body = fs.readFileSync(file);
  if (body === undefined) {response.writeHead(404); response.end(); return;}
  const type = pathname.endsWith('.json') ? 'application/json' : pathname.endsWith('.js') ? 'text/javascript'
    : pathname.endsWith('.css') ? 'text/css' : /\.png$/i.test(pathname) ? 'image/png' : /\.jpe?g$/i.test(pathname) ? 'image/jpeg' : 'text/html';
  response.writeHead(200, {'Content-Type': type});
  response.end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
const errors = [];
let browserChecks = 0;
try {
  const modulePath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
  const {chromium} = await import(pathToFileURL(modulePath).href);
  browser = await chromium.launch({headless: true,
    executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  for (const width of [1440, 390]) {
    const context = await browser.newContext({viewport: {width, height: 900}});
    await context.route('**/*', route => new URL(route.request().url()).origin === base
      ? route.continue() : route.fulfill({status: 200, body: ''}));
    await context.addInitScript(() => {
      window.testEvents = [];
      window.ReelCalcAnalytics = {track: (...event) => window.testEvents.push(event)};
      window.ReelCalcCapacityPages = {
        ready: Promise.resolve(), enabled: () => !!window.testHold,
        resolve: (surface, options) => window.testHold && options.capacityOnly ? {numeric_available: false, status: 'held'} : null,
        present: result => ({...result, title: 'Review hold', explanation: 'Capacity is under review.'}),
        html: () => '<p data-test-hold>Capacity is under review.</p>', assessment: () => null, record() {}
      };
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/examples/line-pages/test-hollow.html?' + new URLSearchParams({
      reel: reel.id, line: c16.id, backingLine: c16Heavy.id, mainYards: '100', mode: 'backing'
    }));
    await page.locator('[data-line-page-ready="true"]').waitFor();
    assert.equal(await page.locator('#rcReelSize').inputValue(), reel.id);
    assert.equal(await page.locator('[data-reel-type="conventional"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#rcBackingLb').inputValue(), c16Heavy.id);
    assert.equal(await page.locator('#rcSelectedLine [data-hollow-core-warning]').innerText(), warning);
    assert.equal(await page.locator('#rcBackingControls [data-hollow-core-warning]').innerText(), warning);
    const catalogState = await page.evaluate(() => ({
      lineIds: window.ReelCalcLinePage.state.lines.map(line => line.id),
      reels: window.ReelCalcLinePage.state.reels.map(reel => ({id: reel.id, model: reel.model})),
      calibrationCount: window.ReelCalcLinePage.state.calibrationLines.length
    }));
    assert(catalogState.lineIds.includes(c16.id));
    for (const id of [excluded.id, unverified.id, unreviewed.id, 'powerpro-spectra-braid-3']) assert(!catalogState.lineIds.includes(id), id);
    assert.equal(catalogState.reels.length, new Set(catalogState.reels.map(reel => reel.id)).size);
    assert.equal(catalogState.reels.find(item => item.id === reels[0].id).model, reels[0].model);
    assert.equal(catalogState.reels.find(item => item.id === reel.id).model, reel.model);
    assert.equal(catalogState.calibrationCount, fixtureLines.length);
    assert.equal(await page.locator('#rcResults #rcBackingAffiliateCta').count(), 0);
    assert.equal(await page.locator('#rcSpool').inputValue(), '', 'No default hollow-core bulk package.');
    assert.equal(await page.locator('#rcSelectedLineCta').count(), 0);
    assert.doesNotMatch(await page.locator('#rcSpool').innerText(), /undefined|NaN/);
    await page.locator('#rcSpool').selectOption('600');
    const offer = page.locator('#rcSelectedLineCta');
    assert.equal(new URL(await offer.getAttribute('href')).searchParams.get('tag'), 'reelcalc-20');
    await offer.evaluate(link => link.addEventListener('click', event => event.preventDefault()));
    await offer.dispatchEvent('click', {button: 1});
    assert(await page.evaluate(() => window.testEvents.some(event => event[0] === 'line_page_affiliate_click')));
    for (const line of hollowFamilies) {
      await page.locator('#rcBackingBrand').selectOption(line.brand);
      await page.locator('#rcBackingModel').selectOption(line.model);
      await page.locator('#rcBackingLb').selectOption(line.id);
      assert.equal(await page.locator('#rcBackingControls [data-hollow-core-warning]').innerText(), core.hollowCoreWarning(line));
      assert.equal(await page.evaluate(() => window.ReelCalcLinePage.state.lastResult.backingLine.id), line.id);
      assert.equal(await page.locator('#rcResults #rcBackingAffiliateCta').count(), 0);
      browserChecks += 3;
    }
    await page.locator('#rcBackingBrand').selectOption(mono.brand);
    await page.locator('#rcBackingModel').selectOption(mono.model);
    await page.locator('#rcBackingLb').selectOption(heavyMono[1].id);
    assert.equal(await page.locator('#rcBackingControls [data-hollow-core-warning]').count(), 0);
    assert(await page.evaluate(() => window.ReelCalcLinePage.state.lastResult.backingYards > 0));
    assert.equal(await page.locator('#rcBackingAffiliateCta').count(), 0, 'No capacity-derived mono backing offer under hollow mainline.');
    await page.locator('#rcBackingModeButton').click();
    await page.evaluate(() => {window.testHold = true;});
    await page.locator('#rcSpool').selectOption('1200');
    await page.locator('#rcCalculate').click();
    assert.equal(await page.locator('#rcResults [data-test-hold]').count(), 1);
    assert.equal(await page.locator('#rcResults [data-hollow-core-warning]').innerText(), warning);
    assert.equal(await page.locator('#rcResults a, #rcResults .rc-result-metric').count(), 0, 'Hold must not expose actions or numbers.');
    assert.equal(await page.evaluate(() => window.ReelCalcLinePage.state.lastResult), null);
    assert.equal(await page.locator('#rcSelectedLineCta').count(), 0, 'A sealed hold also suppresses the selector shopping link.');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Line page overflow at ${width}`);
    assert((await page.screenshot({fullPage: true})).length > 10000);
    browserChecks += 18;

    await page.goto(base + '/examples/line-pages/test-held.html?' + new URLSearchParams({
      reel: heldReel.id, line: heldLine.id, backingLine: mono.id, mainYards: '100', mode: 'backing'
    }));
    await page.locator('[data-line-page-ready="true"]').waitFor();
    const heldResult = await page.evaluate(() => window.ReelCalcLinePage.state.lastResult);
    assert(heldResult.shoppingRisk.shoppingHold && heldResult.offer === null);
    assert.equal(heldResult.fullCapacity, core.calculateFullSpoolCapacity(heldReel, heldLine, {lineCatalog: fixtureLines}));
    assert.equal(await page.locator('#rcResults [data-affiliate-line], #rcSelectedLineOffer [data-affiliate-line]').count(), 0);
    assert.match(await page.locator('#rcResults [data-conventional-shopping-warning]').innerText(), /This estimate may be too high/);
    assert.match(await page.locator('#rcSelectedLineOffer [data-conventional-shopping-warning]').innerText(), /shopping suggestions are paused/);
    const example = page.locator(`#rcExamples [data-plan-reel="${heldReel.id}"]`);
    assert.equal(await example.locator('.rc-example-capacity').count(), 1, 'Conventional examples are calculator-only even in a plan template.');
    assert.equal(await example.locator('[data-affiliate-line], .rc-plan-details').count(), 0);
    assert.equal(await example.locator('[data-example-line]').getAttribute('data-example-line'), heldLine.id);
    await page.locator('#rcStrength').selectOption(solid.id);
    assert.equal(await page.locator('#rcSelectedLineOffer [data-conventional-shopping-warning]').count(), 0);
    assert.equal(await page.locator('#rcSelectedLineCta').count(), 1);
    await page.locator('#rcStrength').selectOption(heldLine.id);
    await page.evaluate(() => {window.testHold = true;});
    await page.locator('#rcBackingModeButton').click();
    assert.equal(await page.locator('#rcResults [data-test-hold]').count(), 1);
    assert.equal(await page.locator('#rcResults [data-conventional-shopping-warning]').count(), 1);
    assert.equal(await page.locator('#rcResults [data-affiliate-line], #rcResults .rc-result-metric, #rcWizardCta').count(), 0);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    browserChecks += 13;

    await page.route('**/data/conventional-guide-reels.json?*', route => route.fulfill({status: 503, body: ''}));
    await page.goto(base + '/examples/line-pages/powerpro-spectra.html?' + new URLSearchParams({
      reel: legacyCases[0][0], line: solid.id, mode: 'capacity'
    }));
    await page.locator('[data-line-page-ready="true"]').waitFor();
    assert.equal(await page.locator('#rcReelSize').inputValue(), legacyCases[0][0]);
    assert.equal(await page.evaluate(() => window.ReelCalcLinePage.state.reels.length), new Set(reels.map(reel => reel.id)).size);
    await page.unroute('**/data/conventional-guide-reels.json?*');
    await page.locator('#rcReplacement').selectOption(c16.id);
    assert.equal(await page.locator('#rcSwitchResult [data-hollow-core-warning="comparison"]').innerText(), warning);
    await page.locator('#rcReplacement').selectOption('');
    assert.equal(await page.locator('#rcSwitchResult [data-hollow-core-warning]').count(), 0);
    browserChecks += 4;

    // The mono page uses the same reviewed families, with synthetic heavy strengths only in memory.
    await page.goto(base + '/examples/line-pages/maxima-ultragreen.html?' + new URLSearchParams({
      reel: reel.id, line: heavyMono[0].id, backingLine: c16Heavy.id, mainYards: '50', mode: 'backing'
    }));
    await page.locator('[data-line-page-ready="true"]').waitFor();
    assert.equal(await page.locator('#rcStrength').inputValue(), heavyMono[0].id);
    assert.equal(await page.locator('#rcSelectedLine [data-hollow-core-warning]').count(), 0);
    assert.equal(await page.locator('#rcResults [data-hollow-core-warning="backing"]').innerText(), warning);
    assert(await page.evaluate(() => window.ReelCalcLinePage.state.lastResult.backingYards > 0));
    await page.locator('#rcStrength').selectOption(heavyMono[1].id);
    assert(await page.evaluate(() => window.ReelCalcLinePage.state.lastResult.backingYards > 0));
    browserChecks += 5;

    for (const metric of [false, true]) {
      await page.goto(base + '/home' + selectionSearch(c16, metric));
      await page.locator('.rc-line-loaded [data-hollow-core-warning]').waitFor();
      assert.equal(await page.locator('.rc-line-loaded [data-hollow-core-warning]').innerText(), warning);
      await page.evaluate(() => {
        window.ReelCalcLineGuides = {showAfter: (anchor, line) => {window.testGuideLine = line?.id;}};
        document.dispatchEvent(new Event('reelcalc:line-guides-ready'));
      });
      assert.equal(await page.evaluate(() => window.testGuideLine), c16.id, 'Late guide links use the resolved catalog record.');
      assert.equal(await page.locator('#mainDiameter').inputValue(), String(metric ? c16.dia_mm : c16.dia_in));
      assert.equal(await page.locator('#lineSelect, #rcStrength').count(), 0, 'No new global picker.');
      await page.locator(`[data-unit="${metric ? 'standard' : 'metric'}"]`).click();
      assert.equal(await page.locator('.rc-line-loaded [data-hollow-core-warning]').innerText(), warning, 'Unit conversion retains the exact selection.');
      await page.locator('#monoCapacity').fill('800');
      assert.equal(await page.locator('.rc-line-loaded [data-hollow-core-warning]').count(), 1, 'Reel edits do not change the selected line.');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Homepage overflow at ${width}`);
      assert((await page.screenshot({fullPage: true})).length > 10000);
      await page.locator('#mainDiameter').fill('0.02');
      assert.equal(await page.locator('.rc-line-loaded').count(), 0, 'Manual edit clears the catalog warning and identity.');
      browserChecks += 8;
    }
    for (const mutation of ['diameter', 'id', 'name', 'urlClaim']) {
      const query = new URLSearchParams(selectionSearch(mutation === 'urlClaim' ? solid : c16));
      if (mutation === 'diameter') query.set('rcDiameter', '0.04');
      if (mutation === 'id') query.set('rcLineId', 'missing-id');
      if (mutation === 'name') query.set('rcLineName', 'C16 hollow-core URL claim');
      query.set('construction', 'hollow-core');
      query.set('rcHollowCore', 'true');
      await page.goto(base + '/home?' + query);
      await page.waitForLoadState('networkidle');
      assert.equal(await page.locator('[data-hollow-core-warning]').count(), 0, mutation);
      browserChecks++;
    }
    await page.goto(base + '/home' + selectionSearch(c16));
    await page.locator('[data-hollow-core-warning]').waitFor();
    await page.locator('#workingTypeSegment [data-line-type="mono"]').click();
    assert.equal(await page.locator('.rc-line-loaded').count(), 0);
    await page.goto(base + '/home-manual' + selectionSearch(c16));
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#mainDiameter').inputValue(), '0.01');
    assert.equal(await page.locator('.rc-line-loaded').count(), 0, 'An existing manual selection must not be replaced.');
    let releaseCatalog, catalogRequested;
    const pendingCatalog = new Promise(resolve => {releaseCatalog = resolve;});
    const requestStarted = new Promise(resolve => {catalogRequested = resolve;});
    await page.route('**/data/lines.json*', async route => {
      catalogRequested();
      await pendingCatalog;
      await route.continue();
    });
    await page.goto(base + '/home' + selectionSearch(c16), {waitUntil: 'domcontentloaded'});
    await requestStarted;
    await page.locator('#mainDiameter').fill('0.02');
    releaseCatalog();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('.rc-line-loaded, [data-hollow-core-warning]').count(), 0, 'A late catalog response must not restore a cleared warning.');
    await page.unroute('**/data/lines.json*');
    await page.goto(base + '/pe?' + new URLSearchParams({rcSource: 'pe_line_database', rcLineName: 'PE reference',
      rcLineType: 'braid', rcDiameterUnit: 'mm', rcDiameter: '0.205', rcPe: '1.5', rcLineNote: 'Reference estimate'}));
    await page.locator('.rc-line-loaded').waitFor();
    assert.equal(await page.locator('#workingPe').inputValue(), '1.5');
    assert.equal(await page.locator('#reelPe').inputValue(), '');
    assert.match(await page.locator('.rc-line-loaded').innerText(), /estimated PE diameter/);
    assert.equal(await page.locator('[data-hollow-core-warning]').count(), 0);
    await page.locator('#workingPe').selectOption('1');
    assert.equal(await page.locator('.rc-line-loaded').count(), 0);
    browserChecks += 9;
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
const report = {passed: true, legacyCalculations: legacyCases.length,
  verifiedHollowRecords: hollow.length, hollowFamilies: hollowFamilies.length, legacyBackingOffers,
  shoppingHoldCases, mixedHollowOfferChecks, browserChecks, viewports: [1440, 390],
  localOnly: true, screenshots: 'Checked in memory; no screenshot files written.'};
fs.writeFileSync(path.join(root, 'outputs/offshore-hollow-core-2026-12-10/line-page-support-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
