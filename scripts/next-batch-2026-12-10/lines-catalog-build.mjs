import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { root, directory, read, json, source, scriptJson, rapalaProduct, tableRows, all, attr, text } from './lines-catalog-evidence.mjs';

const manifestFile = `${directory}/lines-catalog-manifest.json`;
const manifest = json(manifestFile);
const previousCandidateHash = manifest.baseline?.candidate_sha256;
const baselineFile = 'outputs/next-batch-2026-12-10/originals/data/lines.json';
const baselineText = read(baselineFile), baseline = JSON.parse(baselineText);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const save = (file, value) => fs.writeFileSync(path.join(root, file), JSON.stringify(value, null, 2) + '\n');
assert.equal(baseline.length, 1330);
assert.equal(manifest.families.length, 25);
const evidence = { schema_version: 1, date: '2026-12-10', baseline_sha256: hash(baselineText), families: [], rows: [] };
const additions = [];
const diameterProof = new Map();
const assetProof = new Map();
const packageHolds = [];
const firstNumber = value => Number(String(value).replace(/,/g, '').match(/\d+(?:\.\d+)?/)?.[0]);
const numericString = value => String(value).match(/(?:\d+)?\.\d+|\d+/)?.[0];
const sameNumber = (actual, expected, label) => assert.equal(Number(actual), Number(expected), label);
const allowedStrength = (family, lb) => family.rows.some(row => row.lb === lb);
const packageRow = (lb, length, unit, extra) => ({ lb, yards: unit === 'm' ? length / 0.9144 : length,
  ...(unit === 'm' ? { meters: length } : {}), source_length_unit: unit, published_length: `${length} ${unit}`, ...extra });

function assertDiameter(family, lb, inches, millimeters, proof) {
  const planned = family.rows.find(row => row.lb === lb);
  assert(planned, `Unexpected strength ${family.plan_family_id}/${lb}`);
  if (inches != null) sameNumber(inches, planned.diameter_in, `${family.plan_family_id}/${lb} inch changed`);
  if (millimeters != null) sameNumber(millimeters, planned.diameter_mm, `${family.plan_family_id}/${lb} mm changed`);
  const key = `${family.plan_family_id}/${lb}`;
  const value = { published_diameter: { inches: inches ?? null, millimeters: millimeters ?? null }, ...proof };
  if (diameterProof.has(key)) assert.deepEqual(diameterProof.get(key).published_diameter, value.published_diameter, `Conflicting package diameters: ${key}`);
  else diameterProof.set(key, value);
}

