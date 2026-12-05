import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { dir, root, relative, candidates, held, excluded, pairs, prior, norm, read } from './research.mjs';
import { editorial } from './editorial.mjs';

const date = '2026-12-05';
const output = path.resolve(dir, '../penn.json');
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const families = {
  'fathom-ii-level-wind': 'Fathom II Level Wind',
  'fathom-ii-lever-drag-2-speed': 'Fathom II Lever Drag 2-Speed',
  'fathom-ii-lever-drag': 'Fathom II Lever Drag',
  'fathom-ii-star-drag-casting-special': 'Fathom II Star Drag Casting Special',
  'fathom-ii-star-drag': 'Fathom II Star Drag',
  'fathom-lever-drag-2-speed': 'Fathom Lever Drag 2-Speed',
  'general-purpose-level-wind': 'General Purpose Level Wind',
  'international-vis-two-speed': 'International VIS',
  'international-visw-2-speed-wide': 'International VISW',
  'international-visx-extreme': 'International VISX',
  'international-vi': 'International VI',
  'rival-ii-level-wind': 'Rival II Level Wind',
  'rival-level-wind': 'Rival Level Wind',
  'special-senator-star-drag': 'Special Senator',
  'squall-ii-level-wind': 'Squall II Level Wind',
  'squall-ii-lever-drag': 'Squall II Lever Drag',
  'squall-ii-star-drag': 'Squall II Star Drag',
  'squall-lever-drag-2-speed': 'Squall Lever Drag 2-Speed',
  'torque-lever-drag-2-speed': 'Torque Lever Drag 2-Speed',
  'us-senator': 'US Senator',
  'warfare-ii-level-wind': 'Warfare II Level Wind',
  'warfare-ii-star-drag': 'Warfare II Star Drag',
};
const ambiguousGear = new Set(['TRQ30LD2S', 'TRQ40NLD2S', 'WARII20LW']);
const ambiguousDrag = new Set(['FTHII40NLDHS', 'SQLII25NLD']);
const num = raw => Number.parseFloat(raw);
const unitConversions = [];

function evidence(m) {
  return { source_url: m.url, market: m.e.market.toUpperCase(),
    raw_page_file: relative(path.join(dir, m.e.file.replace('.extracted.json', '.html'))),
    extracted_file: relative(path.join(dir, m.e.file)),
    ...(m.e.product ? { raw_product_json_file: relative(path.join(dir, m.e.file.replace('.extracted.json', '.json'))),
      variant_id: String(m.v.id), manufacturer_sku: m.manufacturer_sku, variant_title: m.v.title } : { manufacturer_sku: m.manufacturer_sku }),
    exact_variant_specs: m.s };
}

