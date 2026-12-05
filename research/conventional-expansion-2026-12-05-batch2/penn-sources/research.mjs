import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const dir = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(dir, '../../..');
export const relative = file => path.relative(root, file).replaceAll('\\', '/');
export const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const sources = fs.readdirSync(dir).filter(f => f.endsWith('.extracted.json')).map(f => ({ ...read(path.join(dir, f)), file: f }));
export const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const priorFiles = ['data/conventional-guide-reels.json', 'data/reels.json', 'research/conventional-expansion-2026-12-04/penn.json'];
export const prior = priorFiles.flatMap(f => read(path.join(root, f)).filter(r => norm(r.brand) === 'PENN').map(r => ({ ...r, catalog: f })));

export function pairs(raw) {
  if (!String(raw || '').trim()) return [];
  const re = /(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g;
  const result = [...raw.matchAll(re)].map(m => ({ first: +m[1], second: +m[2], raw: m[0] }));
  if (raw.replace(re, '').trim()) throw new Error(`Unparsed capacity: ${raw}`);
  return result;
}
export const storefront = sources.filter(e => ['us', 'eu'].includes(e.market) && e.product.type === 'Conventional Reels');
export const items = storefront.flatMap(e => e.product.variants.map(v => ({
  e, v, s: e.variants[String(v.id)], sku: e.variants[String(v.id)]?.['Model #'], manufacturer_sku: String(v.sku),
  url: `${e.url}?variant=${v.id}`
})));
export const au = sources.filter(e => e.market === 'au').flatMap(e => e.tables.filter(t => t[0].some(h => /^sku$/i.test(h))).flatMap(t => t.slice(1).map(row => {
  const s = Object.fromEntries(t[0].map((h, i) => [h.toLowerCase(), row[i] || '']));
  return { e, s, sku: s.model, manufacturer_sku: s.sku, url: e.url };
})));

export const holdReasons = {
  '1370775': 'International 12 VISX: AU same-SKU mono column gives 130/0.20 110/0.23 80/0.25 m/mm against 1510/10 1030/12 880/15 yd/lb. Braid metric/imperial columns also do not reconcile. No correction guessed.',
  '1419187': 'International 12 VISX Silver: US and AU yd/lb capacities conflict with EU/AU m/mm capacities (mono 130/0.20 110/0.23 80/0.25; braid 1465/0.29 1105/0.36 900/0.38).',
  '1370783': 'International 70 VIS: 630 yd at 200 lb braid conflicts with corresponding published 1250 m/0.72 mm row. AU publishes both inconsistent columns on one row.',
  '1419235': 'International 70 VIS Silver: same unresolved 630 yd versus 1250 m braid-column discrepancy as Gold; not silently changed to 1365 yd.',
  '1501855': 'Torque 60 Gold: braid 995/95 860/80 735/100 is non-monotonic by strength; 95 is not silently corrected to 65.',
  '1501856': 'Torque 60 Silver: US and AU repeat braid 995/95 860/80 735/100; anomalous 95-lb row held rather than repaired.',
  '1206028': 'Torque 25N Gold: AU same row pairs 245 yd/30 lb with 255 m/0.54 mm; row lengths conflict beyond rounding.',
  '1501852': 'Torque 25N Silver: AU same row pairs 245 yd/30 lb with 255 m/0.54 mm; row lengths conflict beyond rounding.',
  '1206069': 'Torque 30 Gold: numeric SKU 1206069 is labeled TRQ30LD2 in US and TRQ30LD2G in AU. Model-code identity remains unresolved; no alias assumed.',
  '1505236': 'Fathom II 30 SD: AU braid diameter sequence 626/0.41 521/0.39 453/0.49 has less line at the smaller 0.39 mm diameter than at 0.41 mm; suspect capacity evidence held.',
  '1505238': 'Fathom II 40 SD: AU braid diameter sequence 741/0.41 617/0.39 530/0.49 is internally non-monotonic; suspect capacity evidence held.',
  '1594614': 'Squall II 30 LD: AU braid diameter sequence 580/0.41 480/0.39 415/0.49 is internally non-monotonic; also conflicting optional max drag (12.7lb US versus 20lb AU).',
  '1594616': 'Squall II 40 LD: AU braid diameter sequence 705/0.41 585/0.39 505/0.49 is internally non-monotonic; suspect capacity evidence held.',
  '1292937': 'Squall 30 VSW: AU braid diameter sequence 1824/0.41 1518/0.39 1312/0.49 is internally non-monotonic; suspect capacity evidence held.',
  '1563174': 'Fathom II 10XN two-speed: US calls numeric SKU 1563174 FTHII10XNLD2, AU calls it FTHII10XLND2. Held pending exact-model clarification rather than silently correcting the AU code.',
  '1563376': 'Fathom II 10XN single-speed: EU mono 320/0.25 300/0.29 205/0.35 has an anomalous first diameter/length relationship and no archived US mono row for this SKU. AU confirms SKU and braid only. Diameter anchor not admitted pending confirmation.',
};

export const grouped = new Map();
for (const item of items.sort((a, b) => (a.e.market === 'us' ? 0 : 1) - (b.e.market === 'us' ? 0 : 1))) {
  if (!grouped.has(item.manufacturer_sku)) grouped.set(item.manufacturer_sku, []);
  grouped.get(item.manufacturer_sku).push(item);
}

export const excluded = [];
export const held = [];
export const candidates = [];
for (const code of ['FTHII8XNSD', 'TRQ15LD2']) {
  const a = au.find(a => a.sku === code);
  if (!a || grouped.has(a.manufacturer_sku)) continue;
  const family = storefront.find(e => e.market === 'us' && e.handle.startsWith(code.startsWith('FTH') ? 'fathom-ii-star-drag-conventional' : 'torque-lever-drag'));
  candidates.push({ ...a, matches: [], australia: [a], auOnly: true, family,
    v: { id: null, sku: a.manufacturer_sku, title: a.s.model, options: [] },
    s: { 'Model #': a.s.model, 'Reel Size': code === 'FTHII8XNSD' ? '8XN' : '15', 'Reel Handle Position': a.s['reel handle position'],
      'Gear Ratio': a.s['gear ratio'], 'Max Drag (lbs)': a.s['max drag lb'],
      'Mono Capacity (yds)': a.s['mono capacity yd/lb'], 'Braid Capacity (yds/lbs)': a.s['braid capacity yd/lb'] }
  });
}
for (const a of au.filter(a => a.e.handle === 'penn-fathom-ii-jigging-reel')) {
  held.push({ sku: a.sku, manufacturer_sku: a.manufacturer_sku,
    reason: 'New jigging family table reverses the printed m/mm and mono yd/lb pair order in the cells. Model/gearing distinctions also need confirmation. Held without silently swapping the published column order.',
    sources: [{ url: a.url, file: relative(path.join(dir, a.e.file)), raw_specs: a.s }] });
}
for (const [manufacturer_sku, matches] of grouped) {
  const item = matches[0];
  const existing = prior.filter(r => norm(r.manufacturer_sku) === norm(manufacturer_sku) || (item.sku && norm(r.sku) === norm(item.sku)));
  if (existing.length) { excluded.push({ sku: item.sku, manufacturer_sku, reason: 'Exact SKU already present', existing: existing.map(r => ({ id: r.id, catalog: r.catalog })) }); continue; }
  const australia = au.filter(a => a.manufacturer_sku === manufacturer_sku);
  const reason = holdReasons[manufacturer_sku] || (!item.sku ? 'Manufacturer Model # is blank. Numeric SKU, size and hand are archived, but an exact alphanumeric identity or confirmed distinction from existing US models is unresolved. No model code invented.' : null);
  if (reason) {
    held.push({ sku: item.sku || null, manufacturer_sku, reason, sources: [...matches, ...australia].map(m => ({ url: m.url, file: relative(path.join(dir, m.e.file)), raw_specs: m.s })) });
  } else candidates.push({ ...item, matches, australia });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log('candidates', candidates.length, 'held', held.length, 'existing', excluded.length);
  for (const c of candidates) console.log(c.sku, c.manufacturer_sku, c.v.title, c.e.market);
}