function shopifyPackages(family) {
  const productUrls = family.sources.filter(url => /\/products\//.test(url) && !/\.js$/.test(url));
  const result = [];
  for (const url of productUrls) {
    const productSource = source(url + '.js');
    const product = JSON.parse(productSource.body);
    const productPage = source(url);
    const meta = family.brand === 'Berkley' ? scriptJson(productPage.doc, 'ProductVariantsMetafields') : null;
    const optionNames = product.options.map(option => typeof option === 'string' ? option : option.name);
    const strengthIndex = optionNames.findIndex(name => /Strength|Pound Test|LB Test|^Test$/i.test(name));
    const lengthIndex = optionNames.findIndex(name => /Length|Yards/i.test(name));
    const colorIndex = optionNames.findIndex(name => /Color/i.test(name));
    assert(strengthIndex >= 0, `Strength option missing: ${url}`);
    for (const variant of product.variants) {
      const options = variant.options || [variant.option1, variant.option2, variant.option3].filter(value => value != null);
      const lb = firstNumber(options[strengthIndex]);
      if (!allowedStrength(family, lb)) continue;
      let lengthPrinted = lengthIndex >= 0 ? options[lengthIndex] : null;
      if (!lengthPrinted && family.plan_family_id === 'sunline-fc-ice-premium') {
        assert.match(product.description, /100 YD/i); lengthPrinted = '100 YD';
      }
      if (!lengthPrinted && family.plan_family_id === 'sunline-model-fc') {
        assert.match(product.description, /110yd/i); lengthPrinted = '110yd';
      }
      assert(lengthPrinted && /yd|yards|\bm\b/i.test(lengthPrinted), `Unknown package length: ${url}/${variant.id}`);
      const unit = /yd|yard/i.test(lengthPrinted) ? 'yd' : 'm';
      const length = firstNumber(lengthPrinted);
      assert(length > 0 && variant.sku, `Invalid package identity: ${url}/${variant.id}`);
      let modelNumber;
      if (meta) {
        const specs = meta[String(variant.id)];
        assert(specs, `Missing variant metadata: ${url}/${variant.id}`);
        sameNumber(firstNumber(specs['Break Strength']), lb, 'Variant strength mismatch');
        assert.match(specs['Line Diameter'], /in\b/);
        assertDiameter(family, lb, numericString(specs['Line Diameter']), null,
          { source_url: url, file: productPage.evidence.file, sha256: productPage.evidence.sha256, method: 'Manufacturer ProductVariantsMetafields joined to exact Shopify variant ID' });
        modelNumber = specs['Model #'];
      }
      if (family.plan_family_id === 'seaguar-tactx') {
        const printed = options[strengthIndex].match(/([.\d]+)\s*in\.\s*\/\s*([.\d]+)\s*mm/);
        assert(printed, 'Missing TactX printed pair');
        assertDiameter(family, lb, printed[1], printed[2], { source_url: url + '.js', file: productSource.evidence.file,
          sha256: productSource.evidence.sha256, method: 'Exact manufacturer variant LB Test option, conflicting 10 and 80 lb excluded' });
      }
      const image = variant.featured_image?.src || product.featured_image;
      if (image && !assetProof.has(family.plan_family_id)) assetProof.set(family.plan_family_id, new URL(image, url).href);
      result.push(packageRow(lb, length, unit, { published_length: lengthPrinted,
        color: colorIndex >= 0 ? options[colorIndex] : null, sku: String(variant.sku), variant_id: String(variant.id),
        ...(modelNumber ? { manufacturer_model: modelNumber } : {}),
        source_url: `${url}?variant=${variant.id}`, evidence_file: productSource.evidence.file,
        evidence_sha256: productSource.evidence.sha256, evidence_kind: 'manufacturer-exact-variant',
        original_variant_title: variant.title }));
    }
  }
  return result;
}

function rapalaPackages(family) {
  const url = family.sources[0], src = source(url), product = rapalaProduct(src.doc);
  const result = [];
  for (const child of product.configurable_children) {
    const lb = Number(child.test_lb_value);
    if (!allowedStrength(family, lb)) continue;
    assert.match(child.diameter_in_value, /^\d*\.\d+"?$/);
    assertDiameter(family, lb, numericString(child.diameter_in_value), null, { source_url: url, file: src.evidence.file,
      sha256: src.evidence.sha256, original_label: child.diameter_in_value, method: 'Manufacturer configurable_children, exact child SKU and labelled diameter' });
    const printed = child.yard_spool_value || child.capacity_value;
    assert.match(printed, /Yd/i);
    result.push(packageRow(lb, firstNumber(printed), 'yd', { published_length: printed, color: child.color_value,
      sku: child.sku, variant_id: String(child.id), source_url: `${url}?childSku=${child.sku}`,
      evidence_file: src.evidence.file, evidence_sha256: src.evidence.sha256, evidence_kind: 'manufacturer-exact-child-sku' }));
  }
  if (product.image) assetProof.set(family.plan_family_id, 'https://www.rapala.eu/img/940/940/resize/catalog/product' + product.image);
  return result;
}

function wooPackages(family) {
  const url = family.sources[0], src = source(url);
  const form = all(src.doc, node => attr(node, 'data-product_variations'))[0];
  const variants = JSON.parse(attr(form, 'data-product_variations'));
  const labels = new Map(all(form, node => node.tagName === 'option').map(node => [attr(node, 'value'), text(node)]));
  const result = [];
  for (const variant of variants) {
    const spec = variant.attributes.attribute_pa_spec, label = labels.get(spec);
    assert(label, `Unknown variation spec ${spec}`);
    const lb = firstNumber(label), length = Number(label.match(/(\d+)m/)?.[1]);
    if (!allowedStrength(family, lb) || length !== 100) continue;
    assert(variant.sku, 'Missing VARIVAS identity');
    const color = family.plan_family_id === 'varivas-super-trout-advance' ? 'Misty Brown' : 'Clear / fluorescent flash pink marking';
    result.push(packageRow(lb, length, 'm', { color, sku: String(variant.sku), variant_id: String(variant.variation_id),
      published_length: '100m', source_url: `${url}?attribute_pa_spec=${encodeURIComponent(spec)}`,
      evidence_file: src.evidence.file, evidence_sha256: src.evidence.sha256, evidence_kind: 'manufacturer-exact-variation', original_variant_title: label }));
    if (variant.image?.url) assetProof.set(family.plan_family_id, variant.image.url);
  }
  return result;
}

function momoiPackages(family) {
  const src = source(family.sources[0]), table = tableRows(src.doc)[0];
  const result = [];
  for (const cells of table.slice(1)) {
    const lb = Number(cells[0]);
    if (!allowedStrength(family, lb)) continue;
    const pair = cells[1].match(/([.\d]+)mm\s*\/\s*([.\d]+)in/);
    assert(pair);
    assertDiameter(family, lb, pair[2], pair[1], { source_url: family.sources[0], file: src.evidence.file,
      sha256: src.evidence.sha256, method: 'Manufacturer lb/diameter/length matrix' });
    for (let index = 2; index < cells.length; index++) {
      const cell = cells[index];
      let yards = null;
      if (cell === 'X') yards = firstNumber(table[0][index]);
      else if (/yds/.test(cell)) yards = firstNumber(cell);
      if (!yards) continue;
      result.push(packageRow(lb, yards, 'yd', { color: null, sku: null,
        ...(cell.includes('ONLY BB & HV') ? { color_scope: ['Brilliant Blue', 'High Vis'], color_scope_printed: 'ONLY BB & HV' } : {}),
        published_length: cell === 'X' ? table[0][index] : cell, package_class: table[0][index],
        source_url: family.sources[0], evidence_file: src.evidence.file, evidence_sha256: src.evidence.sha256,
        evidence_kind: 'manufacturer-strength-length-chart',
        package_note: 'Strength and length verified; exact SKU/color combination not supplied by this chart. Do not imply an exact retailer match.' }));
    }
  }
  return result;
}

function tufPackages(family) {
  const src = source(family.sources[0]);
  const allowed = new Set(['XP6150GN', 'XP15150GN', 'XP20150GN', 'XP30150GN', 'XP40150GN', 'XP65150GN', 'XP100300GN', 'XP1002500GN']);
  const rows = tableRows(src.doc).find(table => table[0][0] === 'Reference');
  const result = [];
  for (const cells of rows.slice(1).filter(row => allowed.has(row[0]))) {
    const lb = firstNumber(cells[1]), pair = cells[2].match(/([.\d]+)in\s*\|\s*([.\d]+)mm/);
    assert(pair);
    assertDiameter(family, lb, pair[1], pair[2], { source_url: family.sources[0], file: src.evidence.file,
      sha256: src.evidence.sha256, method: 'Exact manufacturer regional SKU table' });
    result.push(packageRow(lb, firstNumber(cells[3]), 'yd', { published_length: cells[3], color: cells[4], sku: cells[0],
      source_url: family.sources[0], evidence_file: src.evidence.file, evidence_sha256: src.evidence.sha256,
      evidence_kind: 'manufacturer-exact-sku-table' }));
  }
  assert.equal(result.length, allowed.size);
  return result;
}

function torayPackages(family) {
  const src = source(family.sources[0]), table = tableRows(src.doc)[0];
  const lbRow = table[0], mmRow = table[1], janRow = table[4];
  assert.match(table[3][1], /100m/);
  const result = [];
  for (let column = 1; column < lbRow.length; column++) {
    const lb = Number(lbRow[column]);
    assertDiameter(family, lb, null, mmRow[column], { source_url: family.sources[0], file: src.evidence.file,
      sha256: src.evidence.sha256, method: 'Manufacturer transposed lb/physical-mm/JAN chart' });
    result.push(packageRow(lb, 100, 'm', { published_length: '100m', color: 'Natural', sku: null,
      jan: '4996478' + janRow[column], source_url: family.sources[0], evidence_file: src.evidence.file,
      evidence_sha256: src.evidence.sha256, evidence_kind: 'manufacturer-jan-length-chart',
      package_note: 'JAN identifies the exact package; no separate manufacturer SKU was asserted.' }));
  }
  return result;
}

function additionalDiameterProof(family) {
  const url = family.sources[0], src = source(url);
  const chartIds = ['fins-icetamer', 'sunline-fc-ice-premium', 'sunline-model-fc', 'varivas-super-trout-advance-twitch-master-marking'];
  if (chartIds.includes(family.plan_family_id)) {
    const chartUrl = family.sources.find(value => /\.(png|jpe?g)(\?|$)/.test(value));
    const linkedChart = chartUrl && (src.body.includes(chartUrl.replace(/&/g, '&amp;').split('?')[0]) ||
      (family.plan_family_id === 'fins-icetamer' && JSON.parse(source(url + '.js').body).images.some(image => new URL(image, url).href === chartUrl)));
    assert(linkedChart, 'Chart not connected to the exact product source: ' + family.plan_family_id);
    const screenshot = `${directory}/sources/lines-catalog-visual-${family.plan_family_id}.png`;
    assert(fs.existsSync(path.join(root, screenshot)), 'Visual source review is required');
    for (const row of family.rows) {
      const [, inch, mm] = row.published_raw.split('/');
      const originalInch = inch === '-' ? null : (family.plan_family_id === 'fins-icetamer' ? inch : '0' + inch);
      const originalMm = mm === '-' ? null : mm.startsWith('.') ? '0' + mm : mm;
      assertDiameter(family, row.lb, originalInch, originalMm,
        { source_url: chartUrl, file: screenshot, sha256: hash(fs.readFileSync(path.join(root, screenshot))),
          method: 'Visually checked manufacturer chart against the approved row, not its PE or mono-equivalent column' });
    }
  } else if (family.plan_family_id === 'sunline-big-bait-fc') {
    for (const cells of tableRows(src.doc)[0].slice(1)) assertDiameter(family, firstNumber(cells[0]), cells[2], cells[1],
      {source_url: url, file: src.evidence.file, sha256: src.evidence.sha256, method: 'Manufacturer lb/mm/inches table'});
  } else if (family.plan_family_id === 'varivas-super-trout-advance') {
    const table = tableRows(src.doc).find(table => table[0].includes('DIA.(mm)'));
    for (const cells of table.slice(1)) assertDiameter(family, firstNumber(cells[1]), null, numericString(cells[2]),
      {source_url: url, file: src.evidence.file, sha256: src.evidence.sha256, method: 'Explicit manufacturer DIA.(mm) column; no gauge conversion'});
  } else if (family.plan_family_id === 'jerry-brown-standard-braid') {
    const renderedFile = `${directory}/lines-catalog-jerry-brown-rendered.json`, rendered = json(renderedFile);
    const values = rendered.text.split('Standard Braid\n')[1].split('\n').slice(4);
    assert.equal(values.length, family.rows.length * 4);
    for (let index = 0; index < values.length; index += 4) assertDiameter(family, Number(values[index]), values[index + 2], values[index + 3],
      {source_url: url, file: renderedFile, sha256: hash(read(renderedFile)), method: 'Rendered manufacturer Line Class/diameter cells; average break strength ignored'});
  }
}

function roundOverlap(inches, millimeters) {
  const half = value => 10 ** (-(String(value).split('.')[1] || '').length) / 2;
  return Math.max((Number(inches) - half(inches)) * 25.4, Number(millimeters) - half(millimeters)) <=
    Math.min((Number(inches) + half(inches)) * 25.4, Number(millimeters) + half(millimeters)) + 1e-12;
}

function sourceConflicts(family, row, proof) {
  if (family.plan_family_id !== 'sunline-model-fc' || row.lb !== 10) return [];
  const imageManifest = json(`${directory}/line-pages-sources/manifest.json`).families[family.plan_family_id].image;
  assert.equal(hash(fs.readFileSync(path.join(root, imageManifest.file))), imageManifest.sha256);
  assert.deepEqual(proof.published_diameter, {inches: '0.0102', millimeters: '0.260'});
  return [{
    topic: '10 lb package image and current diameter chart print different inch values',
    status: 'resolved-source-precedence',
    selected: {source_kind: 'manufacturer-current-diameter-chart', source_url: proof.source_url,
      published_diameter: {...proof.published_diameter}, evidence_file: proof.file, evidence_sha256: proof.sha256},
    conflicting: {source_kind: 'manufacturer-product-package-image', source_url: imageManifest.url,
      published_diameter: {inches: '0.0104', millimeters: '0.260'},
      evidence_file: imageManifest.file, evidence_sha256: imageManifest.sha256},
    resolution: 'Parent-approved source precedence on 2026-12-10: retain the current manufacturer chart pair, 0.0102 in / 0.260 mm. Both sources print the same 0.260 mm diameter; the image inch value is not corroborating evidence for the selected inch value. Preserve both original pairs without silently correcting either source.',
    numerical_change: false
  }];
}

for (const family of manifest.families) {
  if (family.group === 2) {
    const rows = family.line_ids.map(id => baseline.find(row => row.id === id));
    assert(rows.every(Boolean) && rows.length === family.rows.length, 'Existing hollow-core rows missing');
    family.package_evidence_status = 'Original catalog objects retained without alteration';
    family.catalog_rows = rows;
    evidence.families.push({ plan_family_id: family.plan_family_id, action: 'unchanged', ids: family.line_ids,
      original_evidence: rows.map(row => ({id: row.id, evidence_review: row.evidence_review})) });
    continue;
  }
  additionalDiameterProof(family);
  let packages;
  if (family.brand === 'Sufix') packages = rapalaPackages(family);
  else if (family.brand === 'VARIVAS') packages = wooPackages(family);
  else if (family.brand === 'Momoi') packages = momoiPackages(family);
  else if (family.brand === 'TUF-Line') packages = tufPackages(family);
  else if (family.brand === 'Toray') packages = torayPackages(family);
  else packages = shopifyPackages(family);
  family.catalog_rows = [];
  for (const [index, row] of family.rows.entries()) {
    const proof = diameterProof.get(`${family.plan_family_id}/${row.lb}`);
    assert(proof, `No physical manufacturer diameter evidence for ${family.plan_family_id}/${row.lb}`);
    const printed = proof.published_diameter;
    const conflicts = sourceConflicts(family, row, proof);
    if (printed.inches && printed.millimeters) assert(roundOverlap(printed.inches, printed.millimeters), 'Printed unit conflict: ' + family.plan_family_id + '/' + row.lb);
    const retail = packages.filter(pkg => pkg.lb === row.lb).map(({lb, ...pkg}) => pkg);
    const seen = new Set();
    for (const pkg of retail) {
      const key = [pkg.sku, pkg.variant_id, pkg.jan, pkg.yards, pkg.color, pkg.package_class].join('|');
      assert(!seen.has(key), 'Duplicate retail variant'); seen.add(key);
    }
    if (!retail.length) packageHolds.push({id: family.line_ids[index], reason: 'No current exact package proof; manufacturer diameter retained, package sizes unknown'});
    const record = {
      id: family.line_ids[index], brand: family.brand, model: family.model, type: family.type, role: 'mainline', lb: row.lb,
      dia_in: printed.inches ? Number(printed.inches) : Number(printed.millimeters) / 25.4,
      dia_mm: printed.millimeters ? Number(printed.millimeters) : Number(printed.inches) * 25.4,
      published_diameter: printed, diameter_basis: printed.inches && printed.millimeters ? 'published-pair' : printed.inches ? 'published-inches' : 'published-mm',
      diameter_source: 'manufacturer', market: family.market,
      ...(!printed.inches || !printed.millimeters ? {diameter_unit_conversion: {source_unit: printed.inches ? 'in' : 'mm', derived_unit: printed.inches ? 'mm' : 'in',
        factor: printed.inches ? 25.4 : 1 / 25.4, note: 'Exact unit conversion for runtime; not an additional manufacturer-published specification.'}} : {}),
      ...(family.construction ? {construction: family.construction} : {}),
      ...(family.plan_family_id === 'berkley-fireline-current' ? {product_generation: 'Current eight-strand fused formulation; not FireLine Original'} : {}),
      source_note: ['Verified 2026-12-10 from exact manufacturer physical diameter evidence. Not independently measured; no PE or mono-equivalent diameter inferred.',
        family.admission_notes, 'Listed packages are verified source examples, not stock or retailer-match claims. Automatic recommendations and generic calibration are excluded.',
        conflicts.length ? 'Source discrepancy: the 10 lb manufacturer package image prints 0.0104 in / 0.260 mm, while the current chart prints 0.0102 in / 0.260 mm. The current chart pair is used by documented source precedence; the image inch label is retained as conflicting evidence, not corroboration.' : null].filter(Boolean).join(' '),
      ...(conflicts.length ? {source_conflicts: conflicts} : {}),
      source_scope_label: family.market + '; verified mainline product',
      search_text: [family.brand, family.model, family.type, row.lb + ' lb', family.construction || ''].join(' ').trim(),
      product_source_url: family.sources.find(url => /\/products?\//.test(url) && !url.endsWith('.js')) || family.sources[0],
      diameter_source_url: proof.source_url,
      ...(assetProof.has(family.plan_family_id) ? {product_image_url: assetProof.get(family.plan_family_id)} : {}),
      evidence_review: {file: `${directory}/lines-catalog-evidence.json`, row_id: family.line_ids[index]},
      recommendation_eligible: false, calibration_eligible: false,
      retail_packages: retail, spool_sizes_yd: [...new Set(retail.map(pkg => pkg.yards))].sort((a, b) => a - b), retail_spools_verified: retail.length > 0
    };
    assert(['Braid', 'Monofilament', 'Fluorocarbon', 'Copolymer'].includes(record.type));
    assert(!baseline.some(old => old.id === record.id || [old.brand, old.model, old.type, old.lb].join('|') === [record.brand, record.model, record.type, record.lb].join('|')), 'Existing catalog duplicate: ' + record.id);
    evidence.rows.push({id: record.id, plan_family_id: family.plan_family_id, lb: row.lb, plan_published_raw: row.published_raw,
      diameter_proof: proof, packages: retail, ...(conflicts.length ? {source_conflicts: conflicts} : {})});
    additions.push(record); family.catalog_rows.push(record);
  }
  family.package_evidence_status = 'Exact manufacturer variants or strength-specific published length matrix refreshed and retained';
  evidence.families.push({plan_family_id: family.plan_family_id, action: 'added', ids: family.line_ids,
    added_strengths: family.rows.map(row => row.lb), package_count: packages.length,
    notes: family.admission_notes,
    ...(family.catalog_rows.some(row => row.source_conflicts) ? {source_conflicts: family.catalog_rows.flatMap(row => row.source_conflicts || [])} : {})});
}
assert.equal(additions.length, 149, 'Do not silently change approved scope');
assert.equal(new Set(additions.map(row => row.id)).size, additions.length);
const identity = row => [row.brand, row.model, row.type, row.lb].join('|').toLowerCase();
assert.equal(new Set(additions.map(identity)).size, additions.length);
const ending = /\r?\n\]\s*$/.exec(baselineText);
assert(ending, 'Unexpected baseline JSON closing format');
const untouchedPrefix = baselineText.slice(0, ending.index);
const newline = baselineText.includes('\r\n') ? '\r\n' : '\n';
const block = additions.map(row => JSON.stringify(row, null, 2).split('\n').map(line => '  ' + line).join(newline)).join(',' + newline);
const candidateText = untouchedPrefix + ',' + newline + block + newline + ']' + newline;
assert.deepEqual(JSON.parse(candidateText).slice(0, baseline.length), baseline);
assert(candidateText.startsWith(untouchedPrefix), 'Existing record bytes were changed');
manifest.status = 'Catalog addition records verified; no deployment or commit performed by catalog task';
manifest.baseline = {...manifest.baseline, original_sha256: hash(baselineText), original_prefix_sha256: hash(untouchedPrefix), candidate_sha256: hash(candidateText)};
manifest.counts = {families: 25, new_families: 22, new_records: additions.length, unchanged_existing_family_records: 17,
  baseline_records: baseline.length, candidate_records: baseline.length + additions.length,
  verified_new_packages: additions.reduce((sum, row) => sum + row.retail_packages.length, 0), package_holds: packageHolds.length};
manifest.package_holds = packageHolds;
manifest.exclusions = {held_strengths: ['Seaguar TactX 10/80 lb', 'Jerry Brown Standard 40/100 lb', 'All other plan holds'],
  packages: ['VARIVAS Super Trout Advance 150/300 m', 'TUF-Line XP packages outside the approved exact-SKU subset'],
  calibration: 'calibration_eligible:false is read by js/calculator-core.js braidCatalogDiameterData',
  recommendations: 'recommendation_eligible:false is read by js/recommendation-engine.js candidate filters and typicalDiameter, and line-page-engine recommendation filters'};
save(`${directory}/lines-catalog-additions.json`, additions);
save(`${directory}/lines-catalog-evidence.json`, evidence);
save(manifestFile, manifest);
if (process.argv.includes('--apply')) {
  const current = read('data/lines.json');
  const metadataOnlyUpdate = hash(current) === previousCandidateHash && (() => {
    const currentRows = JSON.parse(current), nextRows = JSON.parse(candidateText);
    if (currentRows.length !== nextRows.length) return false;
    for (let index = 0; index < nextRows.length; index++) {
      const before = {...currentRows[index]}, after = {...nextRows[index]};
      if (after.id === 'sunline-model-fc-fluorocarbon-10') {
        for (const field of ['source_note', 'source_conflicts']) { delete before[field]; delete after[field]; }
      }
      assert.deepEqual(before, after, 'Metadata update changed an unrelated value: ' + after.id);
    }
    return true;
  })();
  assert(current === baselineText || current === candidateText || metadataOnlyUpdate, 'Catalog changed outside this task; do not overwrite it');
  fs.writeFileSync(path.join(root, 'data/lines.json'), candidateText);
}
console.log(JSON.stringify({...manifest.counts, applied: process.argv.includes('--apply'), candidate_sha256: hash(candidateText)}));
