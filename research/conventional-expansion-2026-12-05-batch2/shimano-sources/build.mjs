import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const research = 'research/conventional-expansion-2026-12-05-batch2';
const prefix = `${research}/shimano-sources`;
const read = f => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8'));
const write = (f, data) => fs.writeFileSync(path.join(here, f), JSON.stringify(data, null, 2) + '\n');
const manifest = read('downloads.json');
const editorial = read('editorial.json');
const introFacts = read('intro-facts.json');
const imageReceipts = fs.existsSync(path.join(here,'images-verified.json')) ? read('images-verified.json') : [];
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const normalize = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const catalogs = ['data/conventional-guide-reels.json', 'data/reels.json'].map(file => {
  const bytes = fs.readFileSync(path.join(root, file));
  return { file, rows: JSON.parse(bytes), sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
});
const baseline = catalogs.flatMap(c => c.rows.map(r => ({...r, catalog: c.file})));
function source(stem) {
  const file = stem + '.html';
  const receipt = manifest.find(r => r.file === file);
  assert(receipt, file);
  return {stem, file: `${prefix}/${file}`, url: receipt.url, sha256: receipt.sha256, ...read(stem + '.extracted.json')};
}
function rows(src) {
  return src.tables.flatMap(t => t.rows.map(values => {
    assert.equal(values.length, t.headers.length, src.stem + ' table alignment');
    return { fields: Object.fromEntries(t.headers.map((h,i) => [h, values[i]])), headers: t.headers, values, src };
  }));
}
const sources = fs.readdirSync(here).filter(f => /^(us|gb|shop)-.*\.extracted\.json$/.test(f) && !f.includes('list')).map(f => source(f.replace('.extracted.json','')));
const allRows = sources.flatMap(rows);
const shopRows = allRows.filter(r => r.fields.Model).map(r => ({...r, sku: r.fields.Model.match(/SKU: ([A-Z0-9]+)/)?.[1]}));
const usRows = allRows.filter(r => r.src.stem.startsWith('us-'));
const gbRows = allRows.filter(r => r.src.stem.startsWith('gb-'));
const num = s => s && s !== '-' && Number.isFinite(Number(s)) ? Number(s) : null;
const samePairs = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function pairs(raw) {
  if (!raw || raw === '-') return [];
  return raw.split(',').map(s => {
    const m = s.trim().match(/^(\d+(?:\.\d+)?)[\/-](\d+(?:\.\d+)?)$/);
    assert(m, `Malformed capacity: ${raw}`);
    return [Number(m[1]), Number(m[2])];
  });
}
const held = [];
const excluded = [];
const admitted = [];
const explicitHolds = {
  TOR20PGA: 'Mono capacity conflict: US/UK technical row 20-420, 25-340, 30-280; US shop 16/450, 20/320, 25/260.',
  TOR30PGA: 'Mono and braid capacity conflicts: technical mono 25-420, 30-350, 40-260 and braid 50-1015, 65-515, 80-415; shop mono 16/450, 20/320, 25/260 and braid 50/530, 65/330, 80/250.',
  TYR20II: 'Braid capacity conflict: US technical 80-600 versus US shop 80/660.',
  SPM20II: 'Braid capacity conflict: US technical 100-490 versus US shop 100/435.',
  SPM25II: 'Braid capacity conflicts: US technical 65-900 and 100-620 versus US shop 65/1010 and 100/470.'
};
const numericWarnings = {
  TOR16PGA: {weight_oz: 'Reel weight conflict: US/UK technical 19.4 oz versus official US shop 19 oz. Left null, not averaged.'},
  TEK501HGLCA: {weight_oz: 'Reel weight conflict: US technical 16.4 oz versus official US shop 16.2 oz. Left null, not averaged.'},
  TR2000LD: {gear_ratio: 'Gear ratio conflict: US technical 4.2 versus official US shop 4.3:1. Left null.'}
};
const evidence = row => ({source_url: row.src.url, source_file: row.src.file, extracted_file: `${prefix}/${row.src.stem}.extracted.json`, sha256: row.src.sha256, manufacturer_column_labels: row.headers, exact_row: row.values});
const candidates = [...usRows, ...gbRows.filter(r => ['TEK500HGLCMA','TEK600HGLCMA'].includes(r.fields['SKU NUMBER']))];
for (const candidate of candidates) {
  const f = candidate.fields;
  const sku = f.SKU || f['SKU NUMBER'];
  const old = baseline.filter(r => normalize(r.brand) === 'SHIMANO' && [r.sku,r.manufacturer_sku].some(s => s && normalize(s) === normalize(sku)));
  if (old.length) { excluded.push({sku, reason: 'Exact SKU already in catalog', existing: old.map(r => ({id:r.id, catalog:r.catalog}))}); continue; }
  const shops = shopRows.filter(r => r.sku === sku);
  const exactGB = gbRows.filter(r => r.fields['SKU NUMBER'] === sku);
  const supporting = [candidate, ...shops, ...exactGB].filter((r,i,a) => a.findIndex(q => q.src.url === r.src.url) === i);
  if (explicitHolds[sku]) { held.push({sku, reason:explicitHolds[sku], evidence:supporting.map(evidence)}); continue; }
  const monoRaw = f['MONO LINE CAPACITY (LB-YD)'] || f['LINE CAPACITY / NYLON MONO(LB-YD)'];
  if (!monoRaw || monoRaw === '-') { held.push({sku, reason:'No published mono capacity or explicit line diameter anchor in saved exact-SKU sources. Braid-only ratings do not satisfy admission policy.', evidence:supporting.map(evidence)}); continue; }
  const mono = pairs(monoRaw);
  let braidRaw = f['POWERPRO LINE CAPACITY (LB-YD)'];
  let braidSource = candidate.src;
  const notes = [];
  if (sku === 'TR2000LD') {
    notes.push('Technical braid cell has malformed punctuation (40-555, 50-550.65-450). Use the explicit three pairs in the official shop row; no capacity number was changed. Units follow the technical chart LB-YD column.');
    braidRaw = shops[0].fields['PowerPro Line Capacity'];
    braidSource = shops[0].src;
  }
  const braid = pairs(braidRaw);
  for (const shop of shops) {
    assert(samePairs(mono, pairs(shop.fields['Mono Line Capacity'])), sku + ' unhandled mono conflict');
    const shopBraid = shop.fields['PowerPro Line Capacity'];
    if (shopBraid) {
      // Three Torium shop cells use a comma inside their first pair; the technical table is unambiguous.
      const cleaned = ['TOR16HGAL','TOR30HGA'].includes(sku) ? shopBraid.replace(/^(\d+),(\d+),/, '$1/$2,') : shopBraid;
      assert(samePairs(braid, pairs(cleaned)), sku + ' unhandled braid conflict');
      if (cleaned !== shopBraid) notes.push('Shop first braid pair has comma punctuation; the exact-SKU technical table supplies the unambiguous LB-YD pairs used here.');
    }
  }
  for (const gb of exactGB) assert(samePairs(mono, pairs(gb.fields['LINE CAPACITY / NYLON MONO(LB-YD)'])), sku + ' regional mono conflict');
  const family = sku.startsWith('TEK') ? 'tekota-a' : sku.startsWith('TLD') ? 'tld-ii' : sku.startsWith('TYR') ? 'tyrnos-ii' : sku.startsWith('TOR') ? 'torium' : sku.startsWith('TI') ? 'tiagra' : sku.endsWith('BFC') ? 'talica-bfc' : sku.endsWith('IIA') ? 'talica-a' : sku.startsWith('TAC') ? 'talica' : 'charter-special';
  const model = { 'tekota-a':'Tekota A', 'tld-ii':'TLD II A', 'tyrnos-ii':'Tyrnos II', torium:'Torium A', tiagra:'Tiagra', 'talica-bfc':'Talica BFC', 'talica-a':'Talica II A', talica:'Talica', 'charter-special':'Charter Special' }[family];
  const sizeLabel = sku.replace(/^(TEK|TLD|TYR|TOR|TAC|TI|TR)/, '');
  const sizeClass = sizeLabel.match(/^\d+/)[0];
  const speed = /^(TLD|TYR|TI)/.test(sku) || /II/.test(sku) ? 2 : 1;
  let hand = shops[0]?.fields.Retrieve || null;
  let handSource = hand ? shops[0].src.url : null;
  if (sku.endsWith('LCMA')) {
    hand = 'Right'; handSource = candidate.src.url;
    notes.push('UK-only meter-counter SKU: LCMA is not merged with the US LCA feet-counter variant. Exact UK lineup names counter units and right-hand retrieve. No exact-SKU braid capacity is published in the saved UK table.');
  }
  if (!hand) notes.push('Retrieve hand is null: not independently stated for this exact SKU in the selected sources; no inference from suffix, photograph or neighboring model.');
  const ratioHigh = num(f['GEAR RATIO']);
  const ratioLow = num(f['GEAR RATIO/LOW']);
  let weight = num(f['WEIGHT (OZ)'] || f['WEIGHT(OZ)']);
  let ratio = speed === 2 ? `${ratioHigh}:1 / ${ratioLow}:1` : `${ratioHigh}:1`;
  const warning = numericWarnings[sku];
  if (warning?.weight_oz) {weight = null; notes.push(warning.weight_oz);}
  if (warning?.gear_ratio) {ratio = null; notes.push(warning.gear_ratio);}
  const high = num(f['LINE RETRIEVE PER CRANK (IN)'] || f['LINE RETRIEVE CRANK(INCH)']);
  const low = num(f['LINE RETRIEVE PER CRANK/LOW (IN)']);
  const fullyMapped = speed === 2 && high > 0 && low > 0;
  if (speed === 2 && !fullyMapped) notes.push('Low-gear line retrieve is not published in the cited US table. Combined line_retrieve_in is null and retrieve_by_gear is omitted; high-gear raw evidence is retained. No retrieve was calculated from gearing.');
  const generations = {
    'tekota-a': 'Tekota A redesigned generation; HG/PG, LC/non-LC, handed and meter-counter variants kept separate.',
    'tld-ii': 'TLD IIA two-speed; separate from single-speed TLD and earlier non-A TLD II.',
    'tyrnos-ii': 'Tyrnos II two-speed; not the single-speed Tyrnos.',
    torium: 'Torium A HG/PG generation; AL exact SKU retained; not Torium Jigging Special or older unsuffixed Torium.',
    tiagra: 'Tiagra; TI16 retained without an invented A suffix; exact A/W/LRS suffixes preserved.',
    'talica-bfc': 'Talica 20BFC single-speed Billfish Concept; not Talica 20II or 20IIA.',
    'talica-a': 'Talica II A redesign; separate from original non-A two-speed Talica.',
    talica: 'Original non-A Talica; single- and two-speed SKUs kept separate from Talica II A.',
    'charter-special': 'Current exact TR2000LD row; do not merge older Charter Special tables carrying different gearing or drag specifications.'
  };
  const appSource = family === 'tld-ii' ? source('gb-tld-ii-a') : family === 'tekota-a' ? source(sku.endsWith('LCMA') ? 'gb-tekota-a' : 'shop-tekota-a') : candidate.src;
  const applications = family === 'tld-ii' ? ['Saltwater trolling'] : family === 'tyrnos-ii' ? ['Saltwater jigging'] : family === 'tiagra' ? ['Offshore trolling', 'Long-range fishing'] : family === 'torium' ? ['Live bait fishing', 'Bottom fishing'] : family === 'tekota-a' ? ['Freshwater trolling', 'Saltwater trolling'] : family === 'talica-bfc' ? ['Billfish tournament fishing'] : family === 'charter-special' ? ['Saltwater conventional fishing'] : family === 'talica-a' ? ['Stand-up offshore fishing'] : ['Offshore casting'];
  const finalAppSource = family === 'talica-a' ? source('gb-talica-ii-a') : appSource;
  const shopFamily = source('shop-' + family);
  const product = read('shop-' + family + '.json');
  const variant = product.variants.find(v => v.sku === sku);
  const selected = variant?.featured_image;
  const imageUrl = (selected?.src || product.featured_image).replace(/^\/\//, 'https://');
  const exactImage = Boolean(selected && selected.alt?.includes(`sku:${sku}`));
  const capacityOptions = mono.map(([lb,yards],i) => ({material:'mono', lb, yards, raw:monoRaw.split(',')[i].trim(), source_url:candidate.src.url}));
  const braidOptions = braid.map(([lb,yards],i) => ({material:'braid', lb, yards, raw:braidRaw.split(',')[i].trim(), source_url:braidSource.url}));
  const published = [...capacityOptions, ...braidOptions].map(o => ({material:o.material, strengthLb:o.lb, length:o.yards, unit:'yd', sourceUrl:o.source_url, dateChecked:'2026-12-05', sourceRaw:o.raw, sourceColumn:o.material === 'mono' ? (f['MONO LINE CAPACITY (LB-YD)'] ? 'MONO LINE CAPACITY (LB-YD)' : 'LINE CAPACITY / NYLON MONO(LB-YD)') : braidSource.stem.startsWith('shop-') ? 'PowerPro Line Capacity' : 'POWERPRO LINE CAPACITY (LB-YD)', ...(braidSource.stem.startsWith('shop-') && o.material === 'braid' ? {unitSourceUrl:candidate.src.url,unitSourceColumn:'POWERPRO LINE CAPACITY (LB-YD)'} : {})}));
  const diameterSeen = new Set();
  const metricStrengthSeen = new Set();
  for (const gb of exactGB) {
    const metricRaw = gb.fields['LINE CAPACITY / NYLON MONO(LB-M)'];
    for (const [strengthLb,length] of pairs(metricRaw)) {
      const key = `${strengthLb}|${length}`;
      if (metricStrengthSeen.has(key)) continue;
      metricStrengthSeen.add(key);
      published.push({material:'mono', strengthLb, length, unit:'m', sourceUrl:gb.src.url, dateChecked:'2026-12-05', sourceRaw:metricRaw, sourceColumn:'LINE CAPACITY / NYLON MONO(LB-M)', sourceSku:sku});
    }
    const raw = gb.fields['LINE CAPACITY / NYLON MONO(MM-M)'];
    for (const [diameterMm,length] of pairs(raw)) {
      const key = `${diameterMm}|${length}`;
      if (diameterSeen.has(key)) continue;
      diameterSeen.add(key);
      published.push({material:'mono', diameterMm, length, unit:'m', sourceUrl:gb.src.url, dateChecked:'2026-12-05', sourceRaw:raw, sourceColumn:'LINE CAPACITY / NYLON MONO(MM-M)', sourceSku:sku, verification_status:'verified_exact_sku_manufacturer_diameter'});
    }
  }
  if (metricStrengthSeen.size) notes.push('UK exact-SKU LB-M ratings are preserved as an additional native-unit publication, not converted to yards or paired with US pound-test rows to infer diameters.');
  if (!diameterSeen.size) notes.push('No exact-SKU manufacturer line diameter anchor found. Pound-test capacities do not verify diameter; parent normalization remains responsible for any estimated reference.');
  if (!braid.length && !sku.endsWith('LCMA')) notes.push('No braid capacity published in the cited exact-SKU table. No value borrowed from another model.');
  const sourceUrls = [...new Set([...supporting.map(s=>s.src.url), finalAppSource.url, shopFamily.url, ...(family === 'tekota-a' ? [source('gb-tekota-a').url] : [])])];
  let intro = editorial[sku]?.[0];
  assert(introFacts[sku] && intro?.includes(introFacts[sku].find), `Missing verified introduction detail ${sku}`);
  intro = intro.replace(introFacts[sku].find,introFacts[sku].replace);
  if (intro && !intro.includes(sku)) intro = intro.replace(/\b(Talica|Tekota|Torium|Tiagra|Tyrnos) \d+[A-Z]*/, label => `${label} (${sku})`);
  const r = {
    id: slug(`shimano-${model}-${sizeLabel}-${sku}`), brand:'Shimano', model, sku, manufacturer_sku:sku, size_label:sizeLabel, size_class:sizeClass,
    reel_type:'saltwater_conventional', retrieve_hand:hand, retrieve_hand_source_url:handSource, generation:generations[family],
    drag_system: ['torium','tekota-a'].includes(family) ? 'Star drag; Cross Carbon Drag' : family === 'tiagra' ? 'Lever drag; hydrothermal drag' : family.startsWith('talica') && family !== 'talica-bfc' ? 'Lever drag; Cross Carbon Drag' : 'Lever drag',
    speed_count:speed, gear_ratio:ratio, max_drag_lb:num(f['MAX DRAG (LB)'] || f['MAXIMUM DRAG FORCE(LB)']), weight_oz:weight,
    bearings:f['BALL BEARINGS'] || f['BALL BEARING TOTAL AMOUNT'] || null,
    line_retrieve_in:speed === 2 ? null : high,
    capacity_options:capacityOptions, braid_capacity_options:braidOptions, published_capacity_ratings:published,
    source_url:candidate.src.url, spec_verification_sources:sourceUrls, spec_date_checked:'2026-12-05', source_file:candidate.src.file,
    source_evidence:supporting.map(evidence), applications, application_source_urls:[finalAppSource.url],
    editorial_intro:intro, editorial_guidance:editorial[sku]?.[1],
    editorial_provenance:{classification:'Original ReelCalc editorial interpretation; not personal testing', basis:'Exact-model manufacturer specification rows and cited family applications', source_urls:[candidate.src.url, finalAppSource.url]},
    image_url:imageUrl, image_source_url:shopFamily.url, image_source_json_url:shopFamily.url + '.js', image_scope:exactImage ? 'exact_sku' : 'representative_family',
    image_alt:exactImage ? `Shimano ${model} ${sizeLabel} (${sku}), manufacturer photograph` : `Shimano ${model} representative family photograph; not an exact ${sku} image`,
    unit_conversions:[], notes:notes.join(' ')
  };
  const imageReceipt = imageReceipts.find(x=>x.url === imageUrl);
  if (imageReceipt) Object.assign(r, {image_local_file:path.join(here,imageReceipt.local_file).replaceAll('\\','/'),image_evidence_file:`${prefix}/images-verified.json`,image_sha256:imageReceipt.sha256,image_dimensions:imageReceipt.dimensions,image_download_status:'downloaded_verified',image_verification_status:'official_source_http200_and_browser_decode_verified',image_checked_date:'2026-12-05'});
  if (ratio !== null) r.gear_ratios = speed === 2 ? {high:ratioHigh,low:ratioLow} : {single:ratioHigh};
  if (family === 'tekota-a' || family === 'charter-special') {
    r.levelwind = true;
    r.levelwind_source_url = family === 'tekota-a' ? source('gb-tekota-a').url : candidate.src.url;
  }
  if (family === 'tekota-a') r.notes += ' Tekota A has manufacturer-described freshwater and saltwater applications; this record is classified saltwater_conventional without claiming saltwater-only use.';
  if (fullyMapped) {
    Object.assign(r, {retrieve_by_gear:{high,low}, retrieve_by_gear_verified:true, retrieve_by_gear_verification_status:'verified', retrieve_by_gear_source_url:candidate.src.url, retrieve_evidence:{sku,source_url:candidate.src.url,source_file:candidate.src.file,dateChecked:'2026-12-05',manufacturer_column_labels:['LINE RETRIEVE PER CRANK (IN)','LINE RETRIEVE PER CRANK/LOW (IN)'],published_values:{high,low},gear_mapping_basis:'Explicit high and LOW columns in exact-SKU manufacturer table',derived_from_gear_ratio:false}});
  } else if (speed === 1 && high) {
    Object.assign(r, {ipt_verified:true, ipt_verification_status:'verified', ipt_source_url:candidate.src.url, retrieve_evidence:{sku,source_url:candidate.src.url,source_file:candidate.src.file,dateChecked:'2026-12-05',manufacturer_column_labels:[candidate.src.stem.startsWith('gb-') ? 'LINE RETRIEVE CRANK(INCH)' : 'LINE RETRIEVE PER CRANK (IN)'],published_values:{in_per_turn:high},gear_mapping_basis:'Exact-SKU single-speed row',derived_from_gear_ratio:false}});
  }
  assert(r.editorial_intro && r.editorial_guidance, `Missing editorial ${sku}`);
  assert(r.editorial_intro.includes(sku), `Missing exact SKU in introduction ${sku}`);
  assert(r.capacity_options.length && r.source_evidence.length && r.image_url);
  assert(!admitted.some(x=>x.sku === sku || x.id === r.id), `Duplicate ${sku}`);
  admitted.push(r);
}
admitted.sort((a,b)=>a.model.localeCompare(b.model) || a.sku.localeCompare(b.sku, undefined, {numeric:true}));
write('../shimano.json', admitted);
write('held-excluded.json', {dateChecked:'2026-12-05', held, excluded});
write('validation.json', {
  dateChecked:'2026-12-05', catalogs:catalogs.map(c=>({file:c.file,count:c.rows.length,sha256:c.sha256})),
  admitted:admitted.length, held_exact_us_skus:held.length, excluded_existing:excluded.length,
  unique_skus:new Set(admitted.map(r=>r.sku)).size,
  diameter_records:admitted.filter(r=>r.published_capacity_ratings.some(p=>p.diameterMm)).map(r=>r.sku),
  diameter_ratings:admitted.flatMap(r=>r.published_capacity_ratings).filter(p=>p.diameterMm).length,
  mono_ratings:admitted.flatMap(r=>r.capacity_options).length, braid_ratings:admitted.flatMap(r=>r.braid_capacity_options).length,
  two_speed:admitted.filter(r=>r.speed_count===2).length, complete_gear_retrieve:admitted.filter(r=>r.retrieve_by_gear).length,
  null_fields:Object.fromEntries(['retrieve_hand','weight_oz','max_drag_lb','bearings','gear_ratio'].map(k=>[k,admitted.filter(r=>r[k]===null).map(r=>r.sku)])),
  no_braid:admitted.filter(r=>!r.braid_capacity_options.length).map(r=>r.sku),
  families:Object.fromEntries([...new Set(admitted.map(r=>r.model))].map(model=>[model,admitted.filter(r=>r.model===model).length])),
  no_production_writes:true, capacity_conversion_policy:'None. Native US/UK pound-test yards and UK millimeter/meters preserved separately. No PE conversions, derived diameters, spool-space values, shipping weights or gear-derived retrieve.'
});
console.log(JSON.stringify(read('validation.json'),null,2));
