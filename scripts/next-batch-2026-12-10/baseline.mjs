import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, json, hash, loadCore, allReels, protectedFiles, sampleLines, numerical, recommendations } from '../offshore-hollow-core/common.mjs';

const output = path.join(root, 'outputs/next-batch-2026-12-10');
assert(!fs.existsSync(path.join(output, 'baseline.json')), 'The frozen baseline must not be replaced.');
const files = [...new Set([...protectedFiles, 'data/reel-pages.json', 'data/reel-specs.json', 'data/reel-page-profiles.json'])].filter(file => fs.existsSync(path.join(root, file)));
const hashes = {};
for (const file of files) {
  const destination = path.join(output, 'originals', file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, file), destination, fs.constants.COPYFILE_EXCL);
  hashes[file] = hash(fs.readFileSync(destination));
}
const catalog = json('data/lines.json'), reels = allReels(), runtime = loadCore();
const samples = sampleLines(catalog), results = [];
for (const reel of reels) for (const line of samples) results.push({ reelId: reel.id, lineId: line.id, ...numerical(runtime.ReelCalcCore, reel, line, catalog) });
const save = (file, value) => fs.writeFileSync(path.join(output, file), JSON.stringify(value, null, 2) + '\n');
save('baseline-calculations.json', results);
save('baseline-recommendations.json', recommendations(runtime, reels, catalog));
const baseline = { date: '2026-12-10', commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(), counts: { reels: reels.length, lines: catalog.length }, hashes, samples, calculationCases: results.length };
save('baseline.json', baseline);
console.log(JSON.stringify({commit: baseline.commit, counts: baseline.counts, calculationCases: results.length}));
