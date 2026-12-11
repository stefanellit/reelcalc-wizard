import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { root, directory, read, json } from './lines-catalog-evidence.mjs';
import { loadCore, numerical, plain } from '../offshore-hollow-core/common.mjs';

const baselineFile = 'outputs/next-batch-2026-12-10/originals/data/lines.json';
const baselineText = read(baselineFile), baseline = JSON.parse(baselineText);
const additions = json(`${directory}/lines-catalog-additions.json`);
const manifest = json(`${directory}/lines-catalog-manifest.json`);
const evidence = json(`${directory}/lines-catalog-evidence.json`);
const combined = [...baseline, ...additions];
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const ids = new Set(additions.map(row => row.id));
assert.equal(baseline.length, 1330); assert.equal(additions.length, 149); assert.equal(ids.size, 149);
assert.equal(new Set(additions.map(row => row.brand + '|' + row.model)).size, 22);
assert.equal(manifest.families.length, 25);
assert.equal(manifest.families.filter(f => f.group === 2).reduce((sum, f) => sum + f.line_ids.length, 0), 17);
const baselineIds = new Set(baseline.map(row => row.id));
for (const row of additions) {
  assert(!baselineIds.has(row.id));
  assert.equal(row.role, 'mainline');
  assert.equal(row.recommendation_eligible, false); assert.equal(row.calibration_eligible, false);
  assert(['Braid', 'Monofilament', 'Fluorocarbon', 'Copolymer'].includes(row.type));
  assert(row.lb > 0 && row.dia_in > 0 && row.dia_mm > 0);
  assert.equal(row.diameter_source, 'manufacturer');
  assert.equal(row.pe, undefined); assert.equal(row.pe_estimated, undefined);
  const printed = row.published_diameter;
  assert.equal(row.dia_in, printed.inches ? Number(printed.inches) : Number(printed.millimeters) / 25.4);
  assert.equal(row.dia_mm, printed.millimeters ? Number(printed.millimeters) : Number(printed.inches) * 25.4);
  const proof = evidence.rows.find(item => item.id === row.id);
  assert(proof && proof.lb === row.lb && proof.plan_published_raw);
  assert.equal(hash(fs.readFileSync(path.join(root, proof.diameter_proof.file))), proof.diameter_proof.sha256);
  assert.deepEqual(proof.diameter_proof.published_diameter, printed);
  assert.equal(row.retail_spools_verified, row.retail_packages.length > 0);
  assert.deepEqual(row.spool_sizes_yd, [...new Set(row.retail_packages.map(pkg => pkg.yards))].sort((a,b) => a-b));
  for (const pkg of row.retail_packages) {
    assert(pkg.yards > 0 && pkg.source_url.startsWith('https://') && pkg.published_length);
    assert.equal(hash(fs.readFileSync(path.join(root, pkg.evidence_file))), pkg.evidence_sha256);
    if (pkg.source_length_unit === 'm') assert.equal(pkg.yards, pkg.meters / 0.9144);
    if (pkg.evidence_kind.includes('exact')) assert(pkg.sku, 'Exact SKU claims need actual SKU evidence');
  }
}
const family = id => manifest.families.find(f => f.plan_family_id === id).catalog_rows;
const row = (id, lb) => family(id).find(r => r.lb === lb);
assert.equal(row('berkley-fireline-current', 2).construction, 'fused superline');
assert.equal(row('berkley-fireline-current', 2).model, 'FireLine');
assert.deepEqual(row('berkley-fireline-current', 2).spool_sizes_yd, [50]);
assert.deepEqual(row('berkley-fluoroshield', 20).spool_sizes_yd, [300]);
assert.deepEqual(row('berkley-prospec-chrome-braid', 80).spool_sizes_yd, [3000]);
assert.equal(row('berkley-prospec-chrome-monofilament', 80).type, 'Copolymer');
assert.deepEqual(row('berkley-prospec-chrome-monofilament', 100).spool_sizes_yd, [2850]);
assert.equal(row('sunline-fc-ice-premium', 4).retail_packages.some(p => /Gold/.test(p.color)), false);
assert.equal(row('seaguar-tactx', 10), undefined); assert.equal(row('seaguar-tactx', 80), undefined);
assert.equal(row('jerry-brown-standard-braid', 40), undefined); assert.equal(row('jerry-brown-standard-braid', 100), undefined);
assert(family('varivas-super-trout-advance').every(r => r.retail_packages.every(p => p.meters === 100)));
assert.equal(row('toray-trout-real-fighter-fluoro', 1.25).retail_packages[0].jan, '4996478109344');
assert.equal(row('toray-trout-real-fighter-fluoro', 1.25).retail_packages[0].sku, null);
assert(row('momoi-hi-catch-diamond-monofilament', 200).retail_packages.every(p => p.sku === null));
const originalProducts = json('outputs/next-batch-2026-12-10/originals/data/line-page-products.json').products;
for (const id of ['sufix-revolve', 'sufix-performance-ice-braid']) {
  const product = originalProducts[id];
  assert.equal(product.presentation, 'diameter-reference');
  for (const reference of product.referenceRows) {
    const admitted = row(id, reference.lb);
    assert(admitted); assert.equal(admitted.dia_in, reference.in);
    assert(admitted.retail_packages.some(p => p.sku === reference.packageSku));
  }
}

