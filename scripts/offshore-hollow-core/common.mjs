import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const directory = 'research/offshore-hollow-core-2026-12-10';
export const output = 'outputs/offshore-hollow-core-2026-12-10';
export const read = file => fs.readFileSync(path.join(root, file), 'utf8');
export const json = file => JSON.parse(read(file));
export const plain = value => JSON.parse(JSON.stringify(value));
export const hash = value => createHash('sha256').update(value).digest('hex');
export function write(file, value) {
  const destination = path.join(root, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
}
export function loadCore(source = read('js/calculator-core.js')) {
  const context = vm.createContext({ window: {}, console });
  vm.runInContext(source, context);
  vm.runInContext(read('js/recommendation-engine.js'), context);
  vm.runInContext(read('js/affiliate-links.js'), context);
  vm.runInContext(read('js/line-selector.js'), context);
  return context.window;
}
export function allReels() {
  return [...new Map([...json('data/reels.json'), ...json('data/conventional-guide-reels.json')].map(row => [row.id, row])).values()];
}
export const protectedFiles = [
  'data/lines.json', 'data/pe-lines.json', 'data/reels.json', 'data/conventional-guide-reels.json',
  'data/line-page-products.json', 'data/line-page-release.json', 'data/line-guide-links.json',
  'data/line-laboratory-matches.json', 'data/capacity-production/capacity-runtime.json',
  'data/reel-diameter-evidence.json', 'data/reel-affiliates.json', 'data/line-page-imports.json',
  'js/calculator-core.js', 'js/capacity-resolver.js', 'js/capacity-page-bridge.js', 'js/capacity-adapters.js',
  'js/capacity-config.js', 'js/wizard.js', 'js/recommendation-engine.js', 'js/line-selector.js',
  'js/line-sources.js', 'js/line-database.js', 'js/homepage-calculator-v2.js',
  'js/reel-page-calculator.js', 'js/line-page-engine.js', 'js/affiliate-links.js', 'js/analytics.js',
  'examples/reel-comparison.js', 'js/wizard-embed-loader.js', 'js/squarespace-reel-page-loader.js',
  'js/squarespace-line-page-loader.js', 'js/line-page-loader.js', 'index.html',
  'scripts/build-line-pages.mjs', 'scripts/line-page-publishing/build.mjs',
  'scripts/line-page-publishing/build-import.mjs', 'scripts/line-pack-sources.mjs'
];
export function sampleLines(catalog) {
  const ids = [10,15,20,30,40,50,65,80,100,150].map(lb => 'powerpro-spectra-braid-' + lb);
  ids.push('daiwa-j-braid-x4-braid-20', 'seaguar-smackdown-braid-15',
    'berkley-trilene-big-game-monofilament-30', 'seaguar-invizx-fluorocarbon-10', 'yo-zuri-hybrid-copolymer-10');
  const samples = ids.map(id => { const line = catalog.find(row => row.id === id); if (!line) throw Error('Missing baseline fixture: ' + id); return line; });
  for (const lb of [60, 130, 200]) {
    const line = catalog.find(row => row.type === 'Braid' && row.lb === lb);
    if (line) samples.push(line);
  }
  samples.push({ id:'line-laboratory:offline-control', brand:'Offline control', model:'Measured braid', type:'Braid', lb:20, dia_in:0.3/25.4, dia_mm:0.3, diameter_source:'line_laboratory' });
  return samples;
}
export function numerical(core, reel, line, catalog) {
  const capacity = core.calculateFullSpoolCapacity(reel, line, { lineCatalog:catalog });
  const basis = core.capacityBasisForActualLine(reel, line, catalog);
  const backingLine = catalog.find(row => row.id === 'berkley-trilene-big-game-monofilament-30');
  const backing = core.calculateActualLineCalibratedBacking(reel, line, capacity * 0.4, backingLine, catalog);
  const range = core.calculateActualLineBraidCapacityRange(reel, line, catalog);
  return plain({ capacity, basis:basis?.type, backing:backing?.backingYards, overCapacity:backing?.overCapacity,
    range:range && [range.minimumYards,range.centerYards,range.maximumYards] });
}
export function recommendations(runtime, reels, catalog) {
  const samples = reels.filter((_,index) => index % 59 === 0);
  const results = [];
  for (const reel of samples) for (const fishingType of ['freshwater','bass','trout','inshore','surf']) {
    results.push({ reelId:reel.id, fishingType, result:plain(runtime.ReelCalcRecommendations.recommendSetups({ reel, lines:catalog, fishingType, priority:'all-around' })) });
  }
  return results;
}
