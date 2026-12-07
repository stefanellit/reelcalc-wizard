import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'outputs/tiagra-80wa-shopping-review-2026-12-06');
const release = 'ff5f625c0fdb64744cbe673098dc57c46cf5109d';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const original = file => execFileSync('git', ['show', `${release}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 40e6 });
const plain = value => JSON.parse(JSON.stringify(value));
const reels = JSON.parse(read('data/conventional-guide-reels.json'));
const lines = JSON.parse(read('data/lines.json'));
const reel = reels.find(item => item.id === 'shimano-tiagra-80wa-ti80wa');
const main = lines.find(item => item.id === 'powerpro-spectra-braid-100');
const backing = lines.find(item => item.id === 'maxima-ultragreen-monofilament-80');
assert(reel && main && backing);

function runtime(baseline) {
  const context = vm.createContext({ window: {}, document: { addEventListener() {} }, console, URL, URLSearchParams });
  for (const file of ['js/calculator-core.js', 'js/recommendation-engine.js', 'js/affiliate-links.js', 'js/line-sources.js', 'js/wizard.js']) {
    vm.runInContext(baseline ? original(file) : read(file), context, { filename: file });
  }
  context.catalog = lines;
  context.affiliateData = JSON.parse(read('data/reel-affiliates.json'));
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
  return context;
}

const before = runtime(true), after = runtime(false);
function render(context, scenario) {
  context.scenario = scenario;
  return plain(vm.runInContext(`
    Object.assign(state, initialState, {lines:catalog, affiliateData}, scenario);
    offerCalls = 0;
    for (const node of [el.capacityResult, el.backingResult]) { node.innerHTML = ''; node.textContent = ''; }
    renderCapacityResult();
    renderBackingResult();
    JSON.parse(JSON.stringify({
      capacity: getActiveReel() && getActiveMainLine() ? calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()) : null,
      range: getActiveReel() && getActiveMainLine() ? getBraidCapacityRange(getActiveReel(), getActiveMainLine()) : null,
      backing: getActiveReel() && getActiveMainLine() && getBackingLine() ? calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards, getBackingLine(), state.lines) : null,
      capacityHtml:el.capacityResult.innerHTML, capacityText:el.capacityResult.textContent,
      backingHtml:el.backingResult.innerHTML, backingText:el.backingResult.textContent,
      offerCalls
    }));
  `, context));
}

const base = {selectedReel: reel, selectedLine: main, backingLine: backing, desiredMainYards: 2445};
const labMetadata = {diameter_source:'line_laboratory', original_name:'Laboratory fixture', rated_strength:{label:'100 lb'}};
const cases = [
  ['default path', {}, true],
  ['explicit exact path', {path:'exact'}, true],
  ['explicit manufacturer metadata', {selectedLine:{...main, diameter_source:'manufacturer'}}, true],
  ['numeric string strength', {selectedLine:{...main, lb:'100'}}, true],
  ['stale selected setup', {selectedSetup:{line:backing}}, true],
  ['manual backing', {useManualBacking:true, manualBacking:backing}, true],
  ['laboratory backing', {backingSource:'line_laboratory', backingLine:{...backing, ...labMetadata}}, true],
  ['no backing selected', {backingLine:null}, true],
  ['empty desired quantity', {desiredMainYards:0}, true],
  ['large desired quantity', {desiredMainYards:6000}, true],
  ['small desired quantity', {desiredMainYards:100}, true],
  ['neighbor 50WA', {selectedReel:reels.find(item => item.id === 'shimano-tiagra-50wa-ti50wa')}, false],
  ['neighbor 130A', {selectedReel:reels.find(item => item.id === 'shimano-tiagra-130a-ti130a')}, false],
  ['other reel id with identical labels', {selectedReel:{...reel, id:'different-ti80wa'}}, false],
  ['other line id with identical labels', {selectedLine:{...main, id:'other-powerpro-spectra-braid-100'}}, false],
  ['neighbor 80 lb', {selectedLine:lines.find(item => item.id === 'powerpro-spectra-braid-80')}, false],
  ['neighbor 150 lb', {selectedLine:lines.find(item => item.id === 'powerpro-spectra-braid-150')}, false],
  ['other PowerPro model', {selectedLine:{...main, model:'Maxcuatro'}}, false],
  ['other brand', {selectedLine:{...main, brand:'Other'}}, false],
  ['changed material with stale id', {selectedLine:{...main, type:'Monofilament'}}, false],
  ['changed strength with stale id', {selectedLine:{...main, lb:80}}, false],
  ['invalid strength', {selectedLine:{...main, lb:'100 lb'}}, false],
  ['only selected as backing', {selectedLine:backing, backingLine:main}, false],
  ['manual reel with stale selection', {useManualReel:true, manualReel:{...reel, id:'manual-reel'}}, false],
  ['manual toggle even with catalog id', {useManualLine:true, manualLine:main}, false],
  ['manual line', {useManualLine:true, manualLine:{...main, id:'manual-line'}}, false],
  ['generic line', {selectedLine:{...main, generic_recommendation:true}}, false],
  ['custom line', {selectedLine:{...main, custom_line:true}}, false],
  ['laboratory source with stale catalog id', {lineSource:'line_laboratory'}, false],
  ['unavailable source', {lineSource:'unavailable'}, false],
  ['laboratory metadata with stale source', {selectedLine:{...main, ...labMetadata}}, false],
  ['unknown diameter source', {selectedLine:{...main, diameter_source:'other'}}, false],
  ['no line with stale selected setup', {selectedLine:null, selectedSetup:{line:main}}, false],
  ['no reel', {selectedReel:null, reelCategory:'conventional'}, false]
];

const stripWarning = html => html.replace(/<div class="empty-state warning-box" data-tiagra-shopping-hold[\s\S]*?<\/div>/g, '');
const stripShopping = html => html.replace(/<section class="line-affiliate-card"[\s\S]*?<\/section>/g, '');
const results = [];
for (const [name, overrides, held] of cases) {
  for (const backingMode of ['none', 'yes']) for (const unitSystem of ['standard', 'metric']) {
    const scenario = {...base, ...overrides, backingMode, unitSystem};
    const previous = render(before, scenario), current = render(after, scenario);
    assert.deepEqual(current.capacity, previous.capacity, `${name}: capacity changed`);
    assert.deepEqual(current.range, previous.range, `${name}: range changed`);
    assert.deepEqual(current.backing, previous.backing, `${name}: backing changed`);
    assert.equal(vm.runInContext('!!conventionalShoppingRisk(getActiveReel(), getActiveMainLine())', after), held, name);
    if (held) {
      assert.match(current.capacityHtml, /data-tiagra-shopping-hold/, name);
      assert.match(current.capacityHtml, /2,445 yd/);
      assert.match(current.capacityHtml, /does not name the exact PowerPro version or diameter/);
      assert.match(current.capacityHtml, /This estimate may be too high/);
      assert.match(current.capacityHtml, /estimates those missing diameters using other braids in its database/);
      assert.match(current.capacityHtml, /Those assumptions give conflicting capacities/);
      assert.match(current.capacityHtml, /Do not use the capacity or backing estimate to decide how much line to buy/);
      assert.doesNotMatch(current.capacityHtml + current.backingHtml, /data-line-affiliate-link|data-spool-yards|Look for at least|Shop this main-line setup/);
      assert.equal(current.offerCalls, 0, 'Do not even build an offer for held setups');
      assert.equal(stripWarning(current.capacityHtml), stripShopping(previous.capacityHtml), `${name}: other capacity content changed`);
      assert.equal(stripWarning(current.backingHtml), previous.backingHtml, `${name}: other backing content changed`);
      if (current.backingHtml) assert.match(current.backingHtml, /data-tiagra-shopping-hold/);
    } else {
      assert.deepEqual(current, previous, `${name}: neighboring output changed`);
    }
    results.push({name, backingMode, unitSystem, held});
  }
}

// Exercise the alternate capacity display without changing its resolver or eligibility decisions.
for (const context of [before, after]) vm.runInContext(`
  window.ReelCalcCapacityPages = {
    resolve: () => ({capacity_yards:4204.444444444445}),
    present: () => ({numeric_available:true, affiliate_capacity_eligible:true}),
    html: () => '<section>Existing resolved capacity</section>', record() {}
  };
