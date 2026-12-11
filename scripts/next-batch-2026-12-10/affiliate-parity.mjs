import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {root,json,read} from '../offshore-hollow-core/common.mjs';
const output='outputs/next-batch-2026-12-10';
function load(source){const window={};vm.runInNewContext(source,{window,URL,Array,Number,String,Math});return window.ReelCalcAffiliateLinks;}
const old=load(read(`${output}/originals/js/affiliate-links.js`)), current=load(read('js/affiliate-links.js'));
const oldData=json(`${output}/originals/data/reel-affiliates.json`),newData=json('data/reel-affiliates.json');
let oldCases=0,newCases=0;
for(const line of json(`${output}/originals/data/lines.json`))for(const requiredYards of [50,150,350,1000]){
  const args={line,requiredYards,spoolYards:line.spool_sizes_yd?.[0]};
  assert.equal(JSON.stringify(current.buildRecommendedLineOffer({...args,affiliateData:newData})),JSON.stringify(old.buildRecommendedLineOffer({...args,affiliateData:oldData})),line.id);
  oldCases++;
}
for(const line of json('data/lines.json').filter(l=>l.id.startsWith('toray-trout-real-fighter-fluoro-'))){
  const offer=current.buildRecommendedLineOffer({line,requiredYards:50,spoolYards:line.spool_sizes_yd[0],affiliateData:newData});
  assert(offer?.query.includes(line.lb+' lb'),line.id);
  assert.equal(new URL(offer.url).searchParams.get('tag'),'reelcalc-20');
  newCases++;
}
const report={passed:true,oldOfferCasesUnchanged:oldCases,exactNewFractionalStrengthCases:newCases,affiliateTag:'reelcalc-20'};
fs.writeFileSync(path.join(root,output,'affiliate-parity.json'),JSON.stringify(report,null,2)+'\n');
console.log(report);
