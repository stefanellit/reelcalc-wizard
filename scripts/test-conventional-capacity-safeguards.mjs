import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseline = '547c47299dee85b02833c2b45c091795c7e7016e';
const out = path.join(root, 'outputs/conventional-capacity-safeguards-2026-12-06');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const plain = value => JSON.parse(JSON.stringify(value));
function original(file) {
  const backup = path.join(out, 'originals', file);
  return fs.existsSync(backup) ? fs.readFileSync(backup, 'utf8')
    : execFileSync('git', ['show', baseline + ':' + file], { cwd: root, encoding: 'utf8', maxBuffer: 40e6 });
}
function load(source) {
  const context = vm.createContext({ window: {}, console });
  vm.runInContext(source, context);
  return context.window.ReelCalcCore;
}
const before = load(original('js/calculator-core.js'));
const after = load(read('js/calculator-core.js'));
let unchangedFunctions = 0;
for (const key of Object.keys(before)) {
  if (key === 'publishedBraidCapacityOptions') continue;
  if (typeof before[key] === 'function') {
    assert.equal(after[key].toString(), before[key].toString(), key + ': formula/function changed');
    unchangedFunctions++;
  } else assert.deepEqual(plain(after[key]), plain(before[key]), key + ': constant changed');
}
const protectedFiles = ['data/reels.json', 'data/lines.json', 'data/conventional-guide-reels.json',
  'data/reel-diameter-evidence.json', 'data/reel-affiliates.json', 'js/recommendation-engine.js', 'js/affiliate-links.js', 'js/analytics.js'];
for (const file of protectedFiles) {
  const backup = path.join(out, 'originals', file);
  if (fs.existsSync(backup)) assert.deepEqual(fs.readFileSync(path.join(root, file)), fs.readFileSync(backup), file + ': original bytes changed');
  else assert.equal(read(file).replace(/\r\n/g, '\n'), original(file).replace(/\r\n/g, '\n'), file + ': changed');
}

const conventional = json('data/conventional-guide-reels.json');
const reels = [...json('data/reels.json')];
for (const reel of conventional) if (!reels.some(row => row.id === reel.id)) reels.push(reel);
const lines = json('data/lines.json');
const rawSnapshot = JSON.stringify({ reels, lines });
const samples = ['powerpro-spectra-braid-20', 'powerpro-spectra-braid-30', 'powerpro-spectra-braid-40',
  'powerpro-spectra-braid-80', 'powerpro-spectra-braid-100', 'powerpro-spectra-braid-150',
  'berkley-trilene-big-game-monofilament-30', 'maxima-ultragreen-monofilament-80', 'seaguar-invizx-fluorocarbon-10',
  'yo-zuri-hybrid-copolymer-10'].map(id => { const line = lines.find(row => row.id === id); assert(line, id); return line; });
samples.push({ ...samples[1], id: 'line-laboratory:test', dia_in: samples[1].dia_in * 1.1, diameter_source: 'line_laboratory' });
const backing = samples[7];
function structuredOptions(reel) {
  if (String(reel.brand).toLowerCase() !== 'penn' || !/conventional|overhead/i.test(reel.reel_type || reel.reel_category || '')) return [];
  const byStrength = new Map();
  for (const row of reel.published_capacity_ratings || []) {
    if (row.material !== 'braid' || !['yd', 'm'].includes(row.unit)) continue;
    const lb = Number(row.strengthLb), yards = Number(row.length) * (row.unit === 'm' ? before.YARDS_PER_METER : 1);
    if (!Number.isFinite(lb) || !Number.isFinite(yards) || lb <= 0 || lb > 200 || yards < 20 || yards > 10000) continue;
    byStrength.set(lb, Math.min(yards, byStrength.get(lb) ?? Infinity));
  }
  return [...byStrength].sort((a, b) => a[0] - b[0]).map(([lb, yards]) => ({ lb, yards }));
}
function numeric(core, reel, line) {
  const basis = core.capacityBasisForActualLine(reel, line, lines);
  const capacity = core.calculateFullSpoolCapacity(reel, line, { lineCatalog: lines });
  const range = core.calculateActualLineBraidCapacityRange(reel, line, lines);
  const result = core.calculateActualLineCalibratedBacking(reel, line, capacity * 0.4, backing, lines);
  return plain({ capacity, basis: basis?.type, range: range && [range.minimumYards, range.centerYards, range.maximumYards],
    backing: result?.backingYards, overCapacity: result?.overCapacity });
}
const corrected = [], parserChangesWithVerifiedAnchor = [];
let structuredReels = 0, parityCases = 0, verifiedCenters = 0;
for (const reel of reels) {
  const expected = structuredOptions(reel);
  const oldOptions = plain(before.publishedBraidCapacityOptions(reel));
  const newOptions = plain(after.publishedBraidCapacityOptions(reel));
  assert.deepEqual(newOptions, expected.length ? expected : oldOptions, reel.id + ': incorrect rating interpretation');
  if (expected.length) structuredReels++;
  const changed = JSON.stringify(oldOptions) !== JSON.stringify(newOptions);
  if (changed) {
    if (after.manufacturerDiameterBasis(reel, samples[0])) parserChangesWithVerifiedAnchor.push(reel.id);
    else corrected.push(reel.id);
  }
  const normalized = expected.length ? { ...reel, braid_capacity_note: expected.map(row => row.lb + '-' + row.yards).join(', ') } : reel;
  for (const line of samples) {
    assert.deepEqual(numeric(after, reel, line), numeric(before, changed ? normalized : reel, line), reel.id + '/' + line.id);
    if (after.manufacturerDiameterBasis(reel, line)) {
      assert.equal(after.calculateFullSpoolCapacity(reel, line, { lineCatalog: lines }), before.calculateFullSpoolCapacity(reel, line, { lineCatalog: lines }), reel.id + ': verified anchor capacity changed');
      verifiedCenters++;
    }
    parityCases++;
  }
}
assert.equal(corrected.length, 81, 'Known PENN bug count must not drift silently');
assert.equal(JSON.stringify({ reels, lines }), rawSnapshot, 'Mutated reel/line catalog');

