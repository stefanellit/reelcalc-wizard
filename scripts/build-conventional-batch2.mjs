import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generateReelPage } from './generate-reel-page.mjs';
import { renderPreviewDocument, renderSquarespaceBlock } from './reel-pages/render.mjs';
import { normalizeAffiliateRegistry, ensureAmazonReelOffer } from './reel-pages/affiliates.mjs';
import { validateGeneratedPage } from './reel-pages/validate.mjs';
import { headers, importDescription, escape } from './product-expansion-2026-10/build-pages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseCommit = '2df16ba00bac0837cbd02c8dcdd9cac5d9f7d193';
const output = 'outputs/conventional-expansion-2026-12-05-batch2';
const research = 'research/conventional-expansion-2026-12-05-batch2';
const delivery = path.resolve(root, '../../outputs/conventional-reel-batch2-2026-12-05');
const read = file => JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8'));
const save = (file, text) => { const dest = path.resolve(root, file); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, text); };
const write = (file, value) => save(file, JSON.stringify(value, null, 2) + '\n');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const normal = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const original = file => execFileSync('git', ['show', `${baseCommit}:${file}`], { cwd: root, maxBuffer: 128e6 });
function baseline(file) {
  const bytes = original(file);
  const backup = path.join(delivery, 'originals', file);
  if (!fs.existsSync(backup)) save(backup, bytes);
  return JSON.parse(bytes.toString('utf8'));
}
const protectedFiles = ['data/reels.json', 'data/lines.json', 'data/reel-diameter-evidence.json', 'js/calculator-core.js', 'js/recommendation-engine.js', 'js/reel-page-calculator.js', 'js/analytics.js'];
for (const file of protectedFiles) {
  assert.equal(fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n'), original(file).toString('utf8').replace(/\r\n/g, '\n'), `Protected file changed: ${file}`);
}
for (const file of ['index.html', 'js/wizard.js', 'js/wizard-embed-loader.js', 'js/squarespace-reel-page-loader.js']) {
  const backup = path.join(delivery, 'originals', file);
  if (!fs.existsSync(backup)) save(backup, original(file));
}
const baseReels = baseline('data/reels.json');
const baseConventional = baseline('data/conventional-guide-reels.json');
const registry = baseline('data/reel-pages.json');
const embeds = baseline('data/reel-page-embeds.json');
const rawAffiliates = baseline('data/reel-affiliates.json');
const affiliates = normalizeAffiliateRegistry(rawAffiliates);
const lines = read('data/lines.json');
const brands = ['penn', 'shimano', 'okuma', 'daiwa'];
const candidates = brands.flatMap(brand => {
  const value = read(`${research}/${brand}.json`);
  assert(Array.isArray(value), `${brand}: research must be an array`);
  return value;
});
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js/calculator-core.js'), 'utf8'), sandbox);
const core = sandbox.window.ReelCalcCore;
const known = [...baseReels, ...baseConventional];
const ids = new Set(known.map(r => r.id));
const skuKeys = new Set(known.flatMap(r => [r.sku, r.manufacturer_sku].filter(Boolean).map(s => normal(r.brand) + '|' + normal(s))));
const names = new Set(known.map(r => normal(r.brand + ' ' + r.model + ' ' + r.size_label)));
const added = [], admittedDiameters = [], held = [];
// Keep research caveats in provenance, not in the reader-facing generation label.
const generationLabels = new Map([
  ['Current exact TR2000LD row; do not merge older Charter Special tables carrying different gearing or drag specifications.', null],
  ['Original non-A Talica; single- and two-speed SKUs kept separate from Talica II A.', 'Original Talica (non-A)'],
  ['Talica 20BFC single-speed Billfish Concept; not Talica 20II or 20IIA.', 'Billfish Concept (BFC)'],
  ['Talica II A redesign; separate from original non-A two-speed Talica.', 'II A'],
  ['Tekota A redesigned generation; HG/PG, LC/non-LC, handed and meter-counter variants kept separate.', 'A'],
  ['Tiagra; TI16 retained without an invented A suffix; exact A/W/LRS suffixes preserved.', null],
  ['TLD IIA two-speed; separate from single-speed TLD and earlier non-A TLD II.', 'II A'],
  ['Torium A HG/PG generation; AL exact SKU retained; not Torium Jigging Special or older unsuffixed Torium.', 'A'],
  ['Tyrnos II two-speed; not the single-speed Tyrnos.', 'II'],
  ['Original CW-153/203/303/453 D/DLX series, not Cold Water A', 'Original D/DLX series'],
  ['CW-DA/DLA/DHA A generation; not low-profile 354/454 reels', 'A'],
  ['CV-DB/DLB B generation', 'B'],
  ['CVL-B levelwind family; not CV-DB line counter', 'B levelwind'],
  ['DXT/DLXT generation; not DT or meter-counter variants', 'DXT/DLXT'],
  ['SLX b generation; exact suffix retained', 'SLX b'],
  ['Standard Cavalla; TB is single-speed jigging, II is two-speed', 'Standard Cavalla'],
  ['Standard gold Makaira II; not SEa or SEa-GOLD', 'Standard gold Makaira II'],
  ['Alijos II two-speed generation', 'Alijos II'],
  ['CLX/XP La generation', 'La'],
  ['Black CSa generation; official shop SKU casing retained', 'CSa']
]);
for (const raw of candidates) {
  for (const key of ['id', 'brand', 'model', 'sku', 'size_label', 'source_url', 'source_file', 'image_url']) assert(raw[key], `${raw.id}: missing ${key}`);
  assert(/conventional|overhead/.test(raw.reel_type), `${raw.id}: incorrect category`);
  assert(!ids.has(raw.id), `Duplicate ID: ${raw.id}`);
  const keys = [raw.sku, raw.manufacturer_sku].filter(Boolean).map(s => normal(raw.brand) + '|' + normal(s));
  assert(!keys.some(key => skuKeys.has(key)), `Duplicate SKU: ${raw.brand} ${raw.sku}`);
  const name = normal(raw.brand + ' ' + raw.model + ' ' + raw.size_label);
  assert(!names.has(name), `Duplicate model: ${raw.id}`);
  const r = structuredClone(raw);
  if (generationLabels.has(r.generation)) {
    r.generation_source_note = r.generation;
    r.generation = generationLabels.get(r.generation);
  }
  if ((r.data_warnings || []).length) { held.push({ id: r.id, reason: r.data_warnings }); continue; }
  r.manufacturer_capacity_ratings = (r.published_capacity_ratings || []).filter(row =>
    row.verification_status === 'verified_exact_sku_manufacturer_diameter' && row.diameterMm > 0 && row.length > 0 && ['mono', 'braid'].includes(row.material) && ['m', 'yd'].includes(row.unit)
  ).map(row => ({
    id: 'diam-' + hash([r.id, row.material, row.diameterMm, row.length, row.unit].join('|')).slice(0, 24), reel_id: r.id, material: row.material,
    original: { diameter: { value: row.diameterMm, unit: 'mm' }, capacity: { value: row.length, unit: row.unit } },
    normalized: { diameter_mm: row.diameterMm, capacity_meters: row.unit === 'm' ? row.length : row.length * 0.9144 },
    verification_status: 'verified_source', calculation_eligible: true, exact_model_verified: true,
    source_model: r.sku, source_url: row.sourceUrl, date_checked: '2026-12-05',
    evidence_file: `${research}/admitted-diameter-evidence.json`, research_file: r.source_file
  }));
  const options = (r.capacity_options || []).filter(row => row.lb > 0 && row.yards > 0 && (!row.material || row.material === 'mono'));
  r.capacity_options = options.map(row => {
    const diameter = core.assumedRatingDiameter('mono', row.lb);
    assert(diameter > 0, `${r.sku}: no existing reference for ${row.lb} lb`);
    return { ...row, diameter_in: diameter, spool_space: Number((row.yards * diameter * diameter).toFixed(6)), diameter_source: 'ReelCalc estimated mono reference' };
  });
  const fallback = r.capacity_options[Math.floor(r.capacity_options.length / 2)];
  const printed = r.manufacturer_capacity_ratings.find(row => row.material === 'mono');
  if (fallback) {
    Object.assign(r, { capacity_yards: fallback.yards, rated_line_lb: fallback.lb, rated_line_diameter_in: fallback.diameter_in, spool_space: fallback.spool_space,
      capacity_reference_type: 'mono', reference_diameter_provenance: 'estimated', capacity_data_source: 'Manufacturer-published capacities; verified same-material diameters first, existing estimated reference otherwise',
      reference_diameter_details: { manufacturer_verified: false, method: 'Existing ReelCalcCore.assumedRatingDiameter mono lookup; middle published mono row, unchanged import policy', source_file: 'js/calculator-core.js' } });
  } else if (printed) {
    const diameter = printed.normalized.diameter_mm / 25.4;
    const yards = printed.normalized.capacity_meters / 0.9144;
    Object.assign(r, { capacity_yards: yards, rated_line_lb: null, rated_line_diameter_in: diameter, spool_space: yards * diameter * diameter,
      capacity_reference_type: 'mono', reference_diameter_provenance: 'verified', reference_from_printed_diameter: true, capacity_data_source: 'Manufacturer-published diameter and capacity' });
  } else { held.push({ id: r.id, reason: ['No usable published mono capacity or exact-model mono diameter reference.'] }); continue; }
  assert((r.published_capacity_ratings || []).length, `${r.id}: no original capacity rows`);
  r.capacity_note ||= r.capacity_options.map(row => `${row.lb}-${row.yards}`).join(', ');
  r.braid_capacity_note ||= (r.braid_capacity_options || []).map(row => `${row.lb}-${row.yards}`).join(', ');
  r.capacity_status = 'ready'; r.data_warnings = [];
  r.bearings ||= 'Not confirmed in the cited specifications';
  if (Number(r.speed_count) === 2) r.line_retrieve_in = null;
  if (r.retrieve_by_gear_verified === true) r.retrieve_by_gear_verification_status = 'verified';
  r.applications ||= r.intended_applications || [];
  r.editorial = { ...r.editorial };
  if (r.editorial_intro) r.editorial.intro = r.editorial_intro;
  if (r.editorial_guidance) r.editorial.who = Array.isArray(r.editorial_guidance) ? r.editorial_guidance.join(' ') : r.editorial_guidance;
  assert(r.editorial.intro && r.editorial.who, `${r.id}: model-specific editorial required`);
  assert(r.editorial.intro.includes(r.sku), `${r.id}: intro must identify the exact model`);
  r.search_text = [r.brand, r.model, r.size_label, r.sku, r.manufacturer_sku, ...r.applications].filter(Boolean).join(' ').toLowerCase();
  ids.add(r.id); names.add(name); keys.forEach(key => skuKeys.add(key));
  admittedDiameters.push(...r.manufacturer_capacity_ratings);
  added.push(r);
}
added.sort((a, b) => [a.brand, a.model, a.size_label].join(' ').localeCompare([b.brand, b.model, b.size_label].join(' '), undefined, { numeric: true }));
assert(added.length > 0, 'No verified additions');
const catalog = [...baseConventional, ...added];
const imageCache = new Map();
async function imageFor(r) {
  if (!imageCache.has(r.image_url)) {
    const existing = registry.pages.find(p => p.imageOriginalUrl === r.image_url && p.imageUrl?.startsWith(registry.assetBaseUrl));
    if (existing) { imageCache.set(r.image_url, existing.imageUrl); }
    else {
      const ext = path.extname(new URL(r.image_url).pathname).match(/^\.(jpe?g|png|webp|avif)$/i)?.[0] || '.jpg';
      const file = `assets/conventional-reels/${hash(r.image_url).slice(0, 20)}${ext}`;
      if (!fs.existsSync(path.join(root, file))) {
        const local = r.image_local_path || r.image_local_file;
        const source = local && path.resolve(root, local);
        if (source && fs.existsSync(source)) save(file, fs.readFileSync(source));
        else {
          const response = await fetch(r.image_url, { signal: AbortSignal.timeout(60000) });
          assert(response.ok && /^image\//.test(response.headers.get('content-type') || ''), `Image unavailable: ${r.image_url}`);
          save(file, Buffer.from(await response.arrayBuffer()));
        }
      }
      imageCache.set(r.image_url, registry.assetBaseUrl + '/' + file);
    }
  }
  return imageCache.get(r.image_url);
}
const entries = [];
for (const r of added) {
  const s = slug([r.brand, r.model, r.size_label].join(' '));
  const pagePath = '/reel-pages/p/' + s;
  assert(!registry.pages.some(p => p.path === pagePath || p.reelId === r.id), `Page collision: ${pagePath}`);
  ensureAmazonReelOffer(affiliates, r);
  rawAffiliates.reels[r.id] = affiliates.reels[r.id];
  rawAffiliates.reels[r.id].offers.amazon.reel.label = `Search Amazon for ${r.brand} ${r.model} ${r.size_label} (${r.sku})`;
  const page = { reelId: r.id, path: pagePath, family: slug(r.brand + ' ' + r.model), imageUrl: await imageFor(r), imageAlt: r.image_alt || `${r.brand} ${r.model}, representative manufacturer family photograph`,
    imageOriginalUrl: r.image_url, imageSourcePage: r.image_source_url || r.source_url, imageMethod: 'verified-manufacturer-image', imageScope: r.image_scope,
    verifiedLive: false, unavailableSpecs: {}, directoryReel: Object.fromEntries(['id', 'brand', 'model', 'sku', 'size_label', 'size_class', 'reel_type'].map(key => [key, r[key]])), editorial: { ...r.editorial } };
  for (const key of ['weight_oz', 'max_drag_lb', 'line_retrieve_in']) if (!(r[key] > 0)) page.unavailableSpecs[key] = key === 'line_retrieve_in' && r.retrieve_by_gear_verification_status === 'verified' ? 'See the verified high/low gear rates below; no combined retrieve is assumed.' : 'Not confirmed in the cited exact-model manufacturer specifications';
  registry.pages.push(page);
  entries.push({ r, page, slug: s });
}
const checks = [], matrix = [headers];
for (const { r, page, slug: s } of entries) {
  const result = generateReelPage(r.id, { reels: [...baseReels, ...catalog], lines, registry, affiliates: rawAffiliates });
  assert.equal(result.status, 'generated', JSON.stringify({ sku: r.sku, status: result.status, problems: result.problems, failures: result.validation?.failures }));
  const m = result.model;
  // Link only to guides already public until this batch is imported and approved.
  m.related = m.related.filter(link => registry.pages.some(p => p.reelId === link.reelId && p.verifiedLive === true));
  const block = renderSquarespaceBlock(m, registry.assetBaseUrl);
  const validation = validateGeneratedPage({ html: block, reel: m.reel, model: m, registry, projectFiles: { calculatorExists: true, coreExists: true, mobileCssPresent: true } });
  assert.equal(validation.status, 'PASSED', JSON.stringify({ sku: r.sku, failures: validation.failures }));
  save(`generated/reel-pages/p/${s}-squarespace.html`, block);
  save(`generated/reel-pages/p/${s}-preview.html`, renderPreviewDocument(m, renderSquarespaceBlock(m, '/').replaceAll(registry.assetBaseUrl + '/', '/')).replace('<head>', '<head><meta name="robots" content="noindex">'));
  embeds.pages[s] = { reelId: r.id, pageTitle: m.pageTitle, seoTitle: m.seoTitle, metaDescription: m.metaDescription, canonicalPath: page.path, imageUrl: page.imageUrl, imageAlt: page.imageAlt,
    ...Object.fromEntries(['intro', 'introVariant', 'introDetailMode', 'introFeatureNames', 'introEvidenceSource', 'introEvidenceKey'].map(key => [key, m[key]])), related: m.related, sizeGuide: null,
    calculator: { ...m.calculatorDefaults, catalog: 'conventional', defaultMode: 'capacity' },
    content: { ...Object.fromEntries(['who', 'calculatorIntro', 'setupIntro', 'setupRows', 'specsIntro', 'faqBraid', 'capacityIntro', 'capacityRows', 'monoText', 'braidText', 'faqCapacity', 'faqTopshot'].map(key => [key, m[key]])), quickAnswer: m.recommendation.quickAnswer } };
  const row = Object.fromEntries(headers.map(header => [header, '']));
  Object.assign(row, { 'Product Type [Non Editable]': 'SERVICE', 'Product Page': 'reel-pages', 'Product URL': s, Title: m.pageTitle, Description: importDescription(block), SKU: 'RC' + hash(r.id).slice(0, 18).toUpperCase(), MPN: r.sku,
    Price: '0', 'On Sale': 'No', Stock: 'Unlimited', Tags: 'reelcalc-reel-guide', Visible: 'No', 'Hosted Image URLs': page.imageUrl });
  matrix.push(headers.map(header => row[header]));
  checks.push({ id: r.id, sku: r.sku, brand: r.brand, name: m.reel.displayName, path: page.path, slug: s, source: r.source_url, imageUrl: page.imageUrl,
    verifiedDiameterMaterials: [...new Set(r.manufacturer_capacity_ratings.map(rating => rating.material))], missingSpecs: page.unavailableSpecs, validationChecks: validation.checks });
}
registry.version++; embeds.version++;
write('data/conventional-guide-reels.json', catalog);
write('data/reel-pages.json', registry);
write('data/reel-page-embeds.json', embeds);
write('data/reel-affiliates.json', rawAffiliates);
write(`${research}/admitted-diameter-evidence.json`, admittedDiameters);
write(`${output}/import-matrix.json`, matrix);
const csvPath = path.join(delivery, `UPLOAD-${added.length}-CONVENTIONAL-REEL-PAGES.csv`);
write(`${output}/build-report.json`, { baseCommit, newReels: added.length, totalConventional: catalog.length, byBrand: Object.fromEntries([...new Set(added.map(r => r.brand))].map(brand => [brand, added.filter(r => r.brand === brand).length])),
  held, checks, csvPath, importMatrixPath: `${output}/import-matrix.json`, protectedFiles, formulasChanged: false, squarespacePagesPublished: false });
save(`${output}/review.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Conventional reel batch review</title><style>body{font:16px/1.6 Arial,sans-serif;color:#20342f;max-width:1050px;margin:32px auto;padding:0 20px}a{color:#146a54}table{border-collapse:collapse;width:100%}td,th{padding:10px;text-align:left;border-bottom:1px solid #dfe6e2;overflow-wrap:anywhere}input{font:inherit;padding:10px;width:100%;box-sizing:border-box}h1{font-size:28px}img{width:72px;height:72px;object-fit:contain}@media(max-width:650px){th:first-child,td:first-child{display:none}td,th{padding:7px;font-size:14px}}</style></head><body><h1>${added.length} New Conventional Reel Guides</h1><input type="search" aria-label="Find a reel" placeholder="Brand, model or code"><table><thead><tr><th>Photo</th><th>Reel guide</th><th>Model code</th></tr></thead><tbody>${checks.map(row => `<tr><td><img src="${escape(row.imageUrl.replace(registry.assetBaseUrl, ''))}" alt="" loading="lazy"></td><td><a href="${escape(row.path)}">${escape(row.name)}</a></td><td>${escape(row.sku)}</td></tr>`).join('')}</tbody></table><script>document.querySelector('input').addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('tbody tr').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(q));});</script></body></html>`);
console.log(JSON.stringify({ newReels: added.length, totalConventional: catalog.length, held: held.length, csvPath, matrixReady: true }));
