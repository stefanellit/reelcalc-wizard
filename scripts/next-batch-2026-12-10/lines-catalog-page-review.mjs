import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { editorial } from './line-pages-editorial.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const location = 'research/next-batch-2026-12-10';
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
const nodes = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => nodes(child, predicate))];
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const nodeText = node => [node?.value || '', ...(node?.childNodes || []).map(nodeText)].join('');
function diameterCellMatches(displayed, published, value, isConverted, inlineLabel, precision) {
  if (published != null) return displayed === published;
  if (isConverted !== true) return false;
  const expected = inlineLabel
    ? `${value} (converted)`
    : Number(value).toFixed(precision).replace(/0+$/, '').replace(/\.$/, '');
  return displayed === expected;
}
const diameterReviewerCases = [
  ['0.022', '0.022', 0.022, false, true, 6, true],
  ['0.022 (converted)', '0.022', 0.022, false, true, 6, false],
  ['0.420', '0.420', 0.42, false, true, 4, true],
  ['0.42', '0.420', 0.42, false, true, 4, false],
  ['0.5588 (converted)', null, 0.5588, true, true, 4, true],
  ['0.5588', null, 0.5588, true, true, 4, false],
  ['0.5588 (converted) extra', null, 0.5588, true, true, 4, false],
  ['0.5589 (converted)', null, 0.5588, true, true, 4, false],
  ['0.5588 (converted)', null, 0.5588, false, true, 4, false],
  ['0.004094', null, 0.104 / 25.4, true, false, 6, true],
  ['0.004094 extra', null, 0.104 / 25.4, true, false, 6, false]
];
for (const [displayed, published, value, isConverted, inlineLabel, precision, expected] of diameterReviewerCases) {
  assert.equal(diameterCellMatches(displayed, published, value, isConverted, inlineLabel, precision), expected, `Diameter reviewer control: ${displayed}`);
}
const editorialPath = 'scripts/next-batch-2026-12-10/line-pages-editorial.mjs';
const reviewedEditorialSha = 'adc108f045435c4797c0ef52d1e92c31413a68addfb5961050a3ad93d1bfebc8';
const editorialUnchanged = sha(fs.readFileSync(path.join(root, editorialPath))) === reviewedEditorialSha;
const manifest = read(`${location}/lines-catalog-manifest.json`);
const sourceIndex = read(`${location}/lines-catalog-sources.json`);
const catalog = read('data/lines.json');
const configs = read('data/line-page-products.json').products;
const imports = read('data/line-page-imports.json').pages;
const originalPath = 'outputs/next-batch-2026-12-10/originals/data';
const originalConfigs = read(`${originalPath}/line-page-products.json`).products;
const originalImports = read(`${originalPath}/line-page-imports.json`).pages;
const manualNotes = {
  'berkley-fireline-current': 'Current eight-strand fused FireLine, not Original or an assumed Line Laboratory identity. 2/3 lb are 50 yd only; 14+ lb starts at 125 yd.',
  'berkley-fluoroshield': 'Fluorocarbon-infused copolymer, not 100% fluorocarbon. 3000 yd packages only at 4/6/8/10 lb.',
  'berkley-prospec-chrome-braid': 'Solid eight-carrier offshore braid, separate from Premium Hollow. 3500 yd through 65 lb; 3000 yd at 80/100/130 lb.',
  'berkley-prospec-chrome-monofilament': 'Copolymer monofilament mainline/topshot, not leader-only. Bulk lengths and colors are strength-specific, including 4750/3750/2850/2000 yd.',
  'berkley-prospec-chrome-premium-hollow-braid': 'Existing Cabo White hollow records retained. 80/100/130/180/200 lb; 200 lb excludes 3000 yd. No invented exact carrier count.',
  'berkley-trilene-big-game-braid': 'Braid family separate from Big Game mono. All packages 330 yd; 100 lb only Low-Vis Green/Ocean Blue.',
  'berkley-trilene-sensation': 'Multi-polymer nylon mono. 17 lb is 300 yd, not the 330 yd used at lighter strengths.',
  'fins-icetamer': 'Four-strand ice braid. Physical diameter columns, not mono-equivalent column. 2/4/6/8/20/30 lb, all 50/150 yd.',
  'jerry-brown-line-one-hollow': 'Existing hollow records retained, with line class not average break. 800 lb excluded. 300/500 lb only White, 150/300/600/1200 yd.',
  'jerry-brown-standard-braid': 'Solid construction. 40/100 lb held for missing diameter. Package color/length combinations are actual variants, not cartesian menu assumptions.',
  'momoi-hi-catch-diamond-monofilament': 'Offshore nylon mono/topshot. Manufacturer length matrix has no exact SKU per combination; do not imply retailer exact matches. 100 lb has 1000/2750/5610 yd.',
  'sufix-performance-ice-braid': 'Existing imported Sufix identity. Y6 ice braid, not open-water Performance Braid. 75 yd Glacier Blue; millimeters are derived from printed inches.',
  'sufix-revolve': 'Existing imported Sufix identity. 200 yd packages; 100 yd marker does not guarantee two fills. Published inches, derived millimeters.',
  'sunline-big-bait-fc': 'Mainline fluorocarbon for big-bait casting. 18/20/22/25 lb at 165/660 yd; both original printed units retained.',
  'sunline-fc-ice-premium': '1-6 lb ice fluorocarbon, 100 yd. Clear all strengths, Gold only 1/2/3 lb.',
  'sunline-model-fc': 'Separate fluorocarbon mainline family. 10/12/15/20 lb, all 110 yd; not FC Sniper.',
  'tasline-x12-hollow-elite-braid': 'Existing 12-strand hollow records retained. Manufacturer advises against spinning use. Published mm and metric 600/800/1000/2000 m packages, derived inches/yards.',
  'tuf-line-xp': 'Only eight approved exact Green SKUs: 6/15/20/30/40/65 lb at 150 yd, 100 lb at 300/2500 yd. Not full manufacturer range, XP+, Indicator, or Hollow.',
  'varivas-super-trout-advance': 'Nylon mainline, including 2.5 lb. Only 100 m Misty Brown; conflicting 150/300 m options held. Published mm, converted inches.',
  'varivas-super-trout-advance-twitch-master-marking': 'Current 100 m Marking, not older Status Gold. 60 cm clear/40 cm pink marking; own diameter chart, not plain Super Trout Advance.',
  'berkley-trilene-fluorocarbon-ice': 'Ice-specific fluorocarbon mainline, 2/3/4/5/6 lb Clear, 75 yd. Exact 6 lb source SKU 1226838.',
  'berkley-trilene-micro-ice': 'Ice nylon mono, 2/3/4/6/8 lb, 110 yd. Clear Steel all; Solar only 3 lb and above. No 5 lb inferred.',
  'seaguar-tactx': 'Four-strand Camo braid. 15/20/30/40/50/65 lb at 150/300 yd. 10/80 lb unit conflicts held.',
  'sufix-832-advanced-ice-braid': 'Ice-specific 50 yd family, not open-water 832 or Performance Ice. 30 lb is .011 in; Fire Camo has distinct 10/20/30 lb SKUs.',
  'toray-trout-real-fighter-fluoro': 'Japanese trout fluorocarbon mainline, not Nylon Super Hard or ice-specific. 1.25/1.5/2/2.5/3 lb, Natural 100 m, JAN not invented SKU.'
};

