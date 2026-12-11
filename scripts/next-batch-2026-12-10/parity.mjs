import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {root, json, read, loadCore, numerical, recommendations, plain} from '../offshore-hollow-core/common.mjs';

const output = 'outputs/next-batch-2026-12-10';
const original = file => json(output + '/originals/' + file);
const oldLines = original('data/lines.json'), lines = json('data/lines.json');
const oldReels = [...original('data/reels.json'), ...original('data/conventional-guide-reels.json')];
const reels = [...json('data/reels.json'), ...json('data/conventional-guide-reels.json')];
const oldRuntime = loadCore(read(output + '/originals/js/calculator-core.js'));
const runtime = loadCore(), oldCore = oldRuntime.ReelCalcCore, core = runtime.ReelCalcCore;
const byReel = new Map(reels.map(reel => [reel.id, reel]));
const byLine = new Map(lines.map(line => [line.id, line]));
assert.equal(byReel.size, reels.length);
assert.equal(byLine.size, lines.length);
for (const old of oldLines) assert.deepEqual(byLine.get(old.id), old, 'Existing line changed: ' + old.id);
const additions = lines.filter(line => !oldLines.some(old => old.id === line.id));
assert.equal(additions.length, 149);
for (const line of additions) {
  assert.equal(line.recommendation_eligible, false, line.id);
  assert(line.calibration_eligible === false || line.reference_calibration_eligible === false, line.id);
  assert.equal(line.role, 'mainline', line.id);
  assert(!line.custom_line && line.dia_in > 0 && line.dia_mm > 0, line.id);
}
const frozenFiles = ['js/calculator-core.js', 'js/recommendation-engine.js', 'js/capacity-config.js', 'js/capacity-resolver.js',
  'js/capacity-service.js', 'js/capacity-adapters.js', 'data/capacity-production/capacity-runtime.json', 'data/pe-lines.json',
  'data/line-laboratory-matches.json', 'data/conventional-guide-reels.json', 'js/analytics.js'];
for (const file of frozenFiles) {
  const old = path.join(root, output, 'originals', file);
  if (fs.existsSync(old)) assert.equal(read(file), fs.readFileSync(old, 'utf8'), 'Protected implementation changed: ' + file);
}
const fingerprint = createHash('sha256');
let cases = 0;
for (const [index, oldReel] of oldReels.entries()) {
  const reel = byReel.get(oldReel.id);
  assert(reel);
  for (const line of oldLines) {
    const before = oldCore.calculateFullSpoolCapacity(oldReel, line, {lineCatalog: oldLines});
    const after = core.calculateFullSpoolCapacity(reel, line, {lineCatalog: lines});
    assert.equal(after, before, 'Existing capacity changed: ' + reel.id + '/' + line.id);
    fingerprint.update(JSON.stringify([reel.id, line.id, after]) + '\n');
    cases++;
  }
  if ((index + 1) % 256 === 0) console.log(`Matched ${index + 1}/${oldReels.length} original reels.`);
}
const frozen = json(output + '/baseline.json');
const results = [];
for (const old of oldReels) for (const line of frozen.samples) results.push({reelId: old.id, lineId: line.id, ...numerical(core, byReel.get(old.id), line, lines)});
assert.deepEqual(results, json(output + '/baseline-calculations.json'), 'Capacity/backing/range baseline changed');
const recs = recommendations(runtime, oldReels.map(old => byReel.get(old.id)), lines);
assert.deepEqual(recs, json(output + '/baseline-recommendations.json'), 'Existing recommendation outputs changed');
let riskCases = 0;
for (const old of oldReels) for (const line of oldLines.filter(line => line.brand === 'PowerPro' && line.model === 'Spectra')) {
  assert.deepEqual(plain(core.assessConventionalShoppingRisk(byReel.get(old.id), line)), plain(oldCore.assessConventionalShoppingRisk(old, line)));
  riskCases++;
}
let newLineCases = 0, unavailableNewLineCases = 0, newReelCases = 0, diameterCases = 0;
for (const reel of oldReels.filter((_, i) => i % 50 === 0)) for (const line of additions) {
  const result = core.calculateFullSpoolCapacity(reel, line, {lineCatalog: lines});
  const before = oldCore.calculateFullSpoolCapacity(reel, line, {lineCatalog: oldLines});
  assert.equal(result, before, reel.id + '/' + line.id + ': existing fallback changed');
  if (result == null) { unavailableNewLineCases++; continue; }
  assert(Number.isFinite(result) && result > 0, reel.id + '/' + line.id);
  newLineCases++;
}
const newReels = reels.filter(reel => !oldReels.some(old => old.id === reel.id));
assert.equal(newReels.length, 29);
for (const reel of newReels) for (const type of ['Monofilament', 'Fluorocarbon', 'Braid']) for (const mm of [0.08, 0.16, 0.21, 0.33, 0.49]) {
  const line = {type, dia_in: mm / 25.4, dia_mm: mm, lb: 20, custom_line: true};
  const capacity = core.calculateFullSpoolCapacity(reel, line, {lineCatalog: lines});
  assert(Number.isFinite(capacity) && capacity > 0, reel.id);
  const diameter = core.manufacturerDiameterBasis(reel, line);
  if (diameter) { assert.equal(diameter.capacityYards, capacity); assert.equal(diameter.anchor.material, type === 'Braid' ? 'braid' : 'mono'); diameterCases++; }
  const backing = {type: 'Monofilament', dia_in: 0.012, lb: 10};
  const fullBacking = core.capacityBasisForActualLine(reel, backing, lines).capacityYards;
  const result = core.calculateActualLineCalibratedBacking(reel, line, capacity / 2, backing, lines);
  assert(Math.abs(result.backingYards - fullBacking / 2) <= Math.max(1, fullBacking) * 1e-10, reel.id);
  newReelCases++;
}
const report = {passed: true, originalReels: oldReels.length, originalLines: oldLines.length, existingCapacityCases: cases,
  resultsSha256: fingerprint.digest('hex'), backingAndRangeCases: results.length, recommendationCases: recs.length,
  shoppingRiskCases: riskCases, newLines: additions.length, newReels: newReels.length, newLineCases, unavailableNewLineCases, newReelCases, diameterCases,
  formulasUnchanged: true, experimentalEngineOff: /capacityOnlyEnabled:false/.test(read('js/capacity-config.js'))};
fs.writeFileSync(path.join(root, output, 'parity-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