`, context);
const resolvedBefore = render(before, base), resolvedAfter = render(after, base);
assert.equal(stripWarning(resolvedAfter.capacityHtml), stripShopping(resolvedBefore.capacityHtml));
assert.equal(stripWarning(resolvedAfter.backingHtml), resolvedBefore.backingHtml);
assert.equal(resolvedAfter.offerCalls, 0);
for (const context of [before, after]) vm.runInContext('delete window.ReelCalcCapacityPages', context);

// Repeated renders after source/line changes must remove stale offers and warnings.
for (const scenario of [base, {...base, selectedLine:backing}, base, {...base, lineSource:'line_laboratory'}, base]) {
  const result = render(after, scenario);
  const held = scenario.selectedLine === main && !scenario.lineSource;
  assert.equal(result.capacityHtml.includes('data-tiagra-shopping-hold'), held);
}

// The shared core's PENN reader and targeted guards are covered by test-conventional-capacity-safeguards.mjs.
const protectedFiles = ['js/recommendation-engine.js', 'js/affiliate-links.js',
  'js/analytics.js', 'js/line-sources.js', 'js/capacity-page-bridge.js', 'wizard.css',
  'data/lines.json', 'data/reels.json', 'data/reel-diameter-evidence.json', 'data/conventional-guide-reels.json', 'data/reel-affiliates.json'];
for (const file of protectedFiles) assert.equal(read(file).replace(/\r\n/g, '\n'), original(file).replace(/\r\n/g, '\n'), `${file} must not change`);
for (const file of ['data/lines.json', 'data/reels.json', 'data/reel-diameter-evidence.json']) {
  const backup = path.join(out, 'backups', file);
  if (fs.existsSync(backup)) assert.deepEqual(fs.readFileSync(path.join(root, file)), fs.readFileSync(backup), `${file}: dirty bytes changed`);
}
for (const file of ['index.html', 'js/wizard-embed-loader.js']) {
  assert.equal(read(file).replace('js/calculator-core.js?v=conventional-safeguards-20261206', 'js/calculator-core.js?v=11')
      .replace('conventional-safeguards-20261206', 'conventional-batch2-20261205').replace(/\r\n/g, '\n'),
    original(file).replace(/\r\n/g, '\n'), `Only the Wizard release token may change in ${file}`);
}

const reproduction = render(before, {...base, backingMode:'none'});
assert.equal(Math.round(reproduction.capacity), 4204);
assert.match(reproduction.capacityHtml, /Look for at least 5,000 yd/);
assert.ok(Math.abs(reproduction.backing.backingYards - 397.56) < 1);
const backingReproduction = render(before, {...base, backingMode:'yes'});
assert.match(backingReproduction.capacityHtml, /Look for at least 3,000 yd/);
fs.mkdirSync(out, {recursive:true});
fs.writeFileSync(path.join(out, 'regression-results.json'), JSON.stringify({release,
  reproduction:{capacityYards:reproduction.capacity, range:reproduction.range,
    backingLine:backing, backingYards:reproduction.backing.backingYards,
    beforeCapacityHtml:reproduction.capacityHtml, beforeBackingHtml:backingReproduction.backingHtml,
    afterCapacityHtml:render(after, base).capacityHtml},
  protectedFiles, cases:results, alternateDisplay:'passed', repeatedRendering:'passed'}, null, 2) + '\n');
console.log(`PASS: ${results.length} mode/unit scenarios, alternate capacity display, repeated source changes, exact output parity, protected files and dirty bytes.`);
console.log(`Reproduction: ${reproduction.capacity} yd, 5,000 yd shopping; 2,445 yd main line leaves ${reproduction.backing.backingYards} yd of ${backing.brand} ${backing.model} ${backing.lb} lb backing.`);