const report = {
  schema_version: 1,
  reviewed_at: new Date().toISOString(),
  scope: 'Independent catalog/source and page-configuration review only; no browser or publication signoff.',
  owner: 'line-catalog reviewer',
  recipients: ['parent', 'Hubble'],
  communication: 'Shared review artifact. No direct agent messaging tool is available in this worker session.',
  catalog_completion: read(`${location}/lines-catalog-test-results.json`),
  reviewer_controls: { diameter_format_cases_passed: diameterReviewerCases.length, published_values_require_exact_strings: true, inline_conversion_suffix_only_for_unpublished_unit: true },
  inputs: {
    catalog_sha256: sha(fs.readFileSync(path.join(root, 'data/lines.json'))),
    configs_sha256: sha(fs.readFileSync(path.join(root, 'data/line-page-products.json'))),
    imports_sha256: sha(fs.readFileSync(path.join(root, 'data/line-page-imports.json'))),
    manually_reviewed_editorial_sha256: reviewedEditorialSha,
    source_index: `${location}/lines-catalog-sources.json`,
    catalog_manifest: `${location}/lines-catalog-manifest.json`
  },
  source_discrepancies: [{
    id: 'sunline-model-fc-10lb-package-vs-chart',
    family_id: 'sunline-model-fc',
    line_id: 'sunline-model-fc-fluorocarbon-10',
    severity: 'documented_discrepancy',
    status: 'resolved-source-precedence',
    source_url: 'https://sunlineamerica.com/products/model-fc',
    chart: { lb: 10, inches_printed: '0.0102', millimeters_printed: '0.260', evidence: `${location}/sources/lines-catalog-visual-sunline-model-fc.png` },
    package_image: { lb: 10, inches_printed: '0.0104', millimeters_printed: '0.260', yards: 110, evidence: 'assets/line-products/sunline-model-fc/manufacturer.jpg' },
    finding: 'The manufacturer product photo and current chart agree in millimeters but print different inch values. The image inch/mm pair does not overlap within printed rounding precision. The current catalog uses the chart pair, not the image inch value.',
    parent_decision: '2026-12-10: retain the current manufacturer chart pair 0.0102 in / 0.260 mm because the authoritative mm value is unchanged. Preserve both source pairs and explicitly explain precedence without claiming image corroboration.',
    action_for_parent: 'Numerical values remain unchanged; metadata and page disclosure are independently checked below. Parent retains runtime/browser/publication responsibility.',
    action_for_Hubble: 'Retain the explicit sourceCaution in chart and source copy; the product photograph is not corroborating evidence for the .0102 inch value.'
  }],
  pages: []
};

