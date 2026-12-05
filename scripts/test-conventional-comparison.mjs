import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const plain = value => JSON.parse(JSON.stringify(value));
const primary = json('data/reels.json');
const conventional = json('data/conventional-guide-reels.json');
const registry = json('data/reel-pages.json');
const original = execFileSync('git', ['show', 'HEAD:examples/reel-comparison.js'], { cwd: root, encoding: 'utf8', maxBuffer: 4e6 });

function harness(source = read('examples/reel-comparison.js')) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', textContent: '' });
    return elements.get(id);
  };
  const sandbox = {
    window: { location: new URL('http://127.0.0.1:4200/examples/reel-comparison.html'), setTimeout, clearTimeout },
    document: { currentScript: { src: 'http://127.0.0.1:4200/examples/reel-comparison.js' }, getElementById: element },
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout, console
  };
  vm.createContext(sandbox);
  for (const file of ['js/calculator-core.js', 'js/line-selector.js', 'js/comparison-data.js']) vm.runInContext(read(file), sandbox);
  const names = ['state', 'lineFitForReel', 'applyComparisonParameters', 'turnsLabel', 'backingFitHtml', 'basisHtml'];
  if (source !== original) names.push('loadConventionalCatalog', 'retrieveLabel');
  assert.match(source, /  initialize\(\);\s*\}\)\(\);/);
  vm.runInContext(source.replace(/  initialize\(\);(?=\s*\}\)\(\);)/, 'window.test = {' + names.join(',') + '};'), sandbox);
  sandbox.window.test.state.lines = sandbox.window.ReelCalcLineSelector.prepareLines(json('data/lines.json'));
  return { sandbox, app: sandbox.window.test, data: sandbox.window.ReelCalcComparisonData, core: sandbox.window.ReelCalcCore, element };
}

const { app, data, sandbox, core, element } = harness();
const baseline = harness(original);
const merged = data.mergeCatalogs(primary, conventional);
assert.equal(new Set(merged.map(reel => reel.id)).size, merged.length);
for (const page of registry.pages) assert(merged.some(reel => reel.id === page.reelId), `merged comparison catalog missing ${page.reelId}`);
for (const reel of primary) assert.equal(merged.find(item => item.id === reel.id), reel, 'primary records are not mutated or replaced');
const saltiga = conventional.find(reel => reel.sku === 'SAGLD80-2SPD');
assert(saltiga);
const sample = { ...saltiga, id: 'test-conventional', sku: 'TEST-CONVENTIONAL' };
const duplicates = data.mergeCatalogs(primary, [null, {}, sample, sample, { ...sample, id: 'same-sku' }, { ...sample, id: 'bait', sku: 'BAIT', reel_type: 'round_baitcasting' }]);
assert.equal(duplicates.filter(reel => reel.id === sample.id).length, 1);
assert(!duplicates.some(reel => ['same-sku', 'bait'].includes(reel.id)));
for (const malformed of [null, {}, { reels: [] }, '[]']) assert.equal(data.mergeCatalogs(primary, malformed).length, primary.length);
for (const reel of conventional) assert.equal(data.reelType(reel), 'conventional');
for (const type of ['baitcasting', 'round_baitcasting', 'freshwater_baitcaster']) assert.equal(data.reelType({ reel_type: type }), 'baitcasting');
assert.equal(data.reelType({ reel_type: 'saltwater_overhead' }), 'conventional');
assert.equal(data.reelType({ reel_type: 'saltwater_spinning', model: 'Conventional looking round reel' }), 'spinning');
assert.equal(data.selectorParameters(sample, {}, 'left').reel_type, 'conventional');
assert.equal(data.comparisonParameters(sample, primary[0], {}, {}, 'shared_url').reel_1_type, 'conventional');

const draft = { reelId: sample.id, verifiedLive: false };
for (const host of ['www.reelcalc.com', 'evil.localhost', '127.0.0.1.example.com', '192.168.1.1']) {
  assert.equal(data.pageAvailable(draft, new URL(`https://${host}/?reel1=${sample.id}&preview=1`)), false);
}
for (const host of ['localhost', '127.0.0.1', '[::1]']) {
  assert.equal(data.pageAvailable(draft, new URL(`http://${host}/?reel1=${sample.id}`)), true);
  assert.equal(data.pageAvailable(draft, new URL(`http://${host}/?preview=1`)), false);
}
assert.equal(data.pageAvailable({ ...draft, verifiedLive: 'true' }, new URL('https://www.reelcalc.com')), false);
assert.equal(data.pageAvailable({ ...draft, verifiedLive: true }, new URL('https://www.reelcalc.com')), true);
const live = registry.pages.filter(page => data.pageAvailable(page, new URL('https://www.reelcalc.com')));
assert(live.every(page => page.verifiedLive === true));

