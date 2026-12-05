import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here,'../../..');
const read = f => JSON.parse(fs.readFileSync(path.join(here,f),'utf8'));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const reels = read('../shimano.json');
const receipts = read('downloads.json');
const images = read('images-verified.json');
const held = read('held-excluded.json');
const canonical = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g,'');
const catalogs = ['data/reels.json','data/conventional-guide-reels.json'].flatMap(f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8')));
const sourceFields = e => Object.fromEntries(e.manufacturer_column_labels.map((h,i)=>[h,e.exact_row[i]]));
const checkedFields = ['id','brand','model','sku','manufacturer_sku','size_label','size_class','reel_type','retrieve_hand','generation','drag_system','speed_count','gear_ratio','max_drag_lb','weight_oz','line_retrieve_in','capacity_options','braid_capacity_options','published_capacity_ratings','source_url','spec_verification_sources','source_file','source_evidence','applications','editorial_intro','editorial_guidance','image_url','image_source_url','image_scope','image_alt'];
assert.equal(reels.length,47);
assert.equal(new Set(reels.map(r=>r.sku)).size,reels.length);
assert.equal(new Set(reels.map(r=>r.id)).size,reels.length);
for (const receipt of receipts) assert.equal(hash(fs.readFileSync(path.join(here,receipt.file))),receipt.sha256,receipt.file);
for (const receipt of images) assert.equal(hash(fs.readFileSync(path.join(here,receipt.local_file))),receipt.sha256,receipt.local_file);
for (const r of reels) {
  for (const key of checkedFields) assert(Object.hasOwn(r,key),`${r.sku}: ${key}`);
  assert.equal(r.brand,'Shimano');
  assert.equal(r.sku,r.manufacturer_sku);
  assert(!catalogs.some(x=>canonical(x.brand)==='SHIMANO' && [x.sku,x.manufacturer_sku].some(s=>s && canonical(s)===canonical(r.sku))),`Catalog duplicate ${r.sku}`);
  assert(!held.held.some(h=>h.sku===r.sku),`Held SKU admitted ${r.sku}`);
  assert(['saltwater_conventional','freshwater_conventional'].includes(r.reel_type));
  assert([1,2].includes(r.speed_count));
  assert(r.editorial_intro.includes(r.sku),`Introduction lacks ${r.sku}`);
  const factualIntro = (r.weight_oz > 0 && r.editorial_intro.includes(`${r.weight_oz} oz`)) ||
    (r.max_drag_lb > 0 && r.editorial_intro.includes(`${r.max_drag_lb} lb`)) ||
    (r.line_retrieve_in > 0 && r.editorial_intro.includes(`${r.line_retrieve_in} inches per crank`)) ||
    r.published_capacity_ratings.some(p=>r.editorial_intro.includes(`${p.length} ${p.unit === 'm' ? 'm' : 'yards'}`));
  assert(factualIntro,`Introduction lacks a verified numeric detail ${r.sku}`);
  assert.notEqual(r.editorial_intro,r.editorial_guidance);
  assert.equal(r.unit_conversions.length,0);
  assert(!Object.hasOwn(r,'spool_space'));
  assert(!Object.hasOwn(r,'rated_line_diameter_in'));
  const main = r.source_evidence.find(e=>e.source_url===r.source_url);
  assert(main && main.exact_row[0]===r.sku);
  const f = sourceFields(main);
  const drag = f['MAX DRAG (LB)'] || f['MAXIMUM DRAG FORCE(LB)'];
  assert.equal(r.max_drag_lb,Number(drag));
  if (r.weight_oz !== null) assert.equal(r.weight_oz,Number(f['WEIGHT (OZ)'] || f['WEIGHT(OZ)']));
  if (r.speed_count===2) assert.equal(r.line_retrieve_in,null);
  if (r.line_retrieve_in !== null) assert.equal(r.line_retrieve_in,Number(f['LINE RETRIEVE PER CRANK (IN)'] || f['LINE RETRIEVE CRANK(INCH)']));
  if (r.retrieve_by_gear) {
    assert.equal(r.speed_count,2);
    assert.equal(r.retrieve_by_gear.high,Number(f['LINE RETRIEVE PER CRANK (IN)']));
    assert.equal(r.retrieve_by_gear.low,Number(f['LINE RETRIEVE PER CRANK/LOW (IN)']));
    assert.equal(r.retrieve_evidence.derived_from_gear_ratio,false);
  }
  const options = [...r.capacity_options,...r.braid_capacity_options];
  assert(r.capacity_options.length>0);
  for (const o of options) {
    assert(['mono','braid'].includes(o.material));
    assert(o.lb>0 && o.yards>0 && o.raw && o.source_url);
    assert(!Object.hasOwn(o,'diameter_in') && !Object.hasOwn(o,'spool_space'));
    const p = r.published_capacity_ratings.find(p=>p.material===o.material && p.strengthLb===o.lb && p.length===o.yards && p.unit==='yd' && p.sourceUrl===o.source_url && p.sourceRaw===o.raw);
    assert(p,`${r.sku}: missing published option`);
  }
  for (const p of r.published_capacity_ratings) {
    assert.equal(p.dateChecked,'2026-12-05');
    assert(['m','yd'].includes(p.unit));
    const e = r.source_evidence.find(e=>e.source_url===p.sourceUrl);
    assert(e,`${r.sku}: missing capacity evidence`);
    const cell = sourceFields(e)[p.sourceColumn];
    assert(cell && cell.includes(p.sourceRaw),`${r.sku}: raw capacity not in its column`);
    const pair = `${p.diameterMm ?? p.strengthLb}-${p.length}`;
    const observed = cell.split(',').map(x=>x.trim().replace('/','-')).map(x=>x.split('-').map(Number).join('-'));
    assert(observed.includes(pair),`${r.sku}: numeric capacity mismatch ${pair}`);
    if (p.diameterMm) {
      assert.equal(e.exact_row[0],r.sku);
      assert.equal(p.sourceColumn,'LINE CAPACITY / NYLON MONO(MM-M)');
      assert.equal(p.unit,'m');
      assert.equal(p.verification_status,'verified_exact_sku_manufacturer_diameter');
    } else assert(!p.verification_status);
  }
  const image = images.find(i=>i.url===r.image_url);
  assert(image && image.status===200 && image.dimensions.width>100);
  assert.equal(r.image_sha256,image.sha256);
  if (r.image_scope==='representative_family') assert(/representative family/.test(r.image_alt));
  for (const url of [r.source_url,...r.spec_verification_sources]) assert(['fish.shimano.com','fishshop.shimano.com'].includes(new URL(url).hostname));
}
const result = {status:'passed',dateChecked:'2026-12-05',records:reels.length,exact_sku_introductions:reels.filter(r=>r.editorial_intro.includes(r.sku)).length,duplicate_skus:0,held_skus_admitted:0,source_files_hash_verified:receipts.length,image_files_hash_verified:images.length,images_covering_records:reels.length,diameter_records:reels.filter(r=>r.published_capacity_ratings.some(p=>p.diameterMm)).length,diameter_ratings:reels.flatMap(r=>r.published_capacity_ratings).filter(p=>p.diameterMm).length,exact_sku_images:reels.filter(r=>r.image_scope==='exact_sku').length,representative_family_images:reels.filter(r=>r.image_scope==='representative_family').length,scope:'Research artifact validation only; no production builder or publication run.'};
fs.writeFileSync(path.join(here,'final-validation.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