for (const family of manifest.families) {
  const id = family.page_id;
  const config = configs[id];
  const original = originalConfigs[id];
  const candidatePresent = !!config && (!original || JSON.stringify(config) !== JSON.stringify(original));
  const issues = [];
  const checks = [];
  const check = (field, pass, detail, severity = 'error') => {
    checks.push({ field, status: pass ? 'pass' : 'fail', detail });
    if (!pass) issues.push({ severity, field, detail });
  };
  const sources = sourceIndex.sources.filter(source => source.family_ids.includes(id)).map(source => ({
    url: source.requested_url, status: source.status, file: source.file,
    sha256: source.sha256,
    snapshot_hash_matches: fs.existsSync(path.join(root, source.file)) && sha(fs.readFileSync(path.join(root, source.file))) === source.sha256
  }));
  const entry = {
    id, group: family.group, config_exists: !!config, candidate_config_present: candidatePresent,
    config_sha256: config ? sha(JSON.stringify(config)) : null,
    status: candidatePresent ? 'checks_running' : 'pending_page_worker',
    reviewed_fields: checks, source_checks: sources,
    context_review: manualNotes[id],
    expected_line_ids: family.line_ids,
    expected_strengths: family.catalog_rows.map(row => row.lb),
    remaining_issues: issues,
    browser_review: 'Parent-owned; not performed by this reviewer'
  };
  report.pages.push(entry);
  for (const discrepancy of report.source_discrepancies.filter(item => item.family_id === id && item.status === 'unresolved')) {
    issues.push({ severity: 'error', field: 'source_conflict', detail: discrepancy.finding, action: discrepancy.action_for_Hubble, parent_action: discrepancy.action_for_parent });
  }
  check('source_snapshots', sources.length > 0 && sources.every(source => source.status === 200 && source.snapshot_hash_matches), 'Manufacturer source captures exist, returned HTTP 200, and match saved SHA-256 values.');
  if (!candidatePresent) {
    issues.push({ severity: 'pending', field: 'config', detail: config ? 'Only the original imported config is present; Hubble update not reviewed yet.' : 'The final product config is not present yet.' });
    continue;
  }
  check('brand', config.brand === family.brand, `Expected ${family.brand}; found ${config.brand}.`);
  check('model', config.model === family.model, `Expected exact runtime family ${family.model}; found ${config.model}.`);
  check('material', config.lineType === family.type, `Expected ${family.type}; found ${config.lineType}.`);
  check('role', config.role !== 'leader' && config.role !== 'diameter-reference', `Mainline calculator integration required; found role ${config.role || '(default)'}.`);
  check('presentation', config.presentation !== 'diameter-reference', 'Mainline catalog-backed page must not remain reference-only.');
  const resolved = catalog.filter(row => row.brand === config.brand && row.model === config.model && row.type === config.lineType && !(config.excludedLineIds || []).includes(row.id));
  check('catalog_identity', JSON.stringify(resolved.map(row => row.id).sort()) === JSON.stringify([...family.line_ids].sort()), `Exact family resolves ${resolved.length} rows; expected ${family.line_ids.length}.`);
  check('defaultLineId', !config.defaultLineId || family.line_ids.includes(config.defaultLineId), `Default ${config.defaultLineId || '(first row)'} must be an admitted exact strength.`);
  check('catalog_physical_rows', resolved.every(row => JSON.stringify(row) === JSON.stringify(family.catalog_rows.find(expected => expected.id === row.id))), 'Resolved diameter/package records match independently checked catalog evidence exactly.');
  check('verifiedLineIds', JSON.stringify([...(config.verifiedLineIds || [])].sort()) === JSON.stringify([...family.line_ids].sort()), 'Config verifiedLineIds names exactly the admitted strength records.');
  check('source_links', Array.isArray(config.sources) && config.sources.length > 0 && config.sources.every(source => typeof source.url === 'string' && source.url.startsWith('https://')), 'At least one explicit HTTPS source link is present.');
  check('scope_copy', Boolean(config.quickSummary && config.construction), 'Family-specific summary and construction text are present.');
  if (id === 'sunline-model-fc') {
    const line = resolved.find(row => row.lb === 10);
    const conflict = line?.source_conflicts?.[0];
    check('catalog_source_conflict_resolution', conflict?.status === 'resolved-source-precedence' && conflict?.selected?.published_diameter?.inches === '0.0102' && conflict?.selected?.published_diameter?.millimeters === '0.260' && conflict?.conflicting?.published_diameter?.inches === '0.0104' && conflict?.conflicting?.published_diameter?.millimeters === '0.260' && conflict?.numerical_change === false && line.dia_in === 0.0102 && line.dia_mm === 0.260, 'Both original printed pairs are preserved; parent-approved current-chart precedence is explicit and numerical inputs are unchanged.');
    check('page_source_conflict_disclosure', ['chartNote', 'sourceNote'].every(field => ['.0104', '.0102', '.260', 'does not independently confirm'].every(text => config[field]?.includes(text))), 'Chart and source notes explain the package-image discrepancy and do not use it as false corroboration.');
  }
  const copy = editorial[id];
  const originalCopyMatches = editorialUnchanged && copy && ['quickSummary', 'construction', 'suitabilityTitle', 'suitabilitySummary', 'strengthGuide'].every(field => JSON.stringify(config[field]) === JSON.stringify(copy[field])) && JSON.stringify(config.faqs) === JSON.stringify(copy.faqs.map(([question, answer]) => ({ question, answer })));
  check('independent_context_review', originalCopyMatches, 'Reviewed family-specific source context, construction, numerical prose, package scope, intended fishing use and FAQs; hash binds this review to the inspected editorial version.');
  if (config.localImagePath) check('image_asset', fs.existsSync(path.join(root, config.localImagePath)), config.localImagePath);
  const pagePath = `examples/line-pages/${id}.html`;
  const sourcePackPath = `research/line-pages/${id}.json`;
  const generatedPresent = fs.existsSync(path.join(root, pagePath)) && fs.existsSync(path.join(root, sourcePackPath));
  check('generated_page_and_source_pack', generatedPresent, 'Generated HTML and independent-source packet exist before review signoff.');
  if (generatedPresent) {
    const pageBuffer = fs.readFileSync(path.join(root, pagePath));
    const doc = html.parse(pageBuffer.toString('utf8'));
    const pack = read(sourcePackPath);
    const chartRows = nodes(doc, node => attr(node, 'data-chart-line') !== undefined);
    const printedRows = chartRows.map(tr => {
      const row = resolved.find(item => item.id === attr(tr, 'data-chart-line'));
      const cells = tr.childNodes.filter(node => node.tagName === 'td');
      const strength = tr.childNodes.find(node => node.tagName === 'th');
      const inch = nodeText(cells[0]).trim();
      const mm = nodeText(cells[1]).trim();
      return {
        line_id: attr(tr, 'data-chart-line'), strength: nodeText(strength).trim(), inches: inch, millimeters: mm, packages: nodeText(cells[2]).trim(),
        matches: !!row && parseFloat(nodeText(strength)) === row.lb &&
          diameterCellMatches(inch, row.published_diameter.inches, row.dia_in, config.convertedInches, Boolean(config.offshore), 6) &&
          diameterCellMatches(mm, row.published_diameter.millimeters, row.dia_mm, config.convertedMm, Boolean(config.offshore), 4) &&
          row.retail_packages.every(item => item.meters ? nodeText(cells[2]).includes(`${item.meters} m (about `) : nodeText(cells[2]).includes(`${Number(item.yards).toLocaleString('en-US')} yd`))
      };
    });
    entry.rendered_chart = printedRows;
    entry.generated_page_sha256 = sha(pageBuffer);
    entry.generated_source_pack_sha256 = sha(fs.readFileSync(path.join(root, sourcePackPath)));
    check('printed_chart', printedRows.length === resolved.length && printedRows.every(row => row.matches), 'Every exact strength, original printed diameter and unit-specific package length agrees with the independent catalog evidence.');
    const chart = nodes(doc, node => attr(node, 'id') === 'diameter-chart')[0];
    const header = chart && nodes(chart, node => node.tagName === 'thead')[0];
    const headings = header ? nodes(header, node => node.tagName === 'th').map(nodeText) : [];
    check('converted_column_labels', headings[1] === (config.convertedInches ? 'Inches (converted)' : 'Inches') && headings[2] === (config.convertedMm ? 'mm (converted)' : 'mm'), 'Derived units remain explicitly labeled in the column heading; hollow-core cells also retain their exact conversion suffix.');
    check('source_pack_rows', JSON.stringify(pack.verifiedRows) === JSON.stringify(resolved), 'Page source packet retains exact verified numerical and package rows, not inferred family-wide variants.');
    check('source_pack_evidence_hashes', [...(pack.sourceEvidence || []), ...(pack.capturedSourceFiles || []), ...(pack.independentResearch ? [pack.independentResearch] : [])].every(item => fs.existsSync(path.join(root, item.file)) && sha(fs.readFileSync(path.join(root, item.file))) === item.sha256), 'Generated source packet hashes reflect current evidence, including the metadata-only conflict clarification. Rebuild stale source packets after an evidence update.');
    const offers = pack.affiliateSearches || [];
    check('package_offers', offers.length === resolved.reduce((sum, row) => sum + row.retail_packages.length, 0) && offers.every(offer => {
      const row = resolved.find(item => item.id === offer.lineId);
      return row && row.retail_packages.some(item => JSON.stringify(item) === JSON.stringify(offer.package)) && offer.matchType === 'generic_search' && offer.automaticQuantityRecommendation === false;
    }), 'Every displayed search package maps to an exact verified package, is honestly labeled as a search, and is not an automatic quantity recommendation.');
    const pageText = nodeText(doc);
    if (id === 'sunline-model-fc') check('rendered_source_conflict_disclosure', ['.0104', '.0102', '.260', 'does not independently confirm'].every(value => pageText.includes(value)), 'The source discrepancy is visible in generated page copy, not only metadata.');
    check('estimate_wording', pageText.includes('Calculated estimates, not measured fills.') || pageText.includes('Actual capacity may vary with braid construction'), 'Page distinguishes estimated capacity from physical spooling evidence.');
    if (resolved.every(row => row.construction === 'hollow-core')) {
      const warning = "Hollow-core braid capacity is estimated using the manufacturer's published diameter. Actual capacity may vary with braid construction, spooling tension and compression. Confirm final spool fill before cutting line or purchasing bulk quantities.";
      check('hollow_core_context', pageText.includes(warning) && config.defaultReelType === 'conventional' && config.defaultSpoolYards === null && config.offshore?.automaticBulkQuantity === false, 'Required warning, conventional default, and no preselected bulk quantity are retained.');
    }
  }
  if (family.group === 3) {
    const fields = ['slug', 'h1', 'seoTitle', 'metaDescription', 'localImagePath', 'imageUrl', 'imageAlt'];
    for (const field of fields) check(`import_identity.${field}`, JSON.stringify(config[field]) === JSON.stringify(original[field]), 'Keep the existing imported identity compatible unless native edits are explicitly scheduled.');
    check('import_registry', JSON.stringify(imports[original.slug]) === JSON.stringify(originalImports[original.slug]), 'Existing native title, SEO, image, SKU, URL and product ID record must be unchanged.');
  }
  entry.status = issues.length ? 'issues_found' : 'configuration_and_source_review_pass';
}

report.counts = {
  expected: manifest.families.length,
  candidate_configs_present: report.pages.filter(page => page.candidate_config_present).length,
  pending: report.pages.filter(page => page.status === 'pending_page_worker').length,
  with_issues: report.pages.filter(page => page.remaining_issues.some(issue => issue.severity === 'error')).length,
  context_reviews_passed: report.pages.filter(page => page.reviewed_fields.some(item => item.field === 'independent_context_review' && item.status === 'pass')).length,
  exact_chart_reviews_passed: report.pages.filter(page => page.reviewed_fields.some(item => item.field === 'printed_chart' && item.status === 'pass')).length,
  stale_source_packets: report.pages.filter(page => page.reviewed_fields.some(item => item.field === 'source_pack_evidence_hashes' && item.status === 'fail')).length
};
report.status = report.counts.pending ? 'pending_config_completion' : report.counts.with_issues ? 'changes_needed' : 'configuration_and_source_review_pass';
report.publication_approved = false;
fs.writeFileSync(path.join(root, `${location}/lines-catalog-page-review.json`), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ status: report.status, counts: report.counts, issues: report.pages.flatMap(page => page.remaining_issues.filter(issue => issue.severity === 'error').map(issue => ({ id: page.id, ...issue }))) }, null, 2));
