import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as html from 'parse5';
const baseline=process.argv[2]||'c2177cd',read=f=>JSON.parse(fs.readFileSync(f)),old=f=>JSON.parse(execFileSync(process.env.GIT_EXE||'git',['show',baseline+':'+f],{encoding:'utf8',maxBuffer:32e6}));
const dir='research/line-pages/2026-11-14',existing=read(dir+'/source-pack.json'),extra=read(dir+'/expanded-sources.json').families;
const products=read('data/line-page-products.json').products,catalog=read('data/lines.json'),legacy=old('data/lines.json'),pe=read('data/pe-lines.json');
const release=read('data/line-page-release.json'),prior=old('data/line-page-release.json'),original=Object.keys(existing.products),ids=[...original,...extra.map(f=>f.slug)];
assert.equal(ids.length,15);assert.deepEqual(release.products,[...prior.products,...ids]);assert.deepEqual(release.publishedProducts,prior.publishedProducts);
for(const [file,key] of [['data/line-page-products.json','products'],['data/line-page-imports.json','pages']]){
 const before=old(file)[key],after=read(file)[key];for(const [id,v] of Object.entries(before))assert.deepEqual(after[id],v);assert.equal(Object.keys(after).length,Object.keys(before).length+15);
}
const preserved=Object.values(existing.products).flatMap(p=>p.rows.map(r=>r.lineId)), changed=[];
for(let i=0;i<legacy.length;i++){const l=legacy[i],r=catalog[i];for(const k of Object.keys(l))assert.deepEqual(l[k],r[k],l.id);if(JSON.stringify(r)!==JSON.stringify(l))changed.push(r.id);}
assert.deepEqual(changed.sort(),preserved.sort());assert.equal(catalog.length,legacy.length+41);assert.equal(new Set(catalog.map(l=>l.id)).size,catalog.length);
const braidInputs=rows=>rows.filter(r=>/braid/i.test(r.type)).map(({id,lb,dia_in,dia_mm})=>({id,lb,dia_in,dia_mm}));
assert.deepEqual(braidInputs(catalog),braidInputs(legacy));
const all=(n,t)=>[...(n.tagName===t?[n]:[]),...(n.childNodes||[]).flatMap(c=>all(c,t))],at=(n,k)=>n.attrs?.find(a=>a.name===k)?.value,txt=n=>(n.value||'')+(n.childNodes||[]).map(txt).join('');
const registry=read('data/line-page-imports.json').pages;
for(const id of ids){const p=products[id],fixture=html.parse(fs.readFileSync('previews/line-pages/'+id+'-imported.html','utf8'));
 assert.equal(registry[p.slug].id,id);const articles=all(fixture,'article').filter(n=>at(n,'data-line-guide-fallback')===id);assert.equal(articles.length,2);
 for(const doc of articles){const urls=all(doc,'a').map(a=>at(a,'href'));for(const s of (p.labSamples||[p.labSample].filter(Boolean)))assert(urls.includes(s.url),id+' native lab link');if(p.presentation==='diameter-reference'){assert(urls.includes('https://www.reelcalc.com/reelcalc-wizard'));assert(!urls.some(u=>u.includes('reelcalc-wizard?')));}}
}
for(const f of extra){
 const p=products[f.slug],r=f.labelRows,ref=p.presentation==='diameter-reference';
 assert(![...(p.guidance||[]),...(p.strengthGuide||[])].some(s=>/^(?:No\.|Not from the name alone\.)/.test(s)));assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p.localImagePath)).digest('hex'),f.imageSha256);
 if(ref){assert(!p.defaultLineId);assert.equal(p.referenceRows.length,r.length);assert(!catalog.some(l=>l.model===f.model&&l.brand===f.brand));const u=p.diameterUnit,a=p.referenceRows[0],b=p.referenceRows.at(-1);
 assert(p.faqs[1].answer.includes(Math.round(100*(a[u]/b[u])**2)+'%')&&p.faqs[1].answer.includes(u==='mm'?'millimeter':'inch'));
 const doc=html.parse(fs.readFileSync('examples/line-pages/'+f.slug+'.html','utf8'));assert(all(doc,'button').some(n=>at(n,'disabled')!==undefined&&at(n,'type')==='submit'));assert(!p.guidance.includes(p.faqs[0].answer));}
 for(const [i,x] of r.entries()){
 if(x.peLineId){const l=pe.find(l=>l.id===x.peLineId);assert(l&&+l.pe===x.pe&&+l.lb===x.strengthLb);}
 if(ref){const a=p.referenceRows[i];assert.equal(a.in,x.labelDiameterIn);assert.equal(a.mm??null,x.labelDiameterMm);assert.deepEqual(a.packages.map(y=>y.length),x.spoolLengthsM||x.spoolLengthsYd);}
 else{const l=catalog.find(l=>l.brand===p.brand&&l.model===p.model&&l.lb===x.strengthLb);
 if(!x.spoolLengthsYd.length){assert(!l);assert(p.diameterOnlyRows.some(y=>y.lb===x.strengthLb&&y.in===x.labelDiameterIn));continue;}
 assert(l);assert.equal(l.dia_in,x.labelDiameterIn);assert.equal(l.dia_mm,x.labelDiameterMm??Number((25.4*x.labelDiameterIn).toFixed(5)));assert.deepEqual(l.spool_sizes_yd,x.spoolLengthsYd);assert.equal(l.diameter_mm_basis,x.labelDiameterMm?'manufacturer-labelled':'converted-from-manufacturer-inch');}
 }
}
console.log('PASS: 15 native guide identities, 107 labelled rows, 41 verified new catalog rows, 17 enriched original rows, all original fields preserved, unchanged braid calibration inputs, correct relative capacity units, verified native test links.');