const failureCases = [
  async () => { throw Error('network offline'); },
  async () => ({ ok: false }),
  async () => ({ ok: true, json: async () => { throw SyntaxError('broken JSON'); } }),
  async () => ({ ok: true, json: async () => ({ reels: [] }) })
];
for (const fetcher of failureCases) {
  sandbox.fetch = fetcher;
  app.state.conventionalCatalogUnavailable = false;
  assert.deepEqual(plain(await app.loadConventionalCatalog()), []);
  assert.equal(app.state.conventionalCatalogUnavailable, true);
  assert.equal(data.mergeCatalogs(primary, []).length, primary.length);
}
sandbox.fetch = async () => ({ ok: true, json: async () => conventional });
assert.deepEqual(plain(await app.loadConventionalCatalog()), conventional);
sandbox.window.setTimeout = (callback, milliseconds) => { assert.equal(milliseconds, 5000); return setTimeout(callback, 1); };
sandbox.fetch = (_, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(Error('timeout'))));
assert.deepEqual(plain(await app.loadConventionalCatalog()), []);

const lines = app.state.lines;
const representative = [
  'berkley-trilene-big-game-monofilament-30', 'powerpro-spectra-braid-80',
  'seaguar-invizx-fluorocarbon-10', 'yo-zuri-hybrid-copolymer-10'
].map(id => lines.find(line => line.id === id));
assert(representative.every(Boolean));
const [mono, braid] = representative;
const measured = { ...braid, id: 'line-laboratory:test', dia_in: braid.dia_in * 1.05, diameter_source: 'line_laboratory' };
representative.push(measured);
const selected = [
  primary.find(reel => reel.id === 'daiwa-bg-3000-bg3000-185'),
  primary.find(reel => reel.id === 'shimano-curado-150-m-150-hg-rh-cu150hgm'),
  primary.find(reel => /round/i.test(reel.reel_type) && /baitcast/i.test(reel.reel_type))
];
assert(selected.every(Boolean), 'spinning, low profile and round baitcaster parity fixtures must exist');
let parityChecks = 0;
for (const reel of selected) for (const main of representative) for (const backing of [mono, braid]) for (const enabled of [false, true]) {
  app.state.backingEnabled = baseline.app.state.backingEnabled = enabled;
  const capacity = core.calculateFullSpoolCapacity(reel, main, { lineCatalog: lines });
  for (const yards of [capacity * 0.25, capacity * 1.1]) {
    const before = baseline.app.lineFitForReel(reel, main, backing, yards);
    const after = app.lineFitForReel(reel, main, backing, yards);
    for (const key of ['capacity', 'capacityRange', 'basis', 'backing', 'backingRange', 'overCapacity', 'mainTurns', 'backingTurns']) {
      assert.deepEqual(plain(after[key]), plain(before[key]), `${reel.id} / ${main.id} / ${enabled} / ${key}`);
      parityChecks++;
    }
  }
}

const ready = { ...saltiga, capacity_status: 'ready', data_warnings: [], reference_diameter_provenance: 'estimated' };
app.state.backingEnabled = true;
for (const [main, backing] of [[mono, braid], [braid, mono], [measured, mono]]) {
  const capacity = core.calculateFullSpoolCapacity(ready, main, { lineCatalog: lines });
  const yards = capacity * 0.4;
  const fit = app.lineFitForReel(ready, main, backing, yards);
  assert.equal(fit.capacity, capacity);
  assert.deepEqual(plain(fit.backing), plain(core.calculateActualLineCalibratedBacking(ready, main, yards, backing, lines)));
  assert.match(app.basisHtml(fit), /not manufacturer-verified/);
  assert.match(app.turnsLabel(fit.mainTurns), /High gear/);
  assert.match(app.turnsLabel(fit.mainTurns), /Low gear/);
}
const large = { ...ready, capacity_yards: 5000, capacity_options: [{ lb: 80, yards: 5000, diameter_in: 0.035, spool_space: 6.125 }], spool_space: 6.125, braid_capacity_note: '' };
assert(app.lineFitForReel(large, mono, braid, 1200).capacity > 1000);
assert.equal(app.lineFitForReel(large, mono, braid, 1200).overCapacity, false);
for (const changes of [{ reference_diameter_provenance: null }, { capacity_status: 'review' }, { data_warnings: ['unverified'] }, { rated_line_diameter_in: null }]) {
  const fit = app.lineFitForReel({ ...ready, ...changes }, mono, braid, 100);
  assert.equal(fit.referenceMissing, true);
  assert.equal(fit.capacity, null);
  assert.match(app.backingFitHtml(fit, 100), /reference unavailable/);
  assert.doesNotMatch(app.backingFitHtml(fit, 100), /exceeds/);
}

