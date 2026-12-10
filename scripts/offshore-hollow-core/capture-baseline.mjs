import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, directory, output, json, read, write, hash, loadCore, allReels, protectedFiles, sampleLines, numerical, recommendations } from './common.mjs';

assert(!fs.existsSync(path.join(root, directory, 'baseline.json')), 'Baseline already frozen; do not overwrite it.');
const catalog = json('data/lines.json'), reels = allReels(), runtime = loadCore();
const hashes = {};
for (const file of protectedFiles) {
  const bytes = fs.readFileSync(path.join(root,file));
  hashes[file] = hash(bytes);
  const destination = path.join(root,output,'originals',file);
  fs.mkdirSync(path.dirname(destination),{recursive:true});
  if (fs.existsSync(destination)) assert.equal(hash(fs.readFileSync(destination)),hash(bytes),'Partial baseline changed: '+file);
  else fs.copyFileSync(path.join(root,file),destination,fs.constants.COPYFILE_EXCL);
}
const samples = sampleLines(catalog), results = [];
for (const reel of reels) for (const line of samples) results.push({reelId:reel.id,lineId:line.id,...numerical(runtime.ReelCalcCore,reel,line,catalog)});
const recommendationResults = recommendations(runtime,reels,catalog);
write(output + '/baseline-calculations.json', results);
write(output + '/baseline-recommendations.json', recommendationResults);
const hollowPe = json('data/pe-lines.json').filter(row => /hollow|threadlock/i.test(JSON.stringify(row)));
const baseline = {date:'2026-12-10',commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
  branch:execFileSync('git',['branch','--show-current'],{cwd:root,encoding:'utf8'}).trim(),
  counts:{lines:catalog.length,braid:catalog.filter(row=>row.type==='Braid').length,mainHollow:catalog.filter(row=>/hollow|threadlock|c-?16/i.test(row.brand+' '+row.model)).length,
    pe:json('data/pe-lines.json').length,peHollow:hollowPe.length,reels:reels.length,conventional:json('data/conventional-guide-reels.json').length},
  hashes, samples, calculationCases:results.length,recommendationCases:recommendationResults.length,
  peHollowFamilies:[...new Set(hollowPe.map(row=>row.brand+' '+row.model))],
  calculationsSha256:hash(read(output+'/baseline-calculations.json')),recommendationsSha256:hash(read(output+'/baseline-recommendations.json'))};
write(directory + '/baseline.json',baseline);
console.log(JSON.stringify({commit:baseline.commit,counts:baseline.counts,calculationCases:results.length,recommendationCases:recommendationResults.length},null,2));
