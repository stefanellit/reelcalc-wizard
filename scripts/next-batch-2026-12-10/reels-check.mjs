import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const out='outputs/next-batch-2026-12-10',dir='research/next-batch-2026-12-10';
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const write=(p,v)=>fs.writeFileSync(path.join(root,p),JSON.stringify(v,null,2)+'\n');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const manifest=read(dir+'/reels-manifest.json'),reels=read('data/reels.json'),old=read(out+'/originals/data/reels.json'),lines=read('data/lines.json');
const evidence=read('data/reel-diameter-evidence.json'),oldEv=read(out+'/originals/data/reel-diameter-evidence.json');
const ss={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'js/calculator-core.js'),'utf8'),ss);const core=ss.window.ReelCalcCore;
const oldMap=new Map(old.map(r=>[r.id,r])),newIds=new Set(manifest.filter(r=>r.isNewCatalogRecord).map(r=>r.reelId));
assert.equal(newIds.size,29);assert.equal(reels.length-old.length,29);
assert.deepEqual(read('data/reel-pages.json'),read(out+'/originals/data/reel-pages.json'));
for(const r of old){if(r.id!==manifest.find(x=>x.group===2).reelId)assert.deepEqual(reels.find(x=>x.id===r.id),r);}
for(const [id,row] of Object.entries(oldEv.sources))assert.deepEqual(evidence.sources[id],row);
const oldEmb=read(out+'/reels-original-embeds.json'),newEmb=read('data/reel-page-embeds.json');
for(const [slug,row] of Object.entries(oldEmb.pages))assert.deepEqual(newEmb.pages[slug],row);
const aff=read('data/reel-affiliates.json'),oldAff=read(out+'/originals/data/reel-affiliates.json');
for(const [id,row] of Object.entries(oldAff.reels))assert.deepEqual(aff.reels[id],row);
let capacityChecks=0,diameterChecks=0,ratings=0;
for(const m of manifest) {
  const r=reels.find(r=>r.id===m.reelId);assert(r);assert(core.isReelReady(r));
  assert.equal(sha(fs.readFileSync(path.join(root,m.image.file))),m.image.sha256);
  assert.equal(r.sku,m.sku);assert.equal(r.capacity_status,'ready');
  assert(!/abu/i.test(r.brand));
  for(const row of m.ratings){assert(row.length>0);if(row.peNumber)assert(!row.diameterMm&&!row.strengthLb);ratings++;}
  for(const anchor of r.manufacturer_capacity_ratings||[]) {
    assert.equal(anchor.material,'mono');assert(anchor.calculation_eligible);
    const ev=evidence.sources[anchor.id].raw;
    assert.equal(sha(fs.readFileSync(path.join(root,ev.evidence_file))),ev.source_sha256);
  }
  for(const type of ['Mono','Fluorocarbon','Braid'])for(const mm of [.11,.17,.23,.36,.49]) {
    const line={type,lb:10,dia_in:mm/25.4};
    const result=core.calculateFullSpoolCapacity(r,line);assert(Number.isFinite(result)&&result>0,m.sku+' '+type+' '+mm);
    const basis=core.manufacturerDiameterBasis(r,line);
    if(r.manufacturer_capacity_ratings?.length&&type!=='Braid') {
      assert.equal(basis.type,'manufacturer-diameter');assert.equal(basis.material,'mono');
      const ref=basis.anchor.normalized;const expected=(ref.capacity_meters/.9144)*(ref.diameter_mm/mm)**2;
      assert(Math.abs(result-expected)<1e-6);diameterChecks++;
    }else assert.equal(basis,null);
    capacityChecks++;
  }
  const offer=aff.reels[r.id].offers.amazon.reel;
  assert.equal(offer.matchType,'search');assert.equal(offer.verifiedExact,false);
  const u=new URL(offer.url);assert.equal(u.hostname,'www.amazon.com');assert.equal(u.pathname,'/s');assert.equal(u.searchParams.get('tag'),oldAff.retailers.amazon.affiliateTag);assert(u.searchParams.get('k').includes(r.sku));
}
const kvd=reels.find(r=>r.id===manifest.find(x=>x.group===2).reelId),oldKvd=oldMap.get(kvd.id);
assert(!kvd.manufacturer_capacity_ratings?.length,'KVD .011 must not become verified manufacturer diameter');
for(const line of lines.filter(l=>core.isLineReady(l))) {
  assert.equal(core.calculateFullSpoolCapacity(kvd,line),core.calculateFullSpoolCapacity(oldKvd,line));capacityChecks++;
}
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const contact=`<!doctype html><html><meta charset="utf-8"><title>Approved reel image review</title><style>body{font:14px Arial;margin:20px;background:#fff;color:#171717}main{display:grid;grid-template-columns:repeat(5,1fr);gap:16px}figure{margin:0;border-bottom:1px solid #ccc;padding:6px}img{width:190px;height:190px;object-fit:contain;max-width:100%}figcaption{min-height:60px;line-height:1.4}</style><h1>Approved Reel Photographs</h1><main>${manifest.map(m=>`<figure><img src="/${m.image.file}" alt="${escape(m.name)}"><figcaption>${escape(m.name)}<br>${escape(m.sku)}<br>${m.image.scope}</figcaption></figure>`).join('')}</main></html>`;
fs.writeFileSync(path.join(root,out,'reels-image-review.html'),contact);
const server=http.createServer((req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(p==='/')p='/'+out+'/reels-image-review.html';const f=path.resolve(root,'.'+p);if(!f.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}try{const bytes=fs.readFileSync(f);res.setHeader('Content-Type',f.endsWith('.png')?'image/png':f.endsWith('.jpg')?'image/jpeg':'text/html');res.end(bytes);}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('img').last().waitFor();
  await page.waitForFunction(()=>Array.from(document.images).every(i=>i.complete));
  const photos=await page.locator('img').evaluateAll(nodes=>nodes.map(i=>({alt:i.alt,width:i.naturalWidth,height:i.naturalHeight,loaded:i.complete&&i.naturalWidth>0})));
  assert.equal(photos.length,30);assert(photos.every(x=>x.loaded));
  await page.screenshot({path:path.join(root,out,'reels-image-review.png'),fullPage:true});
  write(out+'/reels-static-checks.json',{pages:30,catalogAdded:29,originalOtherReelsUnchanged:true,oldEvidenceUnchanged:true,oldEmbedsUnchanged:true,publicRegistryUnchanged:true,affiliateTagsPreserved:true,amazonSearchOnly:true,publishedRatingRows:ratings,capacityChecks,nonmatchingDiameterChecks:diameterChecks,kvdAllLineCapacitiesUnchanged:true,photos});
  console.log(JSON.stringify({pages:30,ratings,capacityChecks,nonmatchingDiameterChecks:diameterChecks,loadedImages:photos.length}));
} finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
