import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {editorial} from './editorial.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const batch = path.dirname(here);
const root = path.resolve(batch, '../..');
const relative = 'research/conventional-expansion-2026-12-05-batch2/daiwa-sources/';
const read = file => JSON.parse(fs.readFileSync(path.join(here, file), 'utf8'));
const save = (name, data) => fs.writeFileSync(path.join(here, name), JSON.stringify(data, null, 2) + '\n');
const date = '2026-12-05';
const sheetUrl = 'https://daiwa-us-sheets-proxy.devotedigital.workers.dev/sheets/specs?ranges=REELS!A1:Z100000';
const catalogUrl = 'https://issuu.com/daiwaus/docs/daiwa-2020-catalog';
const catalogImage = n => `https://image.isu.pub/260721143025-9a9fb235f247c2a6fd4d997578bc20fe/jpg/page_${n}.jpg`;
const products = new Map(['saltwater-conventional-reels.json', 'line-counter-reels.json'].flatMap(file => read(file).products).map(p => [p.handle, p]));
const values = read('reels-specs.json').valueRanges[0].values;
const headers = values[0];
const baseline = ['data/conventional-guide-reels.json', 'data/reels.json'].map(file => {
  const bytes = fs.readFileSync(path.join(root, file));
  const records = JSON.parse(bytes);
  return {file, records, count: records.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex')};
});
const normal = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const known = baseline.flatMap(b => b.records).filter(r => normal(r.brand) === 'daiwa');
const families = {
  'saltiga-lever-drag': {model: 'Saltiga LD', type: 'saltwater_conventional', drag: 'Lever drag; Advanced Tournament Drag (ATD)', applications: ['saltwater conventional fishing'], catalog: 27},
  'saltiga-star-drag-20-50': {model: 'Saltiga Star Drag', type: 'saltwater_conventional', drag: 'Star drag; Advanced Tournament Drag (ATD)', applications: ['saltwater conventional fishing'], catalog: 28},
  'saltiga-star-drag-10-15': {model: 'Saltiga Star Drag', type: 'saltwater_conventional', drag: 'Star drag; Advanced Tournament Drag (ATD)', applications: ['saltwater jigging'], catalog: 28},
  '25-saltist-sd': {model: 'Saltist SD', generation: '2025', type: 'saltwater_conventional', drag: 'Star drag; ATD carbon fiber drag', applications: ['saltwater conventional fishing'], catalog: 28},
  'saltist-lw': {model: 'Saltist LW', type: 'saltwater_conventional', drag: 'Advanced Tournament Drag (ATD)', levelwind: true, applications: ['saltwater conventional fishing'], catalog: 29},
  'seagate-star-drag': {model: 'Seagate Star Drag', type: 'saltwater_conventional', drag: 'Star drag; Ultimate Tournament carbon drag (UTD)', applications: ['saltwater conventional fishing'], catalog: 28},
  'seagate-levelwind': {model: 'Seagate Levelwind', type: 'saltwater_conventional', drag: 'Ultimate Tournament carbon drag (UTD)', levelwind: true, applications: ['conventional fishing with a levelwind'], catalog: 28},
  'sealine-slw-levelwind': {model: 'Sealine SLW Levelwind', type: 'saltwater_conventional', drag: 'Ultimate Tournament carbon drag (UTD)', levelwind: true, applications: ['conventional fishing with a levelwind'], catalog: 28},
  'prorex-lwlc-1': {model: 'Prorex LWLC', type: 'freshwater_conventional', drag: 'Star drag; Ultimate Tournament Drag (UTD)', levelwind: true, applications: ['muskie trolling'], catalog: 29},
  'new-saltist\u00ae-levelwind-line-counter': {model: 'Saltist Levelwind Line Counter', type: 'saltwater_conventional', drag: 'Ultimate Tournament carbon drag (UTD)', levelwind: true, applications: ['line-counter fishing'], catalog: 29},
  'sealine-sg': {model: 'Sealine SL-3B', type: 'freshwater_conventional', drag: 'Ultimate Tournament carbon drag (UTD)', applications: ['freshwater trolling', 'saltwater trolling'], catalog: 29},
  'accudepth-lc': {model: 'Accudepth LC', type: 'freshwater_conventional', drag: 'Teflon-impregnated felt drag', applications: ['line-counter fishing'], catalog: 29},
  '2026-great-lakes': {model: 'Great Lakes LC', generation: '2026', type: 'freshwater_conventional', drag: null, levelwind: true, applications: ['freshwater line-counter fishing'], catalog: 29}
};
const holdReasons = {
  'SAGLD50-2SPD': 'Conflicting mono rows: current saltiga-lever-drag row 20/640 versus retained saltiga-lever-drag-2-speed row 20/660. Current catalog also disagrees on braid 80/440 versus live 80/460. Entire SKU held, not just the conflicting rating.',
  SASD15H: 'Current exact-model table repeats SASD10 capacities: mono 12/220, 14/180; braid 30/330, 40/220. Official current catalog page 54 gives braid 30/550, 40/330 (and J-Fluoro 12/350, 14/290). Braid capacity conflict: entire SKU held.',
  SASD15HL: 'Current exact-model table repeats SASD10 capacities: mono 12/220, 14/180; braid 30/330, 40/220. Official current catalog page 54 gives braid 30/550, 40/330 (and J-Fluoro 12/350, 14/290). Braid capacity conflict: entire SKU held.',
  SL15LC3B: 'Exact SKU unresolved: website specification row says SL15LC3B; selector and current catalog say SL15LC3BW. No mono row was transferred between these identifiers.',
  'GL40LC-CP': 'Packaging-suffix row is absent from product selector; same published reel specifications as GL40LC. Not added as an artificial second reel.'
};

function number(raw) {
  if (raw === undefined || raw === null || !String(raw).trim() || /^-+$/.test(String(raw).trim())) return null;
  const clean = String(raw).trim().replace(/oz$|"$/g, '');
  assert(/^\d+(\.\d+)?$/.test(clean), `Unexpected numeric cell: ${raw}`);
  return Number(clean);
}
function capacity(cell, material, url) {
  if (!cell || /^-+$/.test(cell) || /BRAID ONLY/.test(cell)) return [];
  return cell.split(',').map(part => {
    const raw = part.trim();
    const match = raw.match(/^(\d+(?:\.\d+)?)[/-](\d+(?:\.\d+)?)$/);
    assert(match, `Unrecognized capacity: ${cell}`);
    return {material, lb: Number(match[1]), yards: Number(match[2]), raw, source_url: url};
  });
}

const admitted = [], held = [], sourceRows = [];
for (let i = 1; i < values.length; i++) {
  const row = values[i], [handle, sku] = row;
  if (!products.has(handle) || /lexa/.test(handle)) continue;
  const product = products.get(handle);
  const source = `https://daiwa.us/products/${encodeURIComponent(handle)}`;
  const object = Object.fromEntries(headers.map((key, col) => [key, row[col] ?? '']));
  const evidence = {sku, handle, source_url: source, source_table_url: sheetUrl, source_file: relative + 'reels-specs.json', json_pointer: `/valueRanges/0/values/${i}`, dateChecked: date, headers, raw_row: row, cells: object};
  sourceRows.push(evidence);
  const duplicate = known.find(r => [r.sku, r.manufacturer_sku].some(s => normal(s) === normal(sku)));
  if (duplicate) {held.push({...evidence, status: 'excluded_existing_sku', reason: `Already in existing catalog: ${duplicate.id}`}); continue;}
  if (holdReasons[sku]) {held.push({...evidence, status: 'held', reason: holdReasons[sku]}); continue;}
  if (!/^\d/.test(row[10] || '')) {held.push({...evidence, status: 'held_braid_only', reason: 'No published mono lb/length row or explicitly material-identified exact-model diameter/length anchor verified. Braid lb ratings cannot use the existing mono fallback.'}); continue;}
  const family = families[handle];
  assert(family, `Missing family configuration: ${handle}`);
  const mono = capacity(row[10], 'mono', source);
  const braid = capacity(row[12], 'braid', source);
  assert(mono.length && braid.length);
  assert(editorial[sku], `Missing original editorial: ${sku}`);
  const lowRatio = number(row[6]);
  const highRatio = row[5].replace(/\s/g, '').replace(/:1$/, '');
  assert(/^\d+(\.\d+)?$/.test(highRatio));
  const speed = lowRatio === null ? 1 : 2;
  const size = sku.match(/\d+/)[0];
  const suffix = sku.slice(sku.indexOf(size));
  const notes = [
    'US exact-model manufacturer table is the capacity source. The current catalog labels its non-braid column J-Fluoro; those cells are not relabeled or imported as mono. Its lb-test/yards legend confirms the US capacity unit convention.',
    'No manufacturer-verified line diameter is admitted. No PE conversion, estimated diameter, spool-space calculation, shipping weight, or ratio-derived retrieve is supplied.'
  ];
  let hand = row[3] === 'Right Handed' ? 'Right' : row[3] === 'Left Handed' ? 'Left' : null;
  if (/^SL(20LC3BLW|20LC3BL|40LC3BL)$|^ACDP(20LCBLW|20LCBL|40LCBL)$/.test(sku)) hand = 'Left';
  if (!hand) notes.push('Retrieve hand is null: no exact-SKU textual hand designation was independently verified; suffixes and representative photographs are not treated as proof.');
  if (family.levelwind === undefined) notes.push('Levelwind omitted because exact-model presence/absence was not independently established in the cited text.');
  let weight = number(row[9]), drag = null, retrieve = speed === 1 ? number(row[7]) : null;
  const specOverrides = {};
  if (/^\d+(\.\d+)?$/.test(row[14])) drag = Number(row[14]);
  else if (/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(row[14])) {
    drag = Number(row[14].split('/')[1]);
    specOverrides.max_drag_lb = {source_url: catalogUrl, image_url: catalogImage(27), source_file: relative + 'catalog-page-27.jpg', raw: row[14], interpretation: 'Second value is full drag. Catalog two-speed column explicitly labels Strike/Full; single-speed maximum agrees with the second table number.'};
  }
  let bearings = row[4] && !/^-+$/.test(row[4]) ? row[4] : null;
  if (sku === 'SAGLD60H') {weight = null; notes.push('Weight held: live table 34.5 oz versus current catalog 34.6 oz; neither shipping weight nor an averaged value is used.');}
  if (/^STTLW\d+LCH$/.test(sku)) {
    weight = null;
    notes.push('Weight held: live table and current catalog have different exact-model reel weights. All source cells remain in the evidence archive.');
    if (sku !== 'STTLW50LCH') {retrieve = null; notes.push('Single-speed retrieve held: live table says 35/35/47.2 in for sizes 20/30/40; current catalog says 34.4/34.4/43.8 in.');}
    notes.push('Max drag is null because the live exact-model table is blank; no regional figure was substituted.');
  }
  if (/^STTLW\d+HB$/.test(sku)) {bearings = null; notes.push('Bearings held: live row says 4 (2 CRBB) +1 but family prose says 5 ball bearings (2CRBB+2BB+2RB); catalog has another formulation.');}
  if (sku === 'SLW50H') {bearings = null; notes.push('Bearings held: exact row/current catalog say 1BB; product prose says 1BB + 1RB.');}
  if (/^PRXLW/.test(sku)) {
    weight = sku === 'PRXLW30LCH' ? 19 : 23.5;
    specOverrides.weight_oz = {source_url: catalogUrl, image_url: catalogImage(29), source_file: relative + 'catalog-page-29.jpg', raw: `${weight}`, column: 'Wt. (oz.)', printed_page: 57};
    notes.push('Weight is the exact-model reel weight from current manufacturer catalog page 57; live table weight cell is blank.');
  }
  if (!family.drag) notes.push('Drag mechanism is null: manufacturer description/table does not explicitly identify it.');
  if (sku === 'ACDP40LCBL') notes.push('Manufacturer publishes 42.9 in/turn for this left-hand SKU; it is retained verbatim and corroborated by catalog page 57, not changed to match the right-hand sibling.');
  if (/^SASD(40|50)A$/.test(sku)) notes.push('Power-gear SKU is verified in exact manufacturer table and current catalog page 54, although absent from the current product selector. Not confused with the HA high-gear SKU.');
  const image = product.images[0]?.src;
  assert(image && /^https:\/\//.test(image));
  const r = {
    id: `daiwa-${family.model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${sku.toLowerCase()}`,
    brand: 'Daiwa', model: family.model, sku, manufacturer_sku: sku,
    size_label: suffix, size_class: size, reel_type: family.type, retrieve_hand: hand,
    generation: family.generation || null,
    generation_note: family.generation ? 'Explicit manufacturer product designation.' : 'Current US family and exact model code retained; introduction year is not inferred.',
    drag_system: family.drag,
    ...(family.levelwind !== undefined ? {levelwind: family.levelwind} : {}),
    speed_count: speed,
    gear_ratio: speed === 2 ? `${highRatio}:1 high / ${lowRatio}:1 low` : `${highRatio}:1`,
    max_drag_lb: drag, weight_oz: weight, line_retrieve_in: retrieve, bearings,
    capacity_options: mono, braid_capacity_options: braid,
    published_capacity_ratings: [...mono, ...braid].map(c => ({material: c.material, strengthLb: c.lb, length: c.yards, unit: 'yd', sourceUrl: source, dateChecked: date, sourceRaw: `${sku} | ${c.material === 'mono' ? 'MONO CAPACITY' : 'J-BRAID CAPACITY'} | ${c.raw}`})),
    source_url: source, spec_date_checked: date,
    spec_verification_sources: [source, sheetUrl, catalogUrl, catalogImage(family.catalog)],
    source_file: relative + 'exact-model-rows.json',
    source_evidence: {...evidence, product_identity_file: relative + (['prorex-lwlc-1', 'new-saltist\u00ae-levelwind-line-counter', 'sealine-sg', 'accudepth-lc', '2026-great-lakes'].includes(handle) ? 'line-counter-reels.json' : 'saltwater-conventional-reels.json'), product_id: product.id, product_variant: product.variants.find(v => v.title === sku)?.id || null, page_file: relative + `${handle}.html`, unit_legend: {source_url: catalogUrl, image_url: catalogImage(family.catalog), source_file: relative + `catalog-page-${family.catalog}.jpg`, printed_pages: `${family.catalog * 2 - 2}-${family.catalog * 2 - 1}`, raw: 'J-Fluoro Capacity (Lb. Test/Yards); J-Braid Capacity (Lb. Test/Yards)', material_scope: 'Legend used for units only. Mono classification comes from live MONO CAPACITY column; no fluorocarbon row is imported as mono.'}, spec_overrides: specOverrides, conversions: ['No numerical unit conversions: capacities remain lb/yd, weight oz, retrieve in/turn, drag lb. Gear ratios are formatting-only normalized.'], manufacturer_diameter_verified: false},
    applications: family.applications,
    application_scope: 'Manufacturer product-family/category context, not independent testing or a species guarantee.',
    editorial_intro: editorial[sku][0].replace(/^(The .*?)(?= (?:puts|is|keeps|gives|combines|adds|offers|retains|starts|pairs|moves|expands|brings|marks|stores)\b)/, `$1 (${sku})`), editorial_guidance: editorial[sku][1],
    image_url: image, image_source_url: source, image_scope: 'representative_family',
    image_alt: `Daiwa ${family.model} manufacturer photograph, representative family image; not an exact ${sku} image claim`,
    notes: notes.join(' ')
  };
  if (speed === 2) {
    r.retrieve_by_gear = {high: number(row[7]), low: number(row[8])};
    r.retrieve_by_gear_verified = true;
    r.retrieve_by_gear_verification_status = 'verified';
    r.retrieve_by_gear_source_url = source;
    r.retrieve_by_gear_evidence = {source_file: relative + 'reels-specs.json', json_pointer: evidence.json_pointer, high_column: headers[7], low_column: headers[8], raw_high: row[7], raw_low: row[8], unit: 'in/turn', dateChecked: date, derived_from_gear_ratio: false};
    if (/SAGLD(35|40)-2SPD/.test(sku)) r.notes += ' Current exact-model table and current catalog agree on 42.8 in/turn high gear; a retained legacy table uses 43. Current corroborated value is used.';
  } else if (retrieve !== null) {
    r.ipt_verified = true; r.ipt_verification_status = 'verified'; r.ipt_source_url = source;
    r.ipt_original_value = retrieve; r.ipt_original_unit = 'in/turn'; r.ipt_date_checked = date;
  }
  admitted.push(r);
}
assert.equal(admitted.length, 62);
assert.equal(new Set(admitted.map(r => r.id)).size, admitted.length);
assert.equal(new Set(admitted.map(r => normal(r.sku))).size, admitted.length);
for (const r of admitted) {
  assert(r.capacity_options.length > 0 && r.braid_capacity_options.length > 0);
  assert(r.editorial_intro.includes(r.sku), 'Intro missing exact SKU: ' + r.sku);
  assert(r.speed_count !== 2 || r.line_retrieve_in === null);
  assert(!known.some(k => [k.sku, k.manufacturer_sku].some(s => normal(s) === normal(r.sku))));
  assert(!r.published_capacity_ratings.some(x => x.diameterMm || x.verification_status === 'verified_exact_sku_manufacturer_diameter'));
}
save('exact-model-rows.json', sourceRows);
save('held.json', held);
save('baseline-check.json', {dateChecked: date, head: '2df16ba00bac0837cbd02c8dcdd9cac5d9f7d193', inputs: baseline.map(({file, count, sha256}) => ({file, count, sha256})), compared_fields: ['id', 'brand + normalized sku', 'brand + normalized manufacturer_sku'], existing_daiwa_identities: known.map(r => ({id:r.id, sku:r.sku, manufacturer_sku:r.manufacturer_sku || null})), admitted_duplicates: []});
fs.writeFileSync(path.join(batch, 'daiwa.json'), JSON.stringify(admitted, null, 2) + '\n');
const summary = {records: admitted.length, by_model: Object.fromEntries([...new Set(admitted.map(r => r.model))].map(model => [model, admitted.filter(r => r.model === model).length])), mono_ratings: admitted.reduce((n,r)=>n+r.capacity_options.length,0), braid_ratings: admitted.reduce((n,r)=>n+r.braid_capacity_options.length,0), verified_diameter_records: 0, two_speed: admitted.filter(r=>r.speed_count===2).length, null_specs: Object.fromEntries(['retrieve_hand','max_drag_lb','weight_oz','line_retrieve_in','bearings','drag_system'].map(key=>[key,admitted.filter(r=>r[key]===null).map(r=>r.sku)])), held: held.length};
save('validation.json', summary);
console.log(JSON.stringify(summary, null, 2));