const twoSpeed = { ...ready, line_retrieve_in: 999, retrieve_by_gear: { high: 40, low: 20 },
  retrieve_by_gear_verification_status: 'unverified', retrieve_by_gear_source_url: '', source_url: 'https://manufacturer.example/specs' };
assert.equal(data.isTwoSpeed(twoSpeed), true);
for (const status of [undefined, null, false, true, 'unverified', 'pending']) {
  assert.equal(data.verifiedRetrieves({ ...twoSpeed, retrieve_by_gear_verification_status: status }).length, 0);
}
assert.match(app.retrieveLabel(twoSpeed), /verified retrieve unavailable/);
assert.doesNotMatch(data.comparisonSummary(twoSpeed, { ...twoSpeed, id: 'other', line_retrieve_in: 30 }), /handle turn/);
let fit = app.lineFitForReel(twoSpeed, mono, braid, 100);
assert.doesNotMatch(app.turnsLabel(fit.mainTurns), /About .* turns/);
const verified = { ...twoSpeed, retrieve_by_gear_verification_status: 'verified' };
fit = app.lineFitForReel(verified, mono, braid, 100);
assert.equal(fit.mainTurns.gears.length, 2);
for (const entry of fit.mainTurns.gears) assert.deepEqual(plain(entry.turns), plain(core.calculateHandleTurns(100, verified.retrieve_by_gear[entry.gear])));
assert.equal(data.verifiedRetrieves({ ...verified, source_url: 'http://unverified.example' }).length, 0);
assert.equal(data.verifiedRetrieves({ ...verified, source_url: '' }).length, 0);
assert.equal(data.verifiedRetrieves({ ...verified, source_url: '', retrieve_by_gear_source_url: 'https://manufacturer.example/gear-specs' }).length, 2);
assert.equal(data.verifiedRetrieves({ ...twoSpeed, retrieve_by_gear: { high: { inches_per_turn: 40, verified: true, source_url: 'https://manufacturer.example' }, low: { inches_per_turn: 20, verified: false } } }).length, 1);
assert.equal(data.verifiedRetrieves({ ...verified, retrieve_by_gear: { high: { inches_per_turn: 40, verified: false, source_url: 'https://manufacturer.example' } } }).length, 0, 'record-level verification must not override an unverified gear entry');
assert.deepEqual(plain(data.verifiedRetrieves(saltiga)), [{ gear: 'high', inches: 48.6 }, { gear: 'low', inches: 21.6 }], 'real Saltiga retains its verified gear-specific rates');
assert.deepEqual(plain(data.verifiedRetrieves({ ...saltiga, line_retrieve_in: 999 })), plain(data.verifiedRetrieves(saltiga)), 'generic retrieve cannot replace verified gear-specific rates');
for (const ratio of ['3.9:1 high / 1.7:1 low', '5.2:1 / 2.3:1']) assert.equal(data.isTwoSpeed({ gear_ratio: ratio }), true);

// A resolver hold must never fall through to legacy formulas, even with a numeric catalog reference.
app.state.backingEnabled = false;
const hold = { state: 'hold_review', capacity_yards: null, numeric_available: false };
sandbox.window.ReelCalcCapacityPages = { resolve: () => hold, present: result => result, record: () => {} };
fit = app.lineFitForReel(verified, mono, null, 0);
assert.equal(fit.capacityResult, hold);
assert.equal(fit.capacity, null);
assert.equal(fit.mainTurns, null);
sandbox.window.ReelCalcCapacityPages.present = () => ({ capacity_yards: 1200, numeric_available: true });
fit = app.lineFitForReel(verified, measured, null, 0);
assert.equal(fit.mainTurns.gears.length, 2);

const url = new URL('http://localhost/?mainYards=100');
element('main-line-yards').value = '';
app.applyComparisonParameters(url);
assert.equal(url.searchParams.has('mainYards'), false, 'clearing explicit quantity must not retain stale URL defaults');
element('main-line-yards').value = '1200';
app.applyComparisonParameters(url);
assert.equal(url.searchParams.get('mainYards'), '1200');
console.log(`Conventional comparison passed: ${conventional.length} conventional records; category isolation, optional catalog failures/timeouts, deduplication, live/draft gates, explicit quantities, both backing directions, Lab input, large capacities, reference holds and gear-specific retrieves; ${parityChecks} legacy parity assertions.`);