const fixture = { brand: 'PENN', reel_type: 'conventional', braid_capacity_note: '999/30', published_capacity_ratings: [
  { material: 'braid', strengthLb: 30, length: 200, unit: 'm' }, { material: 'braid', strengthLb: 50, length: 150, unit: 'yd' },
  { material: 'mono', strengthLb: 30, length: 700, unit: 'yd' }, { material: 'braid', strengthLb: 80, length: 150, unit: 'ft' },
  { material: 'braid', strengthLb: Infinity, length: 150, unit: 'yd' }, { material: 'braid', strengthLb: 20, length: NaN, unit: 'yd' }
] };
assert.deepEqual(plain(after.publishedBraidCapacityOptions(fixture)), [{ lb: 30, yards: 200 * before.YARDS_PER_METER }, { lb: 50, yards: 150 }]);
for (const change of [{ brand: 'Shimano' }, { reel_type: 'spinning' }, { published_capacity_ratings: [] }]) {
  const reel = { ...fixture, ...change };
  assert.deepEqual(plain(after.publishedBraidCapacityOptions(reel)), plain(before.publishedBraidCapacityOptions(reel)));
}
assert.deepEqual(plain(after.publishedBraidCapacityOptions({ brand: 'PENN', reel_type: 'conventional', braid_capacity_note: 'PE 2/300' })), []);
const targets = [
  ['shimano-tiagra-80wa-ti80wa', 100, 2445], ['shimano-tiagra-130a-ti130a', 150, 3315],
  ['shimano-charter-special-2000ld-tr2000ld', 40, 555], ['penn-international-visw-50-int50visw', 100, 1810],
  ['penn-international-visw-80-int80visw', 100, 3640], ['penn-international-visx-50-int50visx', 100, 1330]
];
let guardControls = 0;
for (const [id, lb, yards] of targets) {
  const reel = conventional.find(row => row.id === id), line = lines.find(row => row.id === 'powerpro-spectra-braid-' + lb);
  const risk = after.assessConventionalShoppingRisk(reel, line);
  assert.equal(risk.shoppingHold, true); assert.equal(risk.reference.yards, yards);
  assert.match(risk.message, /missing diameters/); assert.match(risk.limitation, /not a measured overfill/);
  assert(after.calculateFullSpoolCapacity(reel, line, { lineCatalog: lines }) > yards * 1.25);
  for (const changes of [{ diameter_source: 'line_laboratory' }, { custom_line: true }, { generic_recommendation: true },
    { type: 'Monofilament' }, { model: 'Maxcuatro' }, { brand: 'Other' }, { lb: lb + 1 }, { id: 'other-line' }]) {
    assert.equal(after.assessConventionalShoppingRisk(reel, { ...line, ...changes }), null); guardControls++;
  }
  for (const changes of [{ id: 'other-reel' }, { reel_type: 'spinning' }, { manualRating: true }, { manual_reel_entry_mode: 'diameter' },
    { braid_capacity_note: '', published_capacity_ratings: [] },
    { manufacturer_capacity_ratings: [{ id: 'verified', reel_id: reel.id, material: 'braid', calculation_eligible: true,
      verification_status: 'verified_source', normalized: { diameter_mm: 0.4, capacity_meters: 1000 } }] }]) {
    assert.equal(after.assessConventionalShoppingRisk({ ...reel, ...changes }, line), null); guardControls++;
  }
  assert.deepEqual(numeric(after, reel, line), numeric(before, reel, line), 'Guard changed numerical output');
}
const positivePairs = [];
for (const reel of conventional) for (const line of lines) if (after.assessConventionalShoppingRisk(reel, line)) positivePairs.push([reel.id, line.lb]);
assert.deepEqual(positivePairs.sort(), targets.map(([id, lb]) => [id, lb]).sort(), 'Guard overreaches exact checked pairs');
fs.mkdirSync(out, { recursive: true });
const report = { passed: true, baseline, unchangedFunctions, protectedFiles, reels: reels.length, conventionalReels: conventional.length,
  structuredReels, corrected, parserChangesWithVerifiedAnchor, parityCases, verifiedCenters, guardControls, positivePairs };
fs.writeFileSync(path.join(out, 'regression-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log('PASS: ' + unchangedFunctions + ' unchanged shared functions, ' + corrected.length + ' corrected PENN entries, ' + parityCases +
  ' capacity/range/backing parity checks, ' + verifiedCenters + ' unchanged verified-diameter capacities, ' + guardControls + ' negative guard controls, six exact catalog matches.');