// Expose existing pure helpers in memory only to prove the runtime consumes both exclusions.
const coreSource = read('js/calculator-core.js');
const recommendationSource = read('js/recommendation-engine.js');
const sandbox = vm.createContext({window: {}, console});
vm.runInContext(coreSource.replace('  global.ReelCalcCore = {', '  global.catalogTestCalibration = braidCatalogDiameterData;\n  global.ReelCalcCore = {'), sandbox);
vm.runInContext(recommendationSource.replace('  global.ReelCalcRecommendations = {', '  global.catalogTestRecommendationEligibility = lineEligibleForRecommendations;\n  global.ReelCalcRecommendations = {'), sandbox);
const calibration = sandbox.window.catalogTestCalibration;
assert.deepEqual(plain(calibration(combined).points), plain(calibration(baseline).points));
const forcedEligible = additions.map(line => ({...line, calibration_eligible: true}));
assert.notDeepEqual(plain(calibration([...baseline, ...forcedEligible]).points), plain(calibration(baseline).points), 'Positive control must detect median movement without exclusions');
for (const line of additions) {
  assert.equal(sandbox.window.catalogTestRecommendationEligibility(line), false);
  assert.equal(sandbox.window.catalogTestRecommendationEligibility({...line, recommendation_eligible: true}), true);
}
const runtime = loadCore(), core = runtime.ReelCalcCore, selector = runtime.ReelCalcLineSelector;
const selectable = selector.prepareLines(combined);
assert.equal(selectable.length - selector.prepareLines(baseline).length, 149);
for (const line of additions) {
  assert(selectable.some(candidate => candidate.id === line.id), 'Manual selector must retain ' + line.id);
  assert(selector.searchLines(selectable, line.type, line.id).some(candidate => candidate.id === line.id));
  assert(core.isLineReady(line));
  assert(Math.abs(core.mmToInches(core.inchesToMm(line.dia_in)) - line.dia_in) < 1e-12);
}
const originalReels = [...json('outputs/next-batch-2026-12-10/originals/data/reels.json'), ...json('outputs/next-batch-2026-12-10/originals/data/conventional-guide-reels.json')];
const reelIds = ['daiwa-bg-lt-3000d-xh', 'shimano-vanford-fa-2500hga-vf2500hga-691', 'shimano-slx-a-150-6-3-rh-slx150a', 'shimano-tiagra-130a-ti130a'];
const reels = reelIds.map(id => originalReels.find(reel => reel.id === id));
assert(reels.every(Boolean), 'Missing exact reel test fixture');
let capacityParity = 0, manualCapacityChecks = 0, manualBackingChecks = 0, recommendationParity = 0;
for (const reel of reels) {
  for (const line of baseline.filter(item => core.isLineReady(item))) {
    assert.deepEqual(numerical(core, reel, line, combined), numerical(core, reel, line, baseline), `${reel.id}/${line.id}`);
    capacityParity++;
  }
  const mono = baseline.find(line => line.id === 'berkley-trilene-big-game-monofilament-10');
  const braid = baseline.find(line => line.id === 'powerpro-spectra-braid-30');
  for (const line of additions) {
    const capacity = core.calculateFullSpoolCapacity(reel, line, {lineCatalog: combined});
    assert(Number.isFinite(capacity) && capacity > 0, line.id);
    manualCapacityChecks++;
    const backing = core.calculateActualLineCalibratedBacking(reel, line, capacity * 0.4, mono, combined);
    assert(Number.isFinite(backing.backingYards) && backing.backingYards >= 0 && !backing.overCapacity);
    const mainCapacity = core.calculateFullSpoolCapacity(reel, braid, {lineCatalog: combined});
    const exactBacking = core.calculateActualLineCalibratedBacking(reel, braid, mainCapacity * 0.4, line, combined);
    assert(Number.isFinite(exactBacking.backingYards) && exactBacking.backingYards >= 0 && !exactBacking.overCapacity);
    manualBackingChecks += 2;
  }
  for (const fishingType of ['freshwater', 'bass', 'trout', 'inshore', 'surf']) {
    const settings = {reel, fishingType, priority: 'all-around'};
    assert.deepEqual(plain(runtime.ReelCalcRecommendations.recommendSetups({...settings, lines: combined})),
      plain(runtime.ReelCalcRecommendations.recommendSetups({...settings, lines: baseline})));
    recommendationParity++;
  }
}
let typicalDiameterParity = 0;
for (const type of ['Braid', 'Monofilament', 'Fluorocarbon', 'Copolymer']) for (const lb of [1.25, 2.5, 6, 10, 15, 20, 30, 50, 80, 100, 130, 200, 300]) {
  assert.deepEqual(plain(runtime.ReelCalcRecommendations.typicalDiameter(combined, type, lb)), plain(runtime.ReelCalcRecommendations.typicalDiameter(baseline, type, lb)));
  typicalDiameterParity++;
}
const currentText = read('data/lines.json');
const installed = JSON.parse(currentText).length === combined.length;
if (installed) {
  assert.deepEqual(JSON.parse(currentText), combined);
  const prefix = baselineText.slice(0, /\r?\n\]\s*$/.exec(baselineText).index);
  assert(currentText.startsWith(prefix), 'Baseline object bytes changed');
  assert.equal(hash(currentText), manifest.baseline.candidate_sha256);
} else assert.equal(currentText, baselineText, 'Unexpected catalog state');
const result = {date: '2026-12-10', pass: true, installed, baseline_record_count: baseline.length, added_record_count: additions.length,
  unchanged_hollow_records: 17, new_package_count: additions.reduce((sum, row) => sum + row.retail_packages.length, 0),
  calibration_medians_unchanged: true, calibration_positive_control_detected_change: true, recommendation_flags_honored: 149,
  shared_selector_manual_ids: 149, source_hash_checks: true, physical_diameter_and_original_unit_checks: 149,
  capacity_parity_cases: capacityParity, new_line_capacity_checks: manualCapacityChecks, new_line_backing_checks: manualBackingChecks,
  recommendation_parity_cases: recommendationParity, typical_diameter_parity_cases: typicalDiameterParity,
  original_object_bytes_preserved: installed ? true : 'Candidate not yet applied',
  scope: 'Catalog and legacy runtime checks only. Parent owns sealed resolver admission, full baseline parity, page integration, browser and publication checks.',
  preexisting_test_failure: 'scripts/test-reel-page-line-selection.mjs asserts 903 valid records; unchanged baseline already has 1200. Not edited.'};
fs.writeFileSync(path.join(root, directory, 'lines-catalog-test-results.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
