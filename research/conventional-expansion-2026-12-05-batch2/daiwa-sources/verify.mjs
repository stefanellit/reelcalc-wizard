import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const batch = path.dirname(here), root = path.resolve(batch, '../..');
const read = file => JSON.parse(fs.readFileSync(file));
const reels = read(path.join(batch, 'daiwa.json'));
const data = read(path.join(here, 'reels-specs.json')).valueRanges[0].values;
const existing = ['data/reels.json', 'data/conventional-guide-reels.json'].flatMap(file => read(path.join(root, file)));
const normal = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const required = ['id','brand','model','sku','manufacturer_sku','size_label','size_class','reel_type','retrieve_hand','generation','notes','drag_system','speed_count','gear_ratio','max_drag_lb','weight_oz','line_retrieve_in','capacity_options','braid_capacity_options','published_capacity_ratings','source_url','spec_verification_sources','source_file','source_evidence','applications','editorial_intro','editorial_guidance','image_url','image_source_url','image_scope','image_alt'];
for (const r of reels) {
  for (const key of required) assert(Object.hasOwn(r,key), `${r.sku}: missing ${key}`);
  assert.equal(r.brand, 'Daiwa');
  assert(['saltwater_conventional','freshwater_conventional'].includes(r.reel_type));
  assert(!existing.some(e => e.id === r.id || (normal(e.brand) === 'daiwa' && [e.sku,e.manufacturer_sku].some(s => normal(s) === normal(r.sku)))));
  const row = data[Number(r.source_evidence.json_pointer.split('/').at(-1))];
  assert.equal(row[1], r.sku);
  for (const [field,col,material] of [['capacity_options',10,'mono'],['braid_capacity_options',12,'braid']]) {
    assert.deepEqual(r[field].map(c=>c.raw),row[col].split(',').map(s=>s.trim()));
    for (const c of r[field]) {
      const [lb,yards] = c.raw.split(/[/-]/).map(Number);
      assert.equal(c.material,material); assert.equal(c.lb,lb); assert.equal(c.yards,yards);
      assert.equal(c.source_url,r.source_url);
      assert(!Object.hasOwn(c,'diameter_in') && !Object.hasOwn(c,'spool_space'));
    }
  }
  assert(r.capacity_options.length > 0);
  assert.equal(r.published_capacity_ratings.length,r.capacity_options.length+r.braid_capacity_options.length);
  for (const c of r.published_capacity_ratings) {assert.equal(c.dateChecked,'2026-12-05');assert.equal(c.unit,'yd');assert(c.strengthLb > 0 && c.length > 0);assert(!c.diameterMm);}
  if (r.speed_count===2) {assert.equal(r.line_retrieve_in,null);assert.equal(r.retrieve_by_gear.high,Number(row[7]));assert.equal(r.retrieve_by_gear.low,Number(row[8]));}
  assert.equal(r.image_scope,'representative_family');
  assert(/representative family/.test(r.image_alt));
  assert(fs.existsSync(path.join(root,r.source_file)));
  assert(fs.existsSync(path.join(root,r.source_evidence.page_file)));
  assert(r.editorial_intro!==r.editorial_guidance);
  assert(r.editorial_intro.includes(r.sku));
}
assert.equal(new Set(reels.map(r=>normal(r.brand+' '+r.model+' '+r.size_label))).size,reels.length,'Repeated brand/model/size');
const receipts=[];
if(process.argv.includes('--images')) {
  const imageDir=path.join(here,'images');fs.mkdirSync(imageDir,{recursive:true});
  for(const url of new Set(reels.map(r=>r.image_url))) {
    const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
    assert.equal(response.status,200,url);
    assert(response.headers.get('content-type')?.startsWith('image/'));
    const bytes=Buffer.from(await response.arrayBuffer());assert(bytes.length>1000);
    const hash=crypto.createHash('sha256').update(bytes).digest('hex');
    const ext=path.extname(new URL(url).pathname)||'.img';
    const file=path.join(imageDir,hash.slice(0,16)+ext);fs.writeFileSync(file,bytes);
    receipts.push({url,status:response.status,content_type:response.headers.get('content-type'),bytes:bytes.length,sha256:hash,local_file:path.relative(root,file).replaceAll('\\','/'),dateChecked:'2026-12-05'});
  }
  fs.writeFileSync(path.join(here,'image-validation.json'),JSON.stringify(receipts,null,2)+'\n');
}
console.log(JSON.stringify({status:'passed',records:reels.length,exact_source_capacity_order:true,duplicate_skus:0,diameter_anchors:0,verified_family_images:receipts.length},null,2));
