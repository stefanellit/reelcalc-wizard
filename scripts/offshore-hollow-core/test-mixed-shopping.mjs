import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {startServer, newContext} from '../verify-conventional-batch2-browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const lines = json('data/lines.json');
const reels = json('data/conventional-guide-reels.json');
const affiliateData = json('data/reel-affiliates.json');
const line = id => {
  const found = lines.find(item => item.id === id);
  assert(found, id);
  return found;
};
const reel = reels.find(item => item.id === 'shimano-tiagra-130a-ti130a');
const mono = line('maxima-ultragreen-monofilament-80');
const hollow = line('seaguar-threadlock-braid-50');
const solid = line('powerpro-spectra-braid-80');
const held = line('powerpro-spectra-braid-150');
assert(reel);
const plain = value => JSON.parse(JSON.stringify(value));
const countHolds = html => (html.match(/data-conventional-shopping-hold/g) || []).length;
const formatted = value => value.toLocaleString('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 1});

const context = vm.createContext({window: {}, document: {addEventListener() {}}, console, URL, URLSearchParams});
for (const file of ['js/calculator-core.js', 'js/recommendation-engine.js', 'js/affiliate-links.js', 'js/line-sources.js', 'js/wizard.js']) {
  vm.runInContext(read(file), context, {filename: file});
}
context.catalog = lines;
context.affiliateData = affiliateData;
vm.runInContext(`
  const initialState = Object.assign({}, state);
  el.capacityResult = {innerHTML:'', textContent:'', className:''};
  el.backingResult = {innerHTML:'', textContent:'', className:''};
  el.mainLineSlider = {max:'', value:''};
  el.mainLineYards = {value:''};
  document.activeElement = el.mainLineYards;
  let offerCalls = 0;
  const buildOffer = window.ReelCalcAffiliateLinks.buildRecommendedLineOffer;
  window.ReelCalcAffiliateLinks.buildRecommendedLineOffer = options => { offerCalls++; return buildOffer(options); };
`, context);
const core = context.window.ReelCalcCore;
const affiliates = context.window.ReelCalcAffiliateLinks;

function wizard(scenario) {
  context.scenario = scenario;
  return plain(vm.runInContext(`
    Object.assign(state, initialState, {lines:catalog, affiliateData, path:'exact', reelCategory:'conventional',
      backingMode:'yes', desiredMainYards:200}, scenario);
    offerCalls = 0;
    for (const node of [el.capacityResult, el.backingResult]) { node.innerHTML = ''; node.textContent = ''; }
    renderCapacityResult();
    renderBackingResult();
    ({capacityHtml:el.capacityResult.innerHTML, backingHtml:el.backingResult.innerHTML, offerCalls,
      capacity:calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()),
      backing:calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards,
        getBackingLine(), state.lines),
      risk:conventionalShoppingRisk(getActiveReel(), getActiveMainLine(), getBackingLine())});
  `, context));
}

const scenarios = [
  {name: 'hollow main / mono backing', main: hollow, backing: mono, roles: [], hold: false},
  {name: 'explicit mono topshot / hollow backing', main: mono, backing: hollow, roles: ['main'], hold: false},
  {name: 'mono topshot / held backing', main: mono, backing: held, roles: [], hold: true},
  {name: 'held main / mono backing', main: held, backing: mono, roles: [], hold: true},
  {name: 'same held line in both roles', main: held, backing: held, roles: [], hold: true},
  {name: 'ordinary mono / solid backing', main: mono, backing: solid, roles: ['main', 'backing'], hold: false}
];
let unitChecks = 0;
for (const scenario of scenarios) {
  const result = wizard({selectedReel: reel, selectedLine: scenario.main, backingLine: scenario.backing});
  const expected = core.calculateActualLineCalibratedBacking(reel, scenario.main, 200, scenario.backing, lines);
  assert.deepEqual(result.backing, plain(expected), scenario.name);
  assert.equal(result.capacity, core.calculateFullSpoolCapacity(reel, scenario.main, {lineCatalog: lines}));
  assert(result.backingHtml.includes(formatted(expected.backingYards)), scenario.name + ': numeric output');
  assert.equal(countHolds(result.capacityHtml + result.backingHtml), Number(scenario.hold), scenario.name);
  assert.equal(result.offerCalls, Number(!scenario.hold), scenario.name);
  assert.equal(result.capacityHtml.includes('data-line-affiliate-link'), scenario.roles.includes('main'), scenario.name);
  unitChecks++;
}

const holdPairs = reels.flatMap(selectedReel => lines.filter(selectedLine =>
  core.assessConventionalShoppingRisk(selectedReel, selectedLine)?.shoppingHold
).map(selectedLine => ({selectedReel, selectedLine})));
assert.equal(holdPairs.length, 6, 'Expected the six existing conventional holds.');
for (const pair of holdPairs) {
  for (const role of ['main', 'backing', 'both']) for (const backingMode of ['yes', 'none']) {
    const main = role === 'backing' ? mono : pair.selectedLine;
    const backing = role === 'main' ? mono : pair.selectedLine;
    const desiredMainYards = Math.min(100, core.calculateFullSpoolCapacity(pair.selectedReel, main, {lineCatalog: lines}) / 4);
    const result = wizard({...pair, selectedLine: main, backingLine: backing, backingMode, desiredMainYards});
    const expectedHold = role !== 'backing' || backingMode === 'yes';
    const html = result.capacityHtml + result.backingHtml;
    assert.equal(countHolds(html), Number(expectedHold), pair.selectedReel.id + '/' + role + '/' + backingMode);
    if (expectedHold) {
      const risk = core.assessConventionalShoppingRisk(pair.selectedReel, pair.selectedLine);
      assert(html.includes(risk.shoppingMessage));
      assert(html.includes(risk.sourceUrl));
      assert.equal(result.offerCalls, 0);
      assert(!html.includes('data-line-affiliate-link'));
    }
    unitChecks++;
  }
}

// Source/manual exclusions apply to their own role, not to the other selected line.
const base = {selectedReel: reel, selectedLine: mono, backingLine: held};
for (const patch of [
  {useManualLine: true, manualLine: {...mono, id: 'manual-line'}},
  {lineSource: 'line_laboratory', selectedLine: {...mono, diameter_source: 'line_laboratory', original_name: 'Test mono', rated_strength: {label: '80 lb'}}}
]) {
  const result = wizard({...base, ...patch});
  assert.equal(countHolds(result.capacityHtml + result.backingHtml), 1);
  assert.equal(result.offerCalls, 0);
  unitChecks++;
}
for (const patch of [
  {useManualBacking: true, manualBacking: {...held, id: 'manual-backing'}},
  {backingSource: 'line_laboratory', backingLine: {...held, diameter_source: 'line_laboratory', original_name: 'Test braid', rated_strength: {label: '150 lb'}}},
  {backingSource: 'unavailable'},
  {useManualReel: true, manualReel: {...reel, id: 'manual-reel'}}
]) {
  const result = wizard({...base, ...patch});
  assert.equal(countHolds(result.capacityHtml + result.backingHtml), 0);
  unitChecks++;
}

context.window.ReelCalcCapacityPages = {
  resolve: () => ({capacity_yards: 1000}), present: () => ({numeric_available: true, affiliate_capacity_eligible: true}),
  html: () => '<section>Resolved capacity</section>', record() {}
};
const resolved = wizard({selectedReel: reel, selectedLine: held, backingMode: 'none'});
assert.equal(countHolds(resolved.capacityHtml + resolved.backingHtml), 1);
assert.equal(resolved.offerCalls, 0);
delete context.window.ReelCalcCapacityPages;
unitChecks++;

let explicitPackages = 0;
for (const selectedLine of lines.filter(item => item.construction === 'hollow-core')) {
  assert.equal(affiliates.buildRecommendedLineOffer({affiliateData, line: selectedLine, requiredYards: 200}), null);
  assert.equal(affiliates.buildRecommendedLineOffer({affiliateData, line: selectedLine, spoolYards: 12345}), null);
  for (const spoolYards of selectedLine.spool_sizes_yd) {
    const offer = affiliates.buildRecommendedLineOffer({affiliateData, line: selectedLine, spoolYards});
    assert(offer, selectedLine.id);
    assert.equal(offer.suggestedSpoolYards, spoolYards);
    assert.equal(new URL(offer.url).searchParams.get('tag'), affiliateData.retailers.amazon.affiliateTag);
    assert(offer.disclosure.includes(affiliateData.genericDisclosure));
    explicitPackages++;
  }
}
console.log(`PASS: ${unitChecks} mixed-role/source/mode checks and ${explicitPackages} explicit verified packages.`);

if (!process.argv.includes('--unit-only')) await browserChecks();

async function browserChecks() {
  const registry = json('data/reel-pages.json');
  const batch = {registry, entries: []};
  const {server, base: origin} = await startServer(batch);
  let browser;
  let checks = 0;
  try {
    const modulePath = process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
    const {chromium} = await import(pathToFileURL(modulePath).href);
    browser = await chromium.launch({headless: true,
      executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
    for (const width of [1440, 390]) {
      const fixture = await newContext(browser, batch, origin, width, false);
      const {context: browserContext, errors} = fixture;
      try {
        await browserContext.route(origin + '/qa/mixed-shopping', route => route.fulfill({contentType: 'text/html', body:
          '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
          `<div data-reelcalc-calculator data-reel-id="${reel.id}"></div><script src="/js/reel-page-calculator.js"></script>`}));
        const page = await browserContext.newPage();
        await page.goto(origin + '/qa/mixed-shopping');
        await page.locator('[data-reelcalc-ready="true"]').waitFor();
        const mount = page.locator('[data-reelcalc-calculator]');
        await mount.locator('[data-action="mode"][data-mode="backing"]').click();
        for (const scenario of scenarios) {
          await selectReelLine(page, mount, 'main', scenario.main);
          await selectReelLine(page, mount, 'backing', scenario.backing);
          await mount.locator('[data-role="main-yards"]').fill('200');
          await mount.locator('[data-action="calculate"]').click();
          assert.equal(await mount.locator('[data-conventional-shopping-hold]').count(), Number(scenario.hold));
          const links = await offers(mount, 'a[data-affiliate-role]');
          assert.deepEqual(links.map(link => link.role), scenario.roles, scenario.name);
          await checkOffers(links, mount);
          if (scenario.main === mono && scenario.backing === hollow) assert.equal(links[0].yards, 200);
          const expected = core.calculateActualLineCalibratedBacking(reel, scenario.main, 200, scenario.backing, lines);
          const event = await page.evaluate(() => window.batch2Calculations.at(-1));
          assert(Math.abs(event.backingYards - expected.backingYards) < 0.051, scenario.name + ': backing numeric parity');
          assert.equal(await mount.locator('[data-hollow-core-warning="backing"]').count(), Number(scenario.backing === hollow));
          checks++;
        }
        await selectReelLine(page, mount, 'backing', held);
        await mount.locator('[data-action="mode"][data-mode="capacity"]').click();
        assert.equal(await mount.locator('[data-conventional-shopping-hold]').count(), 0, 'Ignore inactive backing hold.');
        assert.equal((await offers(mount, 'a[data-affiliate-role]')).length, 1);
        checks++;

        for (const scenario of scenarios) {
          await page.goto(origin + '/index.html?' + new URLSearchParams({reel: reel.id, line: scenario.main.id, mainYards: '200'}));
          await page.locator('[data-backing="yes"]').click();
          await page.locator('#backingBrand').selectOption(scenario.backing.brand);
          await page.locator('#backingModel').selectOption(scenario.backing.model);
          await page.locator('#backingLb').selectOption(String(scenario.backing.lb));
          await page.locator('#mainLineYards').fill('200');
          await page.locator('#mainLineYards').dispatchEvent('input');
          assert.equal(await page.locator('[data-conventional-shopping-hold]').count(), Number(scenario.hold), scenario.name);
          const links = await offers(page, 'a[data-line-affiliate-link]');
          assert.equal(links.length, Number(scenario.roles.includes('main')));
          await checkOffers(links, page);
          if (scenario.main === mono && scenario.backing === hollow) assert.equal(links[0].yards, 200);
          const expected = core.calculateActualLineCalibratedBacking(reel, scenario.main, 200, scenario.backing, lines);
          assert((await page.locator('#backingResult').innerText()).includes(formatted(expected.backingYards)));
          assert.equal(await page.locator('[data-hollow-core-warning="backing"]').count(), Number(scenario.backing === hollow));
          checks++;
        }
        await page.locator('#backingLb').selectOption(String(held.lb));
        assert.equal(await page.locator('[data-conventional-shopping-hold]').count(), 1);
        await page.locator('[data-backing="none"]').click();
        assert.equal(await page.locator('[data-conventional-shopping-hold]').count(), 0);
        checks++;

        for (const scenario of scenarios) {
          const params = {reel1: reel.id, reel2: 'shimano-tiagra-50wa-ti50wa', mainLine: scenario.main.id,
            backingLine: scenario.backing.id, backing: 'on', mainYards: '200'};
          await page.goto(origin + '/examples/reel-comparison.html?' + new URLSearchParams(params));
          await page.waitForFunction(id => document.querySelector('#backing-line-strength')?.value === id, scenario.backing.id);
          assert.equal(await page.locator('[data-conventional-shopping-hold]').count(), Number(scenario.hold), scenario.name);
          if (scenario.hold) assert((await page.locator('[data-conventional-shopping-hold]').innerText()).includes('Do not use this capacity or backing estimate'));
          assert.equal(await page.locator('[data-hollow-core-warning="backing"]').count(), Number(scenario.backing === hollow));
          const output = await page.locator('#line-fit-comparison').innerText();
          assert((await page.locator('#line-fit-summary').innerText()).includes(scenario.backing.brand), scenario.name + ': comparison selection');
          const expected = core.calculateActualLineCalibratedBacking(reel, scenario.main, 200, scenario.backing, lines);
          assert(output.replaceAll(',', '').includes(Number(expected.backingYards.toFixed(1)) + ' yd'), scenario.name + ': comparison numeric parity');
          checks++;
        }
        await page.locator('#backing-line-strength').selectOption(held.id);
        assert.equal(await page.locator('[data-conventional-shopping-hold]').count(), 1);
        await page.locator('[data-backing-mode="off"]').click();
        assert.equal(await page.locator('[data-conventional-shopping-hold]').count(), 0);
        checks++;
        assert.deepEqual(errors, [], `Browser errors at ${width}px`);
      } finally {
        await browserContext.close();
      }
    }
    console.log(`PASS: ${checks} desktop/mobile browser scenarios across reel calculator, wizard and comparison.`);
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

async function selectReelLine(page, mount, role, selectedLine) {
  const selected = await page.evaluate(({lines, id}) => {
    const selector = window.ReelCalcLineSelector;
    const prepared = selector.prepareLines(lines).find(line => line.id === id);
    return {material: prepared.material, key: selector.productKey(prepared)};
  }, {lines, id: selectedLine.id});
  await mount.locator(`[data-action="material"][data-line-role="${role}"][data-material="${selected.material}"]`).click();
  await mount.locator(`[data-role="${role}-product"]`).selectOption(selected.key);
  await mount.locator(`[data-role="${role}-strength"]`).selectOption(selectedLine.id);
}

async function offers(scope, selector) {
  return scope.locator(selector).evaluateAll(links => links.map(link => ({
    role: link.dataset.affiliateRole || 'main', yards: Number(link.dataset.spoolYards), href: link.href, rel: link.rel
  })));
}

async function checkOffers(links, scope) {
  for (const link of links) {
    assert.equal(new URL(link.href).searchParams.get('tag'), affiliateData.retailers.amazon.affiliateTag);
    assert.match(link.rel, /sponsored/);
    assert.match(link.rel, /nofollow/);
    assert.match(link.rel, /noopener/);
  }
  if (links.length) assert((await scope.locator('.disclosure, .line-affiliate-disclosure').first().innerText()).includes('commission'));
}
