import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url)),rd=f=>JSON.parse(fs.readFileSync(path.join(root,f)));
const group='outputs/reel-expansion-2026-11-14/',base='c2177cdc2af43084ee637965581b222fc1656fab';
const old=f=>JSON.parse(execFileSync('git',['show',base+':data/'+f+'.json'],{encoding:'utf8',cwd:root,maxBuffer:64e6}));
const [headers,...rows]=rd(group+'matrix.json'),checks=rd(group+'validation.json').checks,reels=rd('data/reels.json'),all=[...reels,...rd('data/conventional-guide-reels.json')],emb=rd('data/reel-page-embeds.json').pages,offer=rd('data/reel-affiliates.json'),lines=rd('data/lines.json');
assert.deepEqual(reels.slice(0,old('reels').length),old('reels'));
for(const [key,prior] of Object.entries(old('reel-page-embeds').pages))assert.deepEqual(emb[key],prior);
for(const [key,prior] of Object.entries(old('reel-affiliates').reels))assert.deepEqual(offer.reels[key],prior);
assert.equal(new Set(all.map(r=>r.id)).size,all.length);
assert.equal(new Set(rows.map(r=>r[4])).size,rows.length);
assert.equal(rows.length,checks.length);
const f=path.join(root,'js/calculator-core.js'),v={window:{}};vm.runInNewContext(fs.readFileSync(f,'utf8'),v);const core=v.window.ReelCalcCore;
const oldPages=new Set(Object.keys(old('reel-page-embeds').pages));
let diameterChecks=0,capacityChecks=0,backingChecks=0;
for(const row of rows){
 const item=Object.fromEntries(headers.map((h,i)=>[h,row[i]])),s=row[4],id=emb[s].reelId,r=all.find(x=>x.id===id);assert(r);
 assert.equal(item.MPN,r.sku);assert.equal(item.Visible,'No');assert.equal(item['Product Type [Non Editable]'],'SERVICE');assert.equal(item['Product Page'],'reel-pages');assert.equal(row.length,28);
 assert.equal(item['Product ID [Non Editable]'],'');assert(!/\bNaN\b|undefined|null lb|\b0 lb|REPLACE_ME|\bnull yards\b/.test(item.Description),s);
 assert(item.Description.includes('FAQs')&&item.Description.includes('<table>')&&item.Description.includes(r.source_url.replaceAll('&','&amp;')),s);
 assert.equal(new URL(offer.reels[id].offers.amazon.reel.url).searchParams.get('tag'),offer.retailers.amazon.affiliateTag);
 assert(!oldPages.has(s));
 for(const type of ['Monofilament','Braid','Fluorocarbon'])for(const mm of [.18,.32,.42]){
  const l={type,lb:20,dia_in:mm/25.4,custom_line:true},b={type:'Monofilament',lb:10,dia_in:.012};
  const full=core.calculateFullSpoolCapacity(r,l,{lineCatalog:lines}),d=core.manufacturerDiameterBasis(r,l);
  assert(Number.isFinite(full)&&full>0,r.sku);
  if(d){assert.equal(d.anchor.material,type==='Braid'?'braid':'mono');assert(Math.abs(d.capacityYards-full)<full*1e-8);diameterChecks++;}
  const basis=core.capacityBasisForActualLine(r,l,lines),bb=core.capacityBasisForActualLine(r,b,lines),calc=core.calculateActualLineCalibratedBacking(r,l,basis.capacityYards/2,b,lines);
  assert(Math.abs(calc.backingYards-bb.capacityYards/2)<bb.capacityYards*1e-8,r.sku);capacityChecks++;backingChecks++;
 }
}
console.log(JSON.stringify({pages:rows.length,originalCatalogPreserved:old('reels').length,capacityChecks,diameterChecks,backingChecks}));
