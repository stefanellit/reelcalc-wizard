import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {read,json,write,loadCore,allReels,output} from './common.mjs';

const original=json(output+'/originals/data/lines.json'),lines=json('data/lines.json');
const before=loadCore(read(output+'/originals/js/calculator-core.js')).ReelCalcCore;
const after=loadCore().ReelCalcCore;
const reels=allReels(),fingerprint=createHash('sha256');
let checks=0;
for(const [index,reel] of reels.entries()){
  for(const line of original){
    const expected=before.calculateFullSpoolCapacity(reel,line,{lineCatalog:original});
    const actual=after.calculateFullSpoolCapacity(reel,line,{lineCatalog:lines});
    assert.equal(actual,expected,reel.id+'/'+line.id);
    fingerprint.update(JSON.stringify([reel.id,line.id,actual])+'\n');
    checks++;
  }
  if((index+1)%256===0) console.log(`Matched ${index+1}/${reels.length} reels; ${checks} original reel/line combinations.`);
}
const result={passed:true,date:'2026-12-10',reels:reels.length,originalLines:original.length,existingCapacityParityCases:checks,
  resultsSha256:fingerprint.digest('hex'),formulaChanges:0,newPackingMultiplier:false,roundingOfComparison:false};
write(output+'/full-parity-results.json',result);
console.log(JSON.stringify(result,null,2));
