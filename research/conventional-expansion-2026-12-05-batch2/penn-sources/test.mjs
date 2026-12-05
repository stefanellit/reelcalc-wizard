import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dir, root, read, norm, pairs, prior } from './research.mjs';

const reels = read(path.resolve(dir, '../penn.json'));
const held = read(path.join(dir, 'held.json'));
const manifest = read(path.join(dir, 'manifest.json'));
const checks = [];
function check(name, fn) { fn(); checks.push(name); }
check('JSON array and required complete record keys', () => {
  assert(Array.isArray(reels) && reels.length > 0);
  for (const r of reels) for (const key of ['id','brand','model','sku','manufacturer_sku','size_label','size_class','reel_type','retrieve_hand','generation','notes','drag_system','speed_count','gear_ratio','max_drag_lb','weight_oz','line_retrieve_in','capacity_options','braid_capacity_options','published_capacity_ratings','source_url','spec_verification_sources','source_file','source_evidence','applications','editorial_intro','editorial_guidance','image_url','image_source_url','image_scope','image_alt']) assert(key in r, `${r.sku}: ${key}`);
});
check('No SKU, ID or display-name duplicates, including existing catalogs', () => {
  const keys = new Set(prior.flatMap(r => [r.sku, r.manufacturer_sku].filter(Boolean).map(norm)));
  const ids = new Set(prior.map(r => r.id));
  const names = new Set(prior.map(r => norm(r.brand + ' ' + r.model + ' ' + r.size_label)));
  for (const r of reels) {
    for (const key of [r.sku, r.manufacturer_sku].map(norm)) { assert(!keys.has(key), key); keys.add(key); }
    assert(!ids.has(r.id)); ids.add(r.id);
    const name = norm(r.brand + ' ' + r.model + ' ' + r.size_label); assert(!names.has(name)); names.add(name);
  }
});
check('Held records and excluded categories absent', () => {
  for (const r of reels) {
    assert(!held.some(h => h.manufacturer_sku === r.manufacturer_sku));
    assert(r.brand === 'PENN' && r.reel_type === 'saltwater_conventional');
    assert(!/electric|spinning|low.profile/i.test(r.model));
  }
});
check('All raw archives match recorded SHA-256 and source paths exist', () => {
  for (const m of Object.values(manifest)) {
    assert(m.ok, m.file);
    const buf = fs.readFileSync(path.join(dir, m.file));
    assert.equal(buf.length, m.bytes, m.file);
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), m.sha256, m.file);
  }
  for (const r of reels) for (const e of r.source_evidence.raw_sources) {
    for (const key of ['raw_page_file','extracted_file','raw_product_json_file']) if (e[key]) assert(fs.existsSync(path.join(root, e[key])), e[key]);
  }
});
check('Every admitted capacity tuple occurs in exact-SKU source evidence', () => {
  for (const r of reels) {
    assert(r.capacity_options.length || r.published_capacity_ratings.some(p => p.material === 'mono' && p.diameterMm));
    for (const p of r.published_capacity_ratings) {
      assert.equal(p.dateChecked, '2026-12-05');
      assert(p.length > 0 && ['yd','m'].includes(p.unit));
      const evidence = r.source_evidence.raw_sources.filter(e => e.source_url === p.sourceUrl);
      assert(evidence.length, `${r.sku}: unrouted source`);
      const fields = evidence.flatMap(e => Object.entries(e.exact_variant_specs).filter(([k]) => k.toLowerCase().startsWith(p.material + ' capacity')));
      assert(fields.some(([k, v]) => {
        if (p.diameterMm ? !/mm/i.test(k) : /mm/i.test(k)) return false;
        return pairs(v).some(pair => pair.first === p.length && pair.second === (p.diameterMm || p.strengthLb) && pair.raw === p.sourceRaw);
      }), `${r.sku}: source tuple ${JSON.stringify(p)}`);
      if (p.diameterMm) assert.equal(p.verification_status, 'verified_exact_sku_manufacturer_diameter');
      else assert(!p.verification_status, `${r.sku}: strength-only row mislabeled as diameter verified`);
    }
    for (const [material, options] of [['mono',r.capacity_options],['braid',r.braid_capacity_options]]) {
      for (const o of options) assert(r.published_capacity_ratings.some(p => p.material === material && p.strengthLb === o.lb && p.unit === 'yd' && p.length === o.yards && p.sourceRaw === o.raw && p.sourceUrl === o.source_url));
    }
  }
});
check('All admitted diameter rows are monotonic within their cited source and material', () => {
  for (const r of reels) {
    const groups = new Map();
    for (const p of r.published_capacity_ratings.filter(p => p.diameterMm)) {
      const key = p.sourceUrl + '|' + p.material;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    for (const rows of groups.values()) for (const a of rows) for (const b of rows) {
      if (a.diameterMm < b.diameterMm) assert(a.length >= b.length, `${r.sku}: reversed diameter capacity`);
    }
  }
});
check('Optional unknowns remain null and no synthetic diameter/spool-space fields exist', () => {
  for (const r of reels) {
    for (const key of ['spool_space','rated_line_diameter_in','diameter_in','capacity_yards']) assert(!(key in r));
    for (const o of r.capacity_options) assert(!('diameter_in' in o) && !('spool_space' in o));
    if (r.speed_count === 2) assert.equal(r.line_retrieve_in, null);
    if (r.retrieve_by_gear) {
      assert(r.retrieve_by_gear_verified && r.retrieve_by_gear_evidence.unit === 'inches per handle turn');
      assert(fs.existsSync(path.join(root, r.retrieve_by_gear_evidence.local_file)));
      assert(r.spec_verification_sources.includes(r.retrieve_by_gear_source_url));
    }
    if (r.weight_oz !== null) assert(r.source_evidence.raw_sources.some(e => e.variant_title?.includes(r.weight_oz + ' oz')));
  }
});
check('All 109 intros have SKU plus an actual published numeric detail', () => {
  for (const r of reels) {
    assert(r.editorial_intro.includes(r.sku));
    const capacity = r.published_capacity_ratings.some(p => r.editorial_intro.includes(p.length + (p.unit === 'm' ? ' m' : ' yards')));
    const weight = r.weight_oz > 0 && r.editorial_intro.includes(String(r.weight_oz)) && /ounce| oz/.test(r.editorial_intro);
    const retrieve = r.line_retrieve_in > 0 && r.editorial_intro.includes(String(r.line_retrieve_in)) && /inch/.test(r.editorial_intro);
    assert(capacity || weight || retrieve, r.sku);
    assert(r.editorial_guidance[0].length > 40 && r.editorial_guidance[0] !== r.editorial_intro);
  }
});
check('Representative photo labels and manufacturer URLs preserved', () => {
  for (const r of reels) {
    assert(r.image_url.startsWith('https://cdn.shopify.com/'));
    assert.equal(r.image_scope, 'representative_family');
    assert(r.image_alt.startsWith('Representative PENN '));
    assert(r.spec_verification_sources.includes(r.source_url));
  }
});
const result = { passed: true, admitted: reels.length, checks, sourceArchives: Object.keys(manifest).length, outputSha256: crypto.createHash('sha256').update(fs.readFileSync(path.resolve(dir, '../penn.json'))).digest('hex') };
fs.writeFileSync(path.join(dir, 'test-results.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
