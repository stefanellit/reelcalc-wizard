import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(dir, '../../..');
const read = p => JSON.parse(fs.readFileSync(p));
const records = read(path.join(dir, '../okuma.json'));
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const key = r => [r.brand, r.model, r.size_label].map(norm).join('|');
const files = ['data/conventional-guide-reels.json', 'data/reels.json'];
const catalogs = files.map(f => JSON.parse(execFileSync('git', ['show', `2df16ba:${f}`], {cwd:repo, maxBuffer:30000000})));
const existing = catalogs.flat().filter(r => norm(r.brand) === 'OKUMA');
const existingSkus = new Set(existing.flatMap(r => [r.sku, r.manufacturer_sku]).filter(Boolean).map(norm));
const existingKeys = new Set(existing.map(key));
const held = read(path.join(dir, 'held.json'));
const rejected = new Set([...held.held, ...held.excluded].map(r => norm(r.sku)));
const manifest = read(path.join(dir, 'manifest.json'));
const required = ['id','brand','model','sku','manufacturer_sku','size_label','size_class','reel_type','retrieve_hand','generation','notes','drag_system','speed_count','gear_ratio','max_drag_lb','weight_oz','line_retrieve_in','capacity_options','braid_capacity_options','published_capacity_ratings','source_url','spec_verification_sources','source_file','source_evidence','applications','editorial_intro','editorial_guidance','image_url','image_source_url','image_scope','image_alt'];
assert.equal(records.length, 63);
for (const identity of ['id', 'sku']) assert.equal(new Set(records.map(r => norm(r[identity]))).size, records.length, identity);
assert.equal(new Set(records.map(key)).size, records.length, 'normalized display/path identity');
let monoCount = 0, braidCount = 0, diameterCount = 0;
for (const r of records) {
  for (const field of required) assert(Object.hasOwn(r, field), `${r.sku}: ${field}`);
  assert(!existingSkus.has(norm(r.sku)), `${r.sku}: existing SKU`);
  assert(!existingKeys.has(key(r)), `${r.sku}: existing URL identity`);
  assert(!rejected.has(norm(r.sku)), `${r.sku}: held/excluded admitted`);
  assert.equal(r.sku, r.manufacturer_sku);
  assert.equal(r.size_label, r.sku.replace(/^[^-]+-/, ''));
  assert(['freshwater_conventional', 'saltwater_conventional'].includes(r.reel_type));
  assert(r.editorial_intro.includes(r.sku));
  assert.notEqual(r.editorial_intro, r.editorial_guidance);
  assert(!Object.hasOwn(r, 'spool_space'));
  assert.deepEqual(r.unit_conversions, []);
  assert(r.capacity_options.length > 0);
  assert.equal(r.image_scope, 'representative_family');
  assert.match(r.image_alt, /Representative.*not an exact-size/);
  const p = read(path.join(repo, r.source_evidence[0].extracted_file));
  const raw = p.variants.find(v => v.sku === r.sku)?.metafields;
  assert(raw, `${r.sku}: exact manufacturer row`);
  const extracted = read(path.join(dir, path.basename(r.source_file).replace('.html', '.extracted.json')));
  assert(extracted.images.some(u => u.replace(/^http:/,'https:') === r.image_url));
  if (r.weight_oz !== null) {
    assert.match(raw.weight_oz, /^\d+(?:\.\d+)?(?:-?oz)?$/);
    assert.equal(r.weight_oz, Number(raw.weight_oz.replace(/-?oz$/, '')), `${r.sku}: reel weight`);
  }
  if (r.gear_ratio !== null) assert.equal(r.gear_ratio, raw.gear_ratio);
  assert.equal(r.retrieve_hand, raw.retrieve);
  if (r.speed_count === 2) assert.equal(r.line_retrieve_in, null);
  if (r.line_retrieve_in !== null) {
    assert(r.ipt_verified && r.ipt_source_url === r.source_url);
    assert(raw.line_retrieve.includes(String(r.line_retrieve_in)) && /["']/.test(raw.line_retrieve));
  }
  if (r.retrieve_by_gear) {
    assert(r.retrieve_by_gear_verified && r.retrieve_by_gear_source_url === r.source_url);
    assert.deepEqual([r.retrieve_by_gear.high, r.retrieve_by_gear.low], raw.line_retrieve.match(/\d+(?:\.\d+)?/g).map(Number));
  }
  const options = [...r.capacity_options, ...r.braid_capacity_options];
  monoCount += r.capacity_options.length;
  braidCount += r.braid_capacity_options.length;
  for (const c of options) {
    assert(c.lb > 0 && c.yards > 0);
    assert(r.spec_verification_sources.includes(c.source_url));
    const clean = s => s.replace(/[\s,]/g, '');
    if (c.source_url === r.source_url) {
      const source = c.material === 'mono' ? raw.line_capacity : raw.braid_line_capacity;
      assert(clean(source).includes(clean(c.raw)), `${r.sku}: raw capacity`);
    } else {
      const text = fs.readFileSync(path.join(dir,'catalog-web-44-49.txt'),'utf8');
      const line = text.split('\n').find(s => s.replace(/\*/g,'').toUpperCase().includes(r.sku.toUpperCase()+' '));
      assert(line && clean(line).includes(clean(c.raw)), `${r.sku}: exact catalog capacity`);
    }
    const pair = c.raw.match(/^(\d+)\s*\/\s*(\d+)/);
    if (pair) assert.deepEqual([c.yards,c.lb], [+pair[1],+pair[2]]);
  }
  const strength = r.published_capacity_ratings.filter(c => c.strengthLb !== undefined);
  assert.deepEqual(strength.map(c => [c.material,c.strengthLb,c.length,c.unit,c.sourceRaw]), options.map(c => [c.material,c.lb,c.yards,'yd',c.raw]));
  for (const c of r.published_capacity_ratings) {
    assert.equal(c.dateChecked, '2026-12-05');
    assert(r.spec_verification_sources.includes(c.sourceUrl));
    if (c.diameterMm !== undefined) {
      diameterCount++;
      assert(['CV-15DB','CV-15DLB'].includes(r.sku));
      assert.equal(c.verification_status, 'verified_exact_sku_manufacturer_diameter');
      assert.equal(c.unit, 'm');
      assert(c.sourceRaw.includes('mm/M') && c.sourceRaw.includes(c.diameterMm.toFixed(2)+'/'+c.length));
    } else assert(!c.verification_status);
  }
  for (const e of r.source_evidence) {
    assert(fs.existsSync(path.join(repo, e.source_file)));
    if (e.extracted_file) assert(fs.existsSync(path.join(repo, e.extracted_file)));
  }
  const detail = r.editorial_numeric_detail;
  assert(r.editorial_intro.includes(String(detail.value)));
  if (detail.field === 'capacity_options') assert(r.capacity_options.some(c => c.yards === detail.value && c.lb === detail.strength_lb && c.raw === detail.source_raw));
  else assert.equal(r[detail.field], detail.value);
  // Mirror the existing gold-template numeric fallback without running its publishing builder.
  const exactCapacity = r.published_capacity_ratings.some(c => {
    const length = new RegExp(`\\b${c.length}[ -]+(?:yards?|yds?|m(?:eters?)?)\\b`, 'i');
    const strength = c.strengthLb && new RegExp(`\\b${c.strengthLb}\\s*(?:lb|pounds?)\\b`, 'i');
    return length.test(r.editorial_intro) && strength?.test(r.editorial_intro);
  });
  assert(exactCapacity || [r.weight_oz,r.line_retrieve_in,r.max_drag_lb].some(n => n > 0 && r.editorial_intro.includes(String(n))), r.sku+' numeric gold intro gate');
}
for (const m of manifest) {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,m.file))).digest('hex'),m.sha256,m.file+' evidence hash');
}
const result = {status:'PASS', checked_date:'2026-12-05', records:records.length, catalog_counts:Object.fromEntries(files.map((f,i)=>[f,catalogs[i].length])), existing_sku_collisions:0, normalized_path_collisions:0, exact_sku_intros:63, published_numeric_detail_intros:63, mono_ratings:monoCount, braid_ratings:braidCount, diameter_ratings:diameterCount, raw_evidence_hashes_checked:manifest.length, source_checks:'Exact source rows, capacity order and values, image URL provenance, evidence paths, date/status restrictions, held exclusions, non-null weight, pickup units, two-speed scalar nulls'};
fs.writeFileSync(path.join(dir,'audit.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