const records = candidates.map(c => {
  const e = c.family || c.e;
  const model = Object.entries(families).find(([key]) => e.handle.startsWith(key))?.[1];
  assert(model, c.sku + ' family missing');
  const s = c.s, sku = c.sku;
  const hand = s['Reel Handle Position'];
  const size = s['Reel Size'];
  const color = c.auOnly ? c.australia[0].s.color : c.v.options.find(o => ['Gold', 'Silver'].includes(o));
  const counterOption = e.product?.options.find(o => ['Line Counter', 'Specialty'].includes(o.name));
  const counter = counterOption && c.v.options[counterOption.position - 1] === 'Line Counter';
  const specialty = c.v.options.includes('Casting Special') ? 'Casting Special' : null;
  const brass = c.v.options.includes('Brass');
  const size_label = [size, hand, color, counter ? 'Line Counter' : '', specialty, brass ? 'Brass Spool' : '', /SDP$/.test(sku) ? 'Power' : '', /LDHS$/.test(sku) ? 'High Speed' : '',
    /^WARII.*LWLC/.test(sku) ? 'LWLC' : ''].filter(Boolean).join(' ');
  const source_url = c.url;
  const allEvidence = [...c.matches.map(evidence), ...c.australia.filter(a => a.e.handle !== 'penn-fathom-ii').map(evidence)];
  const speed_count = /2-Speed|International VIS/.test(model) ? 2 : 1;
  const capacities = { mono: [], braid: [] };
  const ratings = [];
  for (const [material, field] of [['mono', 'Mono Capacity (yds)'], ['braid', 'Braid Capacity (yds/lbs)']]) {
    for (const p of pairs(s[field])) {
      capacities[material].push({ material, lb: p.second, yards: p.first, raw: p.raw, source_raw: p.raw, source_url });
      ratings.push({ material, strengthLb: p.second, length: p.first, unit: 'yd', sourceUrl: source_url, dateChecked: date, sourceRaw: p.raw });
    }
  }
  const diameterSeen = new Set();
  const addDiameter = (material, raw, url) => {
    for (const p of pairs(raw)) {
      assert(p.first > 1 && p.second < 5, `${sku}: reversed diameter column`);
      const key = [material, p.first, p.second].join('|');
      if (diameterSeen.has(key)) continue;
      diameterSeen.add(key);
      ratings.push({ material, diameterMm: p.second, length: p.first, unit: 'm', sourceUrl: url, dateChecked: date, sourceRaw: p.raw,
        verification_status: 'verified_exact_sku_manufacturer_diameter' });
    }
  };
  for (const m of c.matches.filter(m => m.e.market === 'eu')) {
    assert(m.manufacturer_sku === c.manufacturer_sku && m.s['Model #'] === sku, `${sku}: EU identity mismatch`);
    for (const material of ['mono', 'braid']) addDiameter(material, m.s[`${material === 'mono' ? 'Mono' : 'Braid'} Capacity (m/mm)`], m.url);
  }
  for (const a of c.australia.filter(a => a.sku === sku)) {
    for (const material of ['mono', 'braid']) addDiameter(material, a.s[`${material} capacity m/mm`], a.url);
  }
  const notes = ['Published line capacities describe full-spool ratings, not recommended fishing line strengths.'];
  let max_drag_lb = num(s['Max Drag (lbs)']);
  const conversions = [];
  if (!Number.isFinite(max_drag_lb) && s['Max Drag (kg)']) {
    max_drag_lb = +(num(s['Max Drag (kg)']) / 0.45359237).toFixed(4);
    conversions.push({ field: 'max_drag_lb', original: s['Max Drag (kg)'], from_unit: 'kg', to_unit: 'lb', factor: 1 / 0.45359237, rounding: '4 decimal places', source_url });
  }
  if (!Number.isFinite(max_drag_lb) || ambiguousDrag.has(sku)) {
    max_drag_lb = null;
    notes.push(ambiguousDrag.has(sku) ? 'Max drag is null because manufacturer regional specifications disagree; conflicting raw figures are retained in source_evidence.' : 'Maximum drag was not published in the checked exact-variant specifications.');
  }
  let gear_ratio = s['Gear Ratio'] || null;
  if (ambiguousGear.has(sku)) { gear_ratio = null; notes.push('Gear ratio is null because the US and Australian manufacturer rows disagree; neither value was selected.'); }
  let weight_oz = null;
  const netOption = e.product?.options.find(o => o.name === 'Net Weight');
  if (netOption) {
    const raw = c.v.options[netOption.position - 1];
    assert(/^\d+(\.\d+)? oz$/.test(raw));
    weight_oz = num(raw);
    notes.push(`Net reel weight is explicitly the variant option Net Weight: ${raw}; the shipping weight property was not used.`);
  } else notes.push('Bare-reel weight not independently verified. Shopify variant weight is not used; potentially packaging-inclusive regional weight fields are left unused.');
  const usTable = e.tables?.find(t => t[0].includes('Model Number') || t[0][0] === 'SKU');
  const bearingRow = usTable?.find(row => row[0] === sku || row[0] === c.manufacturer_sku);
  let bearings = bearingRow?.[usTable[0].indexOf('# Ball Bearings')] || null;
  if (c.auOnly) bearings = c.australia[0].s['bearing count'] || null;
  if (bearings === null) notes.push('An exact-model bearing count was not verified in the extracted comparison table.');
  let line_retrieve_in = null;
  let retrieveEvidence;
  if (speed_count === 1) {
    const a = c.australia.find(a => a.sku === sku && /^(\d+(\.\d+)?)(in|\")\s*\|/.test(a.s['recovery rate'] || ''));
    if (a) { line_retrieve_in = num(a.s['recovery rate']); retrieveEvidence = { source_url: a.url, source_raw: a.s['recovery rate'], unit: 'inches per handle turn', date_checked: date }; }
  }
  if (line_retrieve_in === null && sku !== 'FTHII15XNLD2') notes.push(speed_count === 2 ? 'No verified complete high/low retrieve pair with explicit units was admitted. line_retrieve_in is null; no ratio-based retrieve was inferred.' : 'Retrieve in inches per turn was not verified for this exact SKU.');
  const diameter = ratings.some(r => r.diameterMm);
  if (!diameter) notes.push('No exact-SKU manufacturer diameter anchor verified. Published pound-test capacities are preserved for parent-policy handling; no estimated diameter is supplied here.');
  if (c.e.market === 'eu' && !capacities.mono.length) notes.push('EU-only exact SKU: published m/mm anchors are preserved without inventing lb-test equivalents or converting to a capacity_options row.');
  const familyTags = e.product?.tags || [];
  let applications = familyTags.filter(t => /^(inshore|nearshore|offshore|surf)$/i.test(t)).map(t => t.toLowerCase() + ' fishing');
  if (!applications.length) applications = ['saltwater conventional fishing'];
  if (model === 'Fathom II Level Wind') applications = ['bottom fishing', 'live-bait fishing'];
  if (model === 'General Purpose Level Wind') applications = ['freshwater or saltwater trolling', 'conventional casting'];
  const photo = c.auOnly ? e.product.featured_image : (c.v.featured_image?.src || e.product.featured_image);
  const image_url = photo.startsWith('//') ? 'https:' + photo : photo;
  const copy = editorial[sku];
  assert(copy?.length === 2, `Editorial missing: ${sku}`);
  const r = {
    id: slug(`penn ${model} ${size_label} ${sku}`), brand: 'PENN', model, sku, manufacturer_sku: c.manufacturer_sku,
    size_label, size_class: size, reel_type: 'saltwater_conventional', retrieve_hand: hand,
    generation: /\bII\b/.test(model) ? 'II' : /International/.test(model) ? 'VI' : null,
    generation_note: 'Manufacturer family designation only; no introduction year or equivalence to another generation inferred.',
    drag_system: /Lever|International/.test(model) ? 'Lever drag with Dura-Drag' : 'Star drag with HT-100',
    ...(/Level Wind/.test(model) ? { levelwind: true } : {}), speed_count, gear_ratio, max_drag_lb, weight_oz, bearings, line_retrieve_in,
    capacity_options: capacities.mono, braid_capacity_options: capacities.braid,
    published_capacity_ratings: ratings,
    capacity_note: s['Mono Capacity (yds)'] || s['Mono Capacity (m/mm)'] || '',
    braid_capacity_note: s['Braid Capacity (yds/lbs)'] || s['Braid Capacity (m/mm)'] || '',
    capacity_data_source: diameter ? 'Exact-SKU manufacturer capacities, including explicitly published diameter/length ratings' : 'Exact-SKU manufacturer pound-test capacities; no verified diameter reference',
    source_url, spec_verification_sources: [...new Set(allEvidence.flatMap(x => [x.source_url, x.raw_product_json_file ? x.source_url.split('?')[0] + '.js' : null]).filter(Boolean))],
    source_file: relative(output), spec_date_checked: date,
    source_evidence: { checked_date: date, manufacturer_sku: c.manufacturer_sku, exact_variant_specs: s,
      extraction: 'HTML parsed with parse5; ProductVariantsMetafields joined to official ProductJSON/.js by exact variant ID. Regional evidence joined only by numeric manufacturer SKU and matching explicit model code. AU tables retain headings and row cells.',
      raw_sources: allEvidence, raw_size_label: size, unit_conversions: conversions,
      family_design_basis: 'Official family description and product tags; no species-specific capability inferred from a generic size guide.' },
    applications, editorial_intro: `The PENN ${model} ${size_label} (${sku}) ${copy[0]}`,
    editorial_guidance: [copy[1]], editorial_provenance: { status: 'original editorial interpretation', source_urls: [...new Set(allEvidence.map(x => x.source_url))], note: 'Practical setup context based on cited exact-model specifications and manufacturer family descriptions; not a hands-on test or endorsed line recommendation.' },
    notes: notes.join(' '), data_warnings: [],
    image_url, image_source_url: c.auOnly ? e.url : source_url, image_scope: 'representative_family',
    image_alt: `Representative PENN ${model} family photograph; size, handle side, finish and counter arrangement may differ from ${sku}.`,
    image_attribution: 'PENN official product photography',
  };
  if (retrieveEvidence) r.line_retrieve_evidence = retrieveEvidence;
  if (sku === 'FTHII15XNLD2') {
    const photoFile = path.join(dir, '1563176.jpg');
    fs.copyFileSync(path.join(root, 'research/conventional-expansion-2026-12-04/penn-sources/1563176.jpg'), photoFile);
    r.retrieve_by_gear = { high: 38, low: 19 };
    r.retrieve_by_gear_verified = true;
    r.retrieve_by_gear_verification_status = 'verified';
    r.retrieve_by_gear_source_url = image_url;
    r.retrieve_by_gear_evidence = { checked_date: date, source_url: image_url, local_file: relative(photoFile),
      source_type: 'Visually inspected official photograph linked to exact variant SKU 1563176 in manufacturer product JSON',
      transcription: 'Gear Ratio 5.5:1 / 2.8:1; 38 / 19 Inches', unit: 'inches per handle turn', gear_order: ['high', 'low'] };
    r.spec_verification_sources.push(image_url);
    r.notes += ' High/low retrieve is transcribed from the exact-SKU official photograph; combined retrieve remains null.';
  }
  const alreadyNumeric = (r.weight_oz > 0 && r.editorial_intro.includes(String(r.weight_oz)) && /ounce| oz/.test(r.editorial_intro)) ||
    (r.line_retrieve_in > 0 && r.editorial_intro.includes(String(r.line_retrieve_in)) && /inch/.test(r.editorial_intro));
  if (!alreadyNumeric) {
    const mono = r.capacity_options[1] || r.capacity_options[0];
    if (mono) {
      const statements = [
        `Its published mono allowance is ${mono.yards} yards at ${mono.lb} lb.`,
        `PENN lists ${mono.yards} yards of ${mono.lb} lb mono for this spool.`,
        `For a mono fill, the factory table gives ${mono.yards} yards at ${mono.lb} lb.`,
        `The exact model is rated to hold ${mono.yards} yards of ${mono.lb} lb mono.`,
        `A ${mono.lb} lb mono reference puts its published capacity at ${mono.yards} yards.`,
        `Among its mono ratings is ${mono.yards} yards of ${mono.lb} lb line.`,
        `Its line-storage reference includes ${mono.yards} yards at ${mono.lb} lb mono.`,
      ];
      r.editorial_intro += ' ' + statements[Number(c.manufacturer_sku) % statements.length];
    } else {
      const mono = r.published_capacity_ratings.find(x => x.material === 'mono' && x.diameterMm);
      r.editorial_intro += ` PENN lists ${mono.length} m of ${mono.diameterMm} mm mono for this exact SKU.`;
    }
  }
  unitConversions.push(...conversions.map(x => ({ sku, ...x })));
  return r;
});

const ids = new Set(), skus = new Set(), names = new Set();
for (const r of records) {
  assert(!ids.has(r.id)); ids.add(r.id);
  const name = norm(r.brand + ' ' + r.model + ' ' + r.size_label);
  assert(!names.has(name)); names.add(name);
  for (const key of [r.sku, r.manufacturer_sku]) { assert(!skus.has(norm(key)), key); skus.add(norm(key)); }
  assert(!prior.some(p => [p.sku, p.manufacturer_sku].some(k => k && [r.sku, r.manufacturer_sku].some(v => norm(v) === norm(k)))), r.sku + ' duplicate');
  assert(r.capacity_options.length || r.published_capacity_ratings.some(p => p.material === 'mono' && p.diameterMm));
  assert(r.published_capacity_ratings.every(p => p.dateChecked === date && p.sourceUrl && p.sourceRaw && p.length > 0));
  assert(!('spool_space' in r) && !('rated_line_diameter_in' in r));
  if (r.speed_count === 2) assert(r.line_retrieve_in === null);
}
records.sort((a, b) => (a.model + a.size_label).localeCompare(b.model + b.size_label, undefined, { numeric: true }));
fs.writeFileSync(output, JSON.stringify(records, null, 2) + '\n');
fs.writeFileSync(path.join(dir, 'held.json'), JSON.stringify(held, null, 2) + '\n');
fs.writeFileSync(path.join(dir, 'excluded.json'), JSON.stringify(excluded, null, 2) + '\n');
const summary = { dateChecked: date, admitted: records.length, held: held.length, existingExcluded: excluded.length,
  families: Object.fromEntries([...new Set(records.map(r => r.model))].map(m => [m, records.filter(r => r.model === m).length])),
  diameterCovered: records.filter(r => r.published_capacity_ratings.some(p => p.diameterMm)).length,
  diameterRows: records.reduce((n, r) => n + r.published_capacity_ratings.filter(p => p.diameterMm).length, 0),
  monoPoundTest: records.filter(r => r.capacity_options.length).length, diameterOnly: records.filter(r => !r.capacity_options.length).length,
  leftHand: records.filter(r => r.retrieve_hand === 'Left').length,
  missingWeight: records.filter(r => r.weight_oz === null).length, missingDrag: records.filter(r => r.max_drag_lb === null).length,
  missingGear: records.filter(r => r.gear_ratio === null).length, missingBearings: records.filter(r => r.bearings === null).length,
  verifiedSingleSpeedRetrieve: records.filter(r => r.line_retrieve_in !== null).length, twoSpeed: records.filter(r => r.speed_count === 2).length,
  verifiedTwoSpeedRetrieve: records.filter(r => r.retrieve_by_gear_verified).length,
  unitConversions,
  checks: ['No duplicate IDs, normalized SKU keys or display names', 'No SKU overlap with either live catalog or prior PENN research', 'Every admitted reel has mono pound-test capacity or explicit exact-SKU mono diameter', 'No inferred diameters or spool-space normalization', 'All two-speed combined retrieve fields null', 'Manufacturer evidence archived and exact SKU joins retained'] };
fs.writeFileSync(path.join(dir, 'validation.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
