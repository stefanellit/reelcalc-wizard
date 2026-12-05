import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.dirname(dir);
const repo = path.resolve(out, '../..');
const rel = 'research/conventional-expansion-2026-12-05-batch2/okuma-sources/';
const date = '2026-12-05';
const catalog = 'https://fliphtml5.com/zjkii/2026-2027-OK-Catalog_Web/';
const globalConvector = 'https://www.okumafishing.com/en/product/Convector-B-Line-Counter-Reel.html';
const globalColdWater = 'https://www.okumafishing.com/en/product/New-Coldwater-Line-Counter-Reel.html';
const globalSolterra = 'https://www.okumafishing.com/en/product/Solterra-b-Lever-Drag-Reel.html';
const read = n => JSON.parse(fs.readFileSync(path.join(dir, n)));
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function globalEvidence(file, url, sku) {
  const table = read(file + '.extracted.json').tables[0];
  const row = table.find(r => norm(r[0]) === norm(sku));
  assert(row, sku + ' missing global evidence row');
  return {source_url:url, source_file:rel+file+'.html', extracted_file:rel+file+'.extracted.json', locator:'SPECIFICATION exact SKU row', column_labels:table[0], sourceRaw:row.join(' | '), scope:'Noncapacity comparison only; unlabeled capacity length unit not inferred'};
}
function catalogEvidence(file, sku) {
  const text = fs.readFileSync(path.join(dir, file), 'utf8');
  const row = text.split('\n').find(s => new RegExp('\\b'+sku.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:\\*|\\s)', 'i').test(s));
  assert(row, sku+' missing catalog row');
  return {source_url:catalog, source_file:rel+file, locator:'Exact SKU row in manufacturer-linked 2026-27 US catalog', sourceRaw:row};
}
// Keep reruns stable after the parent integrates this research into the live catalog.
const existing = ['data/conventional-guide-reels.json', 'data/reels.json'].flatMap(f => JSON.parse(execFileSync('git', ['show', `2df16ba:${f}`], {cwd:repo, maxBuffer:30000000})));
const existingSkus = new Set(existing.filter(x => x.brand === 'Okuma').flatMap(x => [norm(x.sku), norm(x.manufacturer_sku)]).filter(Boolean));
const manifest = read('manifest.json');
const previousRecords = fs.existsSync(path.join(out, 'okuma.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'okuma.json'))) : [];
const previousIds = new Map(previousRecords.map(r => [r.sku, r.id]));
const families = [
  ['cold-water', 'Cold Water Line Counter', 'Original CW-153/203/303/453 D/DLX series, not Cold Water A', 'freshwater_conventional'],
  ['cold-water-a', 'Cold Water A Line Counter', 'CW-DA/DLA/DHA A generation; not low-profile 354/454 reels', 'freshwater_conventional'],
  ['convector-b', 'Convector B Line Counter', 'CV-DB/DLB B generation', 'freshwater_conventional'],
  ['convector-levelwind', 'Convector B Levelwind', 'CVL-B levelwind family; not CV-DB line counter', 'freshwater_conventional'],
  ['magda-pro', 'Magda Pro DXT Line Counter', 'DXT/DLXT generation; not DT or meter-counter variants', 'freshwater_conventional'],
  ['solterra-slx-b', 'Solterra SLX b', 'SLX b generation; exact suffix retained', 'saltwater_conventional'],
  ['cavalla', 'Cavalla Lever Drag', 'Standard Cavalla; TB is single-speed jigging, II is two-speed', 'saltwater_conventional'],
  ['makaira', 'Makaira Lever Drag', 'Standard gold Makaira II; not SEa or SEa-GOLD', 'saltwater_conventional'],
  ['makaira-sea', 'Makaira SEa', 'SEa generation', 'saltwater_conventional'],
  ['alijos', 'Alijos Lever Drag', 'Alijos II two-speed generation', 'saltwater_conventional'],
  ['cold-water-wire-a', 'Cold Water A Wire Line', 'CWL-55HA', 'freshwater_conventional'],
  ['classic', 'Classic CLX and Classic Pro XP', 'CLX/XP La generation', 'freshwater_conventional'],
  ['cortez', 'Cortez Black Star Drag', 'Black CSa generation; official shop SKU casing retained', 'saltwater_conventional'],
];

const holdReasons = {
  'CAV-12NII': 'Capacity reconciliation held: US row 350/20 (0.42), 250/25 (0.48), 200/30 (0.55); global exact-model row 0.42/300, 0.48/200, 0.55/150 has no explicit length unit. Do not select or merge an anchor until region/length interpretation is resolved.',
  'CWL-55HA': 'Capacity reconciliation held: US 440/40 (0.60) versus global 0.60/440 with no length unit. Identical length numbers under different apparent unit conventions are not silently reconciled.',
  'SLX-50Lb': 'Compound copper/braid setup is not an independent braid-spool capacity: Copper Line - 600 ft./ 1,000 ft. 50-lbs Braid. Held pending an unambiguous capacity representation.',
  'AJ-12S SE': 'US product page mono 560/20,420/25,320/30 and braid 460/65,400/80,340/100 conflict with manufacturer-linked 2026-27 catalog page 39 mono 420/12,300/15,250/20 and braid 425/40,350/50.',
  'AJ-16S SE': 'US product page mono 870/20,650/25,500/30 and braid 870/65,750/80 conflict with manufacturer-linked 2026-27 catalog page 39 mono 620/12,430/15,340/20 and braid 475/50,310/65.',
  'MK-15TIISEa-GOLD': 'SEa-GOLD SKU is embedded in the standard Makaira shop page. Not treated as standard gold II. Separate generation and braid/topshot capacity scope need reconciliation.',
};
for (const sku of ['CV-20DB','CV-20DLB','CV-30DB','CV-30DLB','CV-30DHB','CV-45DB','CV-45DHB']) {
  holdReasons[sku] = 'Exact-SKU capacity conflict: global Convector B table repeats LBS/YDS 10/330,12/290,14/240 and mm/m 0.35/220,0.40/170,0.45/130 for all these larger models; US page and US catalog publish different size-specific capacities. No override inferred.';
}

const catalogBraid = {
  'MA-15DXT-T': '175/65 , 160/80', 'MA-20DXT': '220/65 , 200/80', 'MA-30DXT': '425/65 , 400/80',
  'MA-45DXT': '590/65 , 550/80', 'MA-20DLXT': '220/65 , 200/80', 'MA-30DLXT': '425/65 , 400/80',
  'XP-202La': '220/65 , 200/80', 'XP-302LA': '425/65 , 400/80', 'XP-452La': '590/65 , 550/80',
  'CLX-200La': '220/65 , 200/80', 'CLX-300LA': '425/65 , 400/80', 'CLX-450LA': '590/65 , 550/80',
};

function capacities(raw, material, url) {
  if (!raw) return [];
  const explicit = raw.match(/^([\d,]+)-yds\s+(?:of\s+|\/\s*)(\d+)-lbs?$/i);
  if (explicit) return [{material, lb: +explicit[2], yards: +explicit[1].replaceAll(',', ''), raw, source_url: url}];
  return raw.split(',').map(cell => {
    const m = cell.trim().match(/^(\d+)\s*\/\s*(\d+)\s*(?:\([\d.]+\))?$/);
    assert(m, `Unparsed ${material} capacity: ${cell}`);
    return {material, lb: +m[2], yards: +m[1], raw: cell.trim(), source_url: url};
  });
}

function editorial(f, sku, size, hand, speeds) {
  const left = hand === 'Left';
  const side = left ? 'left-hand' : hand === 'Right' ? 'right-hand' : '';
  if (f === 'cold-water') {
    const lead = size === '153' ? 'the smaller original Cold Water body' : size === '203' ? 'the original 203-size Cold Water spool' : size === '303' ? 'the larger 303-size spool in the original Cold Water range' : 'the largest spool in this original Cold Water line-counter group';
    return [`${sku} puts ${lead} behind a ${side} crank and star drag. Its mechanical counter measures line in feet.`, left ? 'Keep the DLX code on your spool notes so the left-hand reel stays distinct from both the right-hand version and the newer A series. After changing line diameter, check the counter against a measured length before repeating a trolling pass.' : 'Treat the counter reading as a repeatable line-out reference, not a lure-depth reading. Keep the same line and spool fill when comparing passes, and recheck your measured payout after a respool.'];
  }
  if (f === 'cold-water-a') {
    const fast = /DHA$/.test(sku);
    return [`${sku} is the ${side} ${size}-size Cold Water A ${fast ? 'high-speed' : 'line-counter'} model. The wide-mouth guide and star drag belong to the round conventional family, not the separate low-profile Cold Water reels.`, fast ? 'Compare this DH model with the standard-speed reel of the same size before buying line: the published spool capacities match, but line pickup does not. A faster retrieve does not give the spool extra room.' : left ? 'Choose the DLA code when matching a left-hand trolling setup. Keep the mono and braid ratings separate in your fill plan; matching their pound tests is not a diameter match.' : Number(size) >= 30 ? 'Work backward from the length you need outside the rod tip, then account for any leader and backing still on the spool. The wider guide can pass bulky connections, but those connections still need room on the spool.' : 'Keep a measured payout note with the line brand and diameter you actually spool. That gives you a useful counter check when changing between a full mono fill and braid with a working mono section.'];
  }
  if (f === 'convector-b') return [`${sku} is the ${side} 15-size Convector B line-counter reel. This exact model has both US pound-test ratings and a separately labeled manufacturer mm/m table.`, left ? 'The left-hand 15 shares the right-hand version\'s published line capacities. Match line diameter and fill level when pairing the two, and check each counter against a measured length after respooling.' : 'Plan the working line length first, then reserve spool room for backing and any leader. After changing line diameter or fill level, check the counter against a measured payout before repeating a trolling pass.'];
  if (f === 'convector-levelwind') return [`${sku} is the ${size}-size Convector B levelwind model. It is listed separately from the CV-DB counter reels, even where their mono capacity figures coincide.`, Number(size) >= 45 ? 'Use the CVL-specific braid row rather than copying one from a similarly sized Convector counter reel. Okuma publishes different braid figures for the two families; a shared mono rating does not establish a shared braid fill.' : 'The product page does not specify retrieve hand for this CVL model, so confirm the handle side before ordering. Keep its levelwind identity separate from the similarly named line-counter version.'];
  if (f === 'magda-pro') return [`${sku} brings a ${side} mechanical counter and graphite spool to the Magda Pro DXT range.${size === '15' ? ' The 15DXT-T uses a twin-paddle handle.' : ' This is a DXT/DLXT reel, not the bearing-free DT variant.'}`, size === '15' ? 'On this twin-paddle model, start with the working line length you need and leave room for the leader. When switching between mono and braid, plan with the new line\'s actual diameter and recheck the counter after filling.' : left ? 'The DLXT suffix identifies the left-hand crank; it does not identify a different line material. Compare your exact line diameter before using the catalog braid rating to estimate backing.' : 'Record the line and fill level alongside a measured counter check before setting out a trolling spread. A line counter measures payout, while lure depth also depends on the presentation.'];
  if (f === 'solterra-slx-b') {
    const lw = /Lb$/.test(sku);
    const twoSpeedGuidance = {
      'SLX-20IIb': 'Choose the 20-size spool when its published capacity covers your working line plus reserve. For a braid-backed setup, budget the mono topshot separately; changing gears does not create more spool room.',
      'SLX-30IIb': 'The 30 offers more published line capacity than the 20 at the same mono strength. Use that extra room for the reserve your setup needs, and include the topshot when estimating how much braid to buy.',
      'SLX-50WIIb': 'Start with the length and diameter of the mono topshot, then calculate the braid needed underneath it. On this wide 50-size spool, keep the backing and working-line lengths in your notes so a later respool is repeatable.',
    };
    return [`${sku} is a ${speeds === 2 ? 'two-speed' : /CSb$/.test(sku) ? 'high-speed open-top' : 'single-speed'} Solterra SLX b lever drag${lw ? ' with a levelwind' : ''}. Keep the b suffix when matching its published line ratings.`, lw ? 'The L in this SKU identifies the levelwind, not a left-hand crank; the US row specifies right-hand retrieve. Allow the working leader and its connection to occupy spool space when planning a braid-backed fill.' : speeds === 2 ? twoSpeedGuidance[sku] : /50W/.test(sku) ? 'Keep the W in the model code: this is the wide 50, not the separate 50L wire-line reel. Do not substitute that reel\'s combined copper-and-braid setup for these independent mono and braid ratings.' : 'Choose between mono and braid using the actual working length you need, then budget any topshot separately. The lever setting and the line pound-test label are not interchangeable drag recommendations.'];
  }
  if (f === 'cavalla') return [`${sku} pairs a machined aluminum frame with ${speeds === 1 ? 'a single-speed retrieve and T-bar handle for jigging' : `two-speed gearing and a ${side} crank`}. ${/5N/.test(sku) ? 'This is the narrow 5-size spool.' : /12/.test(sku) ? 'This is the standard-width 12-size spool.' : 'This is the standard-width 5-size spool.'}`, speeds === 1 ? 'Do not borrow a low-gear pickup value from the Cavalla II reels: this TB model has one speed. Plan any leader over the braid as part of the available spool space.' : /12/.test(sku) ? 'Keep the standard 12 and narrow 12N capacities separate. Before filling, account for the leader or topshot you intend to leave on the reel as well as the braid underneath it.' : left ? 'The IILX code gives you the left-hand two-speed version. Keep both published pickup values in your notes, and remember they describe a filled spool rather than a fixed amount of line at every fill level.' : 'Compare the narrow and standard-width 5 by their actual capacity rows. Two speeds change the way you retrieve line, not the amount of line that fits on the spool.'];
  if (f === 'makaira') return [`${sku} is a standard gold Makaira two-speed lever drag${/W/.test(sku) ? ' in a wide-spool size' : ''}. Its model code has no SEa suffix, which matters when matching gearing and line ratings.`, /50/.test(sku) ? 'Match the standard II low gear to this reel rather than borrowing SEa gearing. Build the spool plan around your own line diameter and include the working mono section before allocating the remaining room to braid.' : 'A large published capacity is a planning reference, not a reason to fill with the thickest line available. Write down the backing, working line and leader lengths separately so later respools are repeatable.'];
  if (f === 'alijos') return [`${sku} is an Alijos two-speed lever drag with a machined frame and T-bar handle.${/NS/.test(sku) ? ' The NS designation combines the narrow spool with the faster high gear.' : /SII/.test(sku) ? ' The S designation identifies the faster high gear.' : /5N/.test(sku) ? ' This is the narrow 5-size version.' : ''}`, /12NS/.test(sku) ? 'Use the narrow-spool line ratings, not the standard-width 12 or 12S figures. High-gear pickup is published separately from low gear; neither value should be calculated from gear ratio alone.' : /12S/.test(sku) ? 'The 12S shares its published capacities with the standard 12 but has different high-gear pickup. Compare spool room and retrieve speed as separate decisions.' : /16/.test(sku) ? 'Use the catalog\'s separate strike and full-drag labels when comparing the reel, but choose your fishing drag for the line and tackle in use. Neither maximum is an automatic setup recommendation.' : sku === 'AJ-5NII' ? 'The narrow 5 holds less line than the standard-width 5, so check that your working length, reserve and leader all fit before choosing the smaller spool. Use the diameter of your chosen braid when estimating backing, not its pound-test label alone.' : sku === 'AJ-5II' ? 'The standard-width 5 adds line room over the 5N without changing the published gear ratios. Decide how much reserve you need, then leave space for the mono topshot instead of filling every available yard with braid.' : 'The standard 12 and faster 12S share their published capacities, so choose between them for pickup rather than extra spool room. For either reel, plan the working leader first and estimate the braid underneath using the actual line diameters.'];
  if (f === 'classic') return [`${sku} is ${sku.startsWith('XP') ? 'a Classic Pro XP with an aluminum spool and two ball bearings' : 'a Classic CLX with a graphite spool and bushings'}. The ${side} levelwind layout keeps it distinct from Okuma\'s line-counter families.`, sku.startsWith('XP') ? 'XP and CLX models of the same size can share line ratings without sharing spool construction. Match the full model code before using the catalog braid capacity for a backing plan.' : 'Do not read the bushing specification as missing bearing data: it is the manufacturer\'s stated construction. For line planning, leave room for the leader and connection instead of treating the listed braid length as a guaranteed finished rig.'];
  if (f === 'cortez') return [`${sku} is the ${size}-size Cortez Black star drag with external magnetic cast control. It uses a conventional spool and is not the similarly branded spinning tackle.`, size === '5' ? 'Start a cast-control adjustment conservatively after changing line or payload. A capacity rating describes spool room, not a promise of casting distance.' : size === '10' ? 'Choose your working line diameter and length, then compare the 10 with the larger 12 before buying backing. After respooling, begin with a conservative cast-control setting for the new fill and payload.' : 'The 12 has a higher published capacity for 25 lb mono than the 10, giving you more room for line reserve. When adding a leader over braid, include both its length and diameter in the fill plan instead of treating the braid rating as a finished rig.'];
  throw new Error(f);
}

function numericIntroDetail(r, family, index) {
  if ((['cold-water', 'convector-levelwind', 'alijos'].includes(family) || family === 'cavalla' && r.speed_count === 2) && r.weight_oz !== null) {
    const phrases = [
      `Okuma lists the reel itself at ${r.weight_oz} oz.`,
      `Its published reel weight is ${r.weight_oz} oz, a useful number when matching it to a rod.`,
      `The listed ${r.weight_oz} oz reel weight gives you a concrete starting point for comparing the outfit.`,
    ];
    return {text:phrases[index % phrases.length], field:'weight_oz', value:r.weight_oz, unit:'oz', source_url:r.source_url};
  }
  if (['cavalla', 'cortez'].includes(family) && (r.line_retrieve_in !== null || r.retrieve_by_gear?.high)) {
    const high = r.speed_count === 2;
    const pickup = high ? r.retrieve_by_gear.high : r.line_retrieve_in;
    return {text:high ? `Published high-gear pickup is ${pickup} inches per handle turn; that figure changes as the spool empties.` : `Okuma lists ${pickup} inches of line pickup per handle turn, with actual pickup dependent on spool fill.`, field:high ? 'retrieve_by_gear.high' : 'line_retrieve_in', value:pickup, unit:'in', source_url:r.source_url};
  }
  const c = r.capacity_options[index % r.capacity_options.length];
  const phrases = [
    `Its published mono rating includes ${c.yards} yards of ${c.lb} lb line.`,
    `For a mono fill, Okuma lists ${c.yards} yards at ${c.lb} lb.`,
    `One useful spool-planning reference is the manufacturer's ${c.yards} yards of ${c.lb} lb mono.`,
    `The exact-model chart gives ${c.yards} yards of ${c.lb} lb mono as one capacity reference.`,
    `A listed capacity of ${c.yards} yards of ${c.lb} lb mono puts a number on its spool room.`,
    `Okuma's ${c.yards}-yard rating for ${c.lb} lb mono is a starting point for planning the working line.`,
  ];
  return {text:phrases[index % phrases.length], field:'capacity_options', value:c.yards, unit:'yd', strength_lb:c.lb, source_url:c.source_url, source_raw:c.raw};
}

const records = [], held = [], excluded = [];
for (const [family, model, generation, type] of families) {
  const p = read(`${family}.json`);
  const e = read(`${family}.extracted.json`);
  const url = `https://okumafishingusa.com${p.product.url}`;
  for (const v of p.variants) {
    const sku = v.sku, m = v.metafields;
    if (existingSkus.has(norm(sku))) { excluded.push({sku, reason: 'Exact SKU already in one of the two catalogs', source_url: url}); continue; }
    if (family === 'cold-water' && /-LE$/.test(sku)) { excluded.push({sku, reason: 'Pink cosmetic variant not added as count padding; standard functional counterpart retained', source_url: url}); continue; }
    let reason = holdReasons[sku];
    if (family === 'makaira-sea') reason = norm(sku) === 'MK10IISEA'
      ? 'Braid conflict: shop says 350 yd / 50 lb; manufacturer-linked 2026-27 catalog page 31 says 300/50 hollow-core braid with 100 yd / 40 lb topshot. No full-spool braid rating inferred.'
      : 'Braid scope unresolved for requested flat capacity schema: shop publishes a braid length, while 2026-27 catalog page 31 labels matching rating hollow-core braid and supplies a separate mono topshot. Held rather than treating backing-under-topshot length as full-spool capacity.';
    if (reason) { held.push({sku, family, reason, source_url: url, source_file: rel + family + '.html', raw_specification: m}); continue; }
    let size = String(m.variant_size || sku.match(/\d+/)?.[0]);
    if (family === 'makaira') size = sku.slice(3).replace(/II$/, '');
    const gearMatches = [...m.gear_ratio.matchAll(/(\d+(?:\.\d+)?):1/g)].map(x => +x[1]);
    assert([1,2].includes(gearMatches.length), sku + ' speed count');
    const speeds = gearMatches.length;
    const notes = ['US-market exact-SKU specifications selected. International diameter-only tables are not blended into US capacities; their missing length-unit labels are not guessed.'];
    const sources = [url];
    const evidence = [{source_url: url, source_file: rel + family + '.html', extracted_file: rel + family + '.json', locator: `script[data-pdp-variant-data] variants[sku=${sku}].metafields`, raw_specification: m}];
    if (family === 'cold-water') {
      notes.push('Diameter recheck: live US chart heading is only Line Capacity, with no mm unit legend. Parenthetical numbers are retained verbatim but are not verified diameter anchors. The legacy global Cold Water sheet labels diameter in mm but does not label capacity length units; its distinct metric-looking ratings are not merged.');
      evidence.push({source_url:url, source_file:rel+'cold-water.html', locator:'script[data-pdp-variant-data] config.specColumns and config.variantMetafields', capacity_column_label:'Line Capacity', renderer_source_file:rel+'cold-water-models-js.html', renderer_behavior:'Header uses col.label unchanged; no unit legend added', diameter_verification:'not_verified_units'});
    }
    let monoRaw = m.line_capacity;
    if (sku === 'CVL-45B') {
      monoRaw = '580/20, 430/25, 330/30';
      sources.push(catalog);
      evidence.push({source_url: catalog, source_file: rel + 'catalog-web-44-49.txt', locator: 'catalog page 46, CVL-45B', sourceRaw: 'CVL-45B 4.0:1 2BB+1RB 21.7 28.3" 20-lbs 580/20, 430/25, 330/30 425/65, 400/80'});
      notes.push('Shop mono cell has stray closing parenthesis in 580/20); exact catalog row resolves punctuation, without changing any numeric value.');
    }
    const monoUrl = sku === 'CVL-45B' ? catalog : url;
    const mono = capacities(monoRaw, 'mono', monoUrl);
    const braidRaw = catalogBraid[sku] || m.braid_line_capacity;
    const braidUrl = catalogBraid[sku] ? catalog : url;
    const braid = capacities(braidRaw, 'braid', braidUrl);
    if (catalogBraid[sku]) {
      sources.push(catalog);
      evidence.push({source_url: catalog, source_file: rel + 'catalog-web-44-49.txt', locator: `${family === 'magda-pro' ? '48' : '49'} printed catalog page, ${sku} (case-insensitive suffix match)`, sourceRaw: `BRAIDED LINE RATING: ${catalogBraid[sku]}`});
      notes.push('Braid ratings supplied by exact-model 2026-27 US catalog row; shop braid field is blank. SKU case-only differences in La/LA are not separate models.');
    }
    let weight = parseFloat(m.weight_oz), maxDrag = /^\d+(?:\.\d+)?-lbs?$/.test(m.max_drag_pressure || '') ? parseFloat(m.max_drag_pressure) : null;
    let bearings = m.bearings, ratio = m.gear_ratio;
    let retrieves = (m.line_retrieve || '').match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
    let ipt = speeds === 1 && /["']/.test(m.line_retrieve || '') ? retrieves[0] : null;
    let byGear = speeds === 2 && retrieves.length === 2 && /"/.test(m.line_retrieve || '') ? {high: retrieves[0], low: retrieves[1]} : null;
    if (family === 'cold-water-a') {
      sources.push(catalog, globalColdWater);
      evidence.push(catalogEvidence('catalog-web-44-49.txt', sku), globalEvidence('global-cold-water-a', globalColdWater, sku));
      bearings = null;
      notes.push('Bearings held null: exact shop cells/features say 2BB+1RB, while description and US catalog say 3BB+1RB.');
      if (sku === 'CW-15DLA') {
        ipt = null;
        notes.push('Line pickup held null: US page/catalog says 29.5 in; global exact row says 63 cm. No correction inferred from the right-hand model.');
      }
      if (sku === 'CW-30DA') notes.push('Line pickup held null because exact shop cell 27.2 lacks a unit mark; raw value retained.');
    }
    if (family === 'solterra-slx-b') {
      maxDrag = null;
      notes.push('Maximum drag held null: US cell is a paired value without strike/full labels in this table. Paired raw value retained.');
      if (speeds === 2) {
        byGear = null;
        notes.push('Gear-specific pickup held null: US inches and global cm rows disagree; no pickup calculated from gear ratio.');
      }
      if (['SLX-20b','SLX-30b','SLX-20IIb','SLX-30IIb','SLX-10Lb','SLX-15Lb','SLX-20Lb'].includes(sku)) {
        weight = null;
        notes.push('Reel weight held null: US ounce row and global gram row differ materially for this exact SKU.');
      }
      if (sku === 'SLX-50WIIb') {ratio = null; notes.push('Gear ratio held null: US high gear 3.1:1 differs from global 3.2:1; two-speed identity remains verified.');}
      sources.push(globalSolterra);
      evidence.push(globalEvidence('global-solterra-b', globalSolterra, sku));
    }
    if (family === 'cavalla') {
      maxDrag = /12/.test(sku) ? 34 : 24;
      notes.push('Maximum is full drag: US description explicitly identifies 24 to 34 lb at full; row gives paired strike/full figures.');
      if (sku === 'CAV-5NS-TB') {
        bearings = null;
        notes.push('Bearing designation held null: shop exact row says 4BB, US catalog says 4HPB.');
        sources.push(catalog);
        evidence.push(catalogEvidence('catalog-web-39-42.txt', sku));
      }
    }
    if (family === 'alijos') {
      maxDrag = Math.max(...m.max_drag_pressure.match(/\d+/g).map(Number));
      sources.push(catalog);
      evidence.push({source_url: catalog, source_file: rel+'catalog-web-39-42.txt', locator: 'printed catalog page 39, exact SKU row; separate MAX DRAG @ STRIKE / MAX DRAG @ FULL columns', sourceRaw: `MAX DRAG @ FULL ${maxDrag}-lbs`});
    }
    const ratings = [...mono, ...braid].map(c => ({material:c.material, strengthLb:c.lb, length:c.yards, unit:'yd', sourceUrl:c.source_url, dateChecked:date, sourceRaw:c.raw}));
    if (family === 'convector-b') {
      const row = read('global-convector-b.extracted.json').tables[0].find(r=>norm(r[0]) === norm(sku));
      assert(row);
      for (const [diameterMm, length] of [[0.35,220],[0.40,170],[0.45,130]]) ratings.push({material:'mono', diameterMm, length, unit:'m', sourceUrl:globalConvector, dateChecked:date, sourceRaw:row[3], verification_status:'verified_exact_sku_manufacturer_diameter'});
      sources.push(globalConvector);
      evidence.push({source_url:globalConvector, source_file:rel+'global-convector-b.html', extracted_file:rel+'global-convector-b.extracted.json', locator:`SPECIFICATION exact ${sku} row; explicit mm/M and LBS/YDS labels`, sourceRaw:row.join(' | ')});
    }
    if (!braid.length) notes.push('No independent braid capacity published in the selected exact-SKU sources.');
    if (m.retrieve === null) notes.push('Retrieve hand not supplied in the exact shop specification row; left null.');
    const [intro, guidance] = editorial(family, sku, size, m.retrieve, speeds);
    const r = {
      id:`okuma-${slug(model)}-${slug(sku)}`, brand:'Okuma', model, sku, manufacturer_sku:sku,
      size_label:sku.replace(/^[^-]+-/, ''), size_class:size.replace(/\D/g, ''), reel_type:type, retrieve_hand:m.retrieve,
      generation, notes:notes.join(' '), drag_system:family === 'classic' ? 'Star drag; multi-disc Rulidium' : p.productType === 'Star Drag Reel' ? 'Star drag; multi-disc Carbonite' : 'Lever drag; Carbonite',
      speed_count:speeds, gear_ratio:ratio, max_drag_lb:maxDrag, weight_oz:Number.isFinite(weight) ? weight : null, bearings,
      line_retrieve_in:speeds === 2 ? null : ipt, ...(speeds === 2 ? {retrieve_by_gear:byGear} : {}),
      capacity_options:mono, braid_capacity_options:braid, published_capacity_ratings:ratings,
      source_url:url, spec_verification_sources:[...new Set(sources)], source_file:rel+family+'.html', source_evidence:evidence,
      spec_date_checked:date, source_region:'US', capacity_units:'US chart pairs are yards/pound-test; published source order preserved. Only explicitly labeled mm/M pairs are admitted as diameter anchors.',
      unit_conversions:[], applications:e.applications, application_source_urls:[url], application_scope:'Manufacturer product-level technique tags; family context, not a species or size guarantee.',
      editorial_intro:intro, editorial_guidance:guidance,
      editorial_provenance:{classification:'Original ReelCalc editorial interpretation; not personal testing', basis:'Exact manufacturer specifications, product features and family technique tags', source_urls:[...new Set(sources)]},
      image_url:e.images[0].replace(/^http:/,'https:'), image_source_url:url, image_scope:'representative_family',
      image_alt:`Representative Okuma ${model} family photo; not an exact-size or retrieve-side image of ${sku}`,
      image_note:'Official product-page family image. Model, size and handle side in the photograph may differ from the selected SKU.',
      size_label_note:'Full manufacturer size suffix retained for unique display and URL identity; size_class remains numeric.',
    };
    if (['cold-water','cold-water-a','convector-b','convector-levelwind','magda-pro','classic'].includes(family) || family === 'solterra-slx-b' && /Lb$/.test(sku)) r.levelwind = true;
    if (r.line_retrieve_in !== null || byGear) {
      Object.assign(r, speeds === 2 ? {retrieve_by_gear_verified:true, retrieve_by_gear_status:'verified_exact_sku_manufacturer', retrieve_by_gear_source_url:url} : {ipt_verified:true, ipt_status:'verified_exact_sku_manufacturer', ipt_source_url:url});
      r.retrieve_evidence = {sku, checked_date:date, source_url:url, source_file:r.source_file, status:'verified_exact_sku_manufacturer', manufacturer_column_labels:['Gear Ratio','Line Retrieve'], sourceRaw:m.line_retrieve, derived_from_gear_ratio:false, gear_mapping_basis:speeds===2 ? 'Paired exact-model published ratios and inch pickup values in high/low order' : 'Single-speed exact-model line retrieve in inches', limitation:'Published pickup depends on spool fill; no constant retrieval at every fill level is claimed.'};
    }
    const detail = numericIntroDetail(r, family, records.length);
    r.editorial_intro += ' ' + detail.text;
    const {text:detailText, ...detailEvidence} = detail;
    r.editorial_numeric_detail = detailEvidence;
    records.push(r);
  }
}

assert.equal(records.length, 63, 'Final reviewed batch must retain all 63 records');
assert.equal(new Set(records.map(x=>norm(x.sku))).size, records.length, 'Duplicate new SKU');
assert.equal(new Set(records.map(x=>x.id)).size, records.length, 'Duplicate id');
assert.equal(new Set(records.map(x=>[x.brand,x.model,x.size_label].map(norm).join('|'))).size, records.length, 'Normalized brand/model/size collision');
for (const r of records) {
  assert(r.editorial_intro.includes(r.sku), r.sku+' absent from intro');
  assert(r.editorial_intro.includes(String(r.editorial_numeric_detail.value)), r.sku+' numeric intro detail missing');
  if (previousIds.has(r.sku)) assert.equal(r.id, previousIds.get(r.sku), r.sku+' id changed');
  assert(!existingSkus.has(norm(r.sku)), r.sku+' existing duplicate');
  assert(r.capacity_options.length || r.published_capacity_ratings.some(x=>x.diameterMm), r.sku+' lacks capacity');
  assert(r.speed_count!==2 || r.line_retrieve_in===null, r.sku+' scalar two-speed pickup');
  assert(r.applications.length, r.sku+' lacks application source');
  assert(r.published_capacity_ratings.every(x=>x.dateChecked===date));
  assert(!r.published_capacity_ratings.some(x=>x.strengthLb && x.verification_status), r.sku+' pound-test mislabeled diameter verification');
  assert(fs.existsSync(path.join(repo,r.source_file)));
}
fs.writeFileSync(path.join(out,'okuma.json'), JSON.stringify(records,null,2)+'\n');
fs.writeFileSync(path.join(dir,'held.json'), JSON.stringify({held,excluded},null,2)+'\n');
const result = {admitted:records.length, diameter_models:records.filter(r=>r.published_capacity_ratings.some(c=>c.diameterMm)).length, diameter_ratings:records.flatMap(r=>r.published_capacity_ratings).filter(c=>c.diameterMm).length, braid_models:records.filter(r=>r.braid_capacity_options.length).length, held:held.length, excluded:excluded.length, by_family:Object.fromEntries([...new Set(records.map(r=>r.model))].map(m=>[m,records.filter(r=>r.model===m).length])), null_specs:Object.fromEntries(['weight_oz','max_drag_lb','bearings','retrieve_hand','gear_ratio','line_retrieve_in','retrieve_by_gear'].map(k=>[k,records.filter(r=>r[k]===null).map(r=>r.sku)]))};
fs.writeFileSync(path.join(dir,'validation.json'), JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
