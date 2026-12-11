import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Workbook } from '@oai/artifact-tool';
import { headers, serializeMatrix, typedRoundTrip, validateGuideRows } from './line-csv-validate.mjs';

const requireHtml = createRequire(new URL('../line-page-publishing/build-import.mjs', import.meta.url));
const html = await import(pathToFileURL(requireHtml.resolve('parse5')));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = path.join(root, 'outputs/next-batch-2026-12-10');
const input = path.join(root, 'generated/line-pages/UPLOAD-THIS-23-new-line-guides.csv');
const csvOutput = path.join(output, 'RECOVERY-ONLY-2-JERRY-BROWN-GUIDES-HIDDEN.csv');
const limit = 102400;
const target = 90000;
const selectedSkus = new Set(['RCLB8E863062529FCBE2', 'RCL465A3B0C397B15EAF']);
const hash = value => createHash('sha256').update(value).digest('hex');
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const walk = node => [node, ...(node.childNodes || []).flatMap(walk)];
const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('');
const byId = (doc, id) => walk(doc).find(node => attr(node, 'id') === id);
const hasClass = (node, name) => (attr(node, 'class') || '').split(/\s+/).includes(name);
const escapeText = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const format = value => value.toLocaleString('en-US');
const readJson = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const protectedFiles = new Map();
function protect(relative) {
  const filename = path.join(root, relative);
  assert(fs.existsSync(filename), `Missing protected source: ${relative}`);
  if (!protectedFiles.has(relative)) protectedFiles.set(relative, { sha256: hash(fs.readFileSync(filename)), mtimeMs: fs.statSync(filename).mtimeMs });
}

function signature(node, omitPackageContents = false) {
  if (node.nodeName === '#comment') return null;
  if (node.nodeName === '#text') return { text: node.value };
  return { tag: node.tagName || node.nodeName,
    attributes: [...(node.attrs || [])].map(item => [item.name, item.value]).sort((a, b) => a[0].localeCompare(b[0])),
    children: omitPackageContents && attr(node, 'id') === 'verified-packages' ? [] :
      (node.childNodes || []).map(child => signature(child, omitPackageContents)).filter(Boolean) };
}

function packageCombinations(records) {
  const combinations = new Map();
  for (const record of records) {
    assert(Number.isFinite(record.lb) && record.lb > 0);
    assert(record.retail_packages.length && record.retail_spools_verified, `${record.id}: packages not verified`);
    for (const pack of record.retail_packages) {
      assert(Number.isFinite(pack.yards) && pack.yards > 0);
      assert(typeof pack.color === 'string' && pack.color.trim(), `${record.id}: missing verified color`);
      const key = JSON.stringify([record.lb, pack.yards]);
      if (!combinations.has(key)) combinations.set(key, { lb: record.lb, yards: pack.yards, colors: new Set() });
      combinations.get(key).colors.add(pack.color);
      if (pack.evidence_file) protect(pack.evidence_file);
    }
  }
  return [...combinations.values()].map(entry => ({ ...entry, colors: [...entry.colors].sort((a, b) => a.localeCompare(b, 'en-US')) }))
    .sort((a, b) => a.lb - b.lb || a.yards - b.yards);
}

function packageSummary(combinations, fullGuideUrl) {
  return '<div class="rc-table-wrap rc-package-summary"><table class="rc-table">' +
    '<caption>Verified strength, spool length and color combinations</caption><thead><tr>' +
    '<th scope="col">Strength</th><th scope="col">Spool length</th><th scope="col">Verified colors</th>' +
    '</tr></thead><tbody>' + combinations.map(entry => '<tr><th scope="row">' + entry.lb + ' lb</th><td>' +
      format(entry.yards) + ' yd</td><td>' + entry.colors.map(color => '<span class="rc-package-color">' + escapeText(color) + '</span>').join(', ') +
      '</td></tr>').join('') + '</tbody></table></div>' +
    '<p class="rc-package-full-options"><a href="' + escapeText(fullGuideUrl) + '" target="_blank" rel="noopener noreferrer">' +
    'View complete package options, source SKUs, and retailer searches in the full guide</a>.</p>';
}

const originalBytes = fs.readFileSync(input);
const originalMtime = fs.statSync(input).mtimeMs;
const imported = await typedRoundTrip(originalBytes, 'Original line CSV');
const sourceRows = imported.matrix.slice(1).filter(row => selectedSkus.has(row[7]));
assert.equal(sourceRows.length, 2);
validateGuideRows([headers, ...sourceRows], 2, 'lines');
for (const file of ['data/lines.json', 'data/line-page-products.json', 'data/line-page-release.json',
  'data/line-page-imports.json', 'data/line-guide-links.json', 'data/reel-affiliates.json',
  'js/squarespace-reel-page-loader.js', 'research/next-batch-2026-12-10/lines-catalog-evidence.json']) protect(file);
const catalog = readJson('data/lines.json');
const products = readJson('data/line-page-products.json').products;
const candidates = [], checks = [];
for (const row of sourceRows) {
  const doc = html.parseFragment(row[6], { sourceCodeLocationInfo: true });
  const nodes = walk(doc);
  assert(!nodes.some(node => ['script', 'style', 'iframe'].includes(node.tagName)), 'Unexpected executable or styling block requires manual review');
  const familyId = attr(nodes.find(node => node.tagName === 'article'), 'data-line-guide-fallback');
  const product = products[familyId];
  assert(product && product.slug === row[4], 'Exact guide configuration mismatch');
  const records = product.verifiedLineIds.map(id => {
    const matches = catalog.filter(record => record.id === id);
    assert.equal(matches.length, 1, `Missing or duplicate exact line: ${id}`);
    return matches[0];
  });
  for (const file of [`components/line-pages/${familyId}.html`, `examples/line-pages/${familyId}.html`,
    `research/line-pages/${familyId}.json`]) protect(file);
  const combinations = packageCombinations(records);
  const packageSection = byId(doc, 'verified-packages');
  assert(packageSection, 'Missing package section');
  const packages = walk(packageSection);
  const groups = packages.filter(node => node.tagName === 'details' && hasClass(node, 'rc-package-group'));
  assert.equal(groups.length, records.length);
  assert.equal(new Set(groups.map(node => node.parentNode)).size, 1);
  const listedSourceUrls = new Set(packages.filter(node => node.tagName === 'a').map(node => attr(node, 'href')));
  const originalVariants = records.flatMap(record => record.retail_packages);
  assert.equal(packages.filter(node => node.tagName === 'li').length, originalVariants.length);
  for (const pack of originalVariants) assert(listedSourceUrls.has(pack.source_url), 'Original import does not include a verified package source');
  const fullGuideUrl = `https://stefanellit.github.io/reelcalc-wizard/examples/line-pages/${familyId}.html#verified-packages`;
  const response = await fetch(fullGuideUrl, { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, 'Full hosted guide must already be available');
  const hostedHtml = await response.text();
  const hostedPackageSection = byId(html.parse(hostedHtml), 'verified-packages');
  assert(hostedPackageSection, 'Full guide package-section target missing');
  assert.equal(walk(hostedPackageSection).filter(node => node.tagName === 'li').length, originalVariants.length, 'Hosted guide does not contain the complete package list');

  // Replace only the repeated package-list span, preserving all surrounding bytes.
  const start = groups[0].sourceCodeLocation.startOffset;
  const end = groups.at(-1).sourceCodeLocation.endOffset;
  const replacement = packageSummary(combinations, fullGuideUrl);
  const candidate = row[6].slice(0, start) + replacement + row[6].slice(end);
  assert.equal(candidate.slice(0, start), row[6].slice(0, start));
  assert.equal(candidate.slice(start + replacement.length), row[6].slice(end));
  const parseErrors = [];
  const restored = html.parseFragment(candidate, { onParseError: error => parseErrors.push(error.code) });
  assert.deepEqual(parseErrors, []);
  assert.deepEqual(signature(restored, true), signature(doc, true), 'Content or attributes outside the package section changed');
  const newPackages = byId(restored, 'verified-packages');
  const summary = walk(newPackages).find(node => hasClass(node, 'rc-package-summary'));
  const restoredCombinations = walk(summary).filter(node => node.tagName === 'tr' && node.childNodes.some(child => child.tagName === 'td')).map(node => {
    const cells = node.childNodes.filter(child => ['th', 'td'].includes(child.tagName));
    assert.equal(cells.length, 3);
    return { lb: Number(text(cells[0]).replace(/ lb$/, '')), yards: Number(text(cells[1]).replace(/ yd$/, '').replaceAll(',', '')),
      colors: walk(cells[2]).filter(child => hasClass(child, 'rc-package-color')).map(text) };
  });
  assert.deepEqual(restoredCombinations, combinations, 'Strength/yard/color coverage changed');
  assert.deepEqual(walk(restored).filter(node => attr(node, 'id')).map(node => attr(node, 'id')),
    nodes.filter(node => attr(node, 'id')).map(node => attr(node, 'id')), 'Original guide IDs changed');
  assert.deepEqual(signature(byId(restored, 'diameter-chart')), signature(byId(doc, 'diameter-chart')), 'Diameter chart changed');
  assert.deepEqual(signature(byId(restored, 'sources')), signature(byId(doc, 'sources')), 'Sources section changed');
  const recoveredRow = [...row];
  recoveredRow[6] = candidate;
  assert.deepEqual(recoveredRow.filter((_, index) => index !== 6), row.filter((_, index) => index !== 6));
  candidates.push(recoveredRow);
  checks.push({ title: row[5], sku: row[7], slug: row[4], familyId, originalCharacters: row[6].length,
    recoveryCharacters: candidate.length, limit, target, belowTarget: candidate.length < target,
    originalDescriptionSha256: hash(row[6]), compactDescriptionSha256: hash(candidate),
    outsidePackageDomIdentityPassed: true, outsideListingBytesIdentical: true, editorialChartSourcesAndDisclosuresPreserved: true,
    originalIdsAndHydrationAttributesPreserved: true, allNonDescriptionFieldsIdentical: true,
    originalPackageVariants: originalVariants.length, uniqueStrengthYardPairs: combinations.length,
    strengthYardColorCombinations: combinations.reduce((sum, entry) => sum + entry.colors.length, 0),
    completePackageAndColorCoveragePassed: true, combinations,
    fullGuideUrl, fullGuideHttpStatus: response.status, fullHostedPackageVariants: originalVariants.length,
    nativePackageLinksCondensed: true, originalPackageSectionCharacters: html.serializeOuter(packageSection).length,
    recoveryPackageSectionCharacters: html.serializeOuter(newPackages).length,
    image: row[27], hidden: row[26] === 'No', blankIds: row[0] === '' && row[1] === '' });
}

assert(checks.every(check => check.recoveryCharacters < target), 'Recovery still exceeds the approved 90,000-character target');
const matrix = [headers, ...candidates];
const workbook = Workbook.create();
const sheet = workbook.worksheets.add('Recovery import');
sheet.getRangeByIndexes(0, 0, matrix.length, headers.length).values = matrix;
workbook.recalculate();
const values = sheet.getRangeByIndexes(0, 0, matrix.length, headers.length).values.map(row => row.map(value => value ?? ''));
assert.deepEqual(values, matrix);
const bytes = Buffer.from(serializeMatrix(values), 'utf8');
await typedRoundTrip(bytes, 'Recovery line CSV');
validateGuideRows(values, 2, 'lines');
assert(fs.readFileSync(input).equals(originalBytes), 'Original CSV changed during review');
assert.equal(fs.statSync(input).mtimeMs, originalMtime);
for (const [file, snapshot] of protectedFiles) {
  assert.equal(hash(fs.readFileSync(path.join(root, file))), snapshot.sha256, `Protected source changed: ${file}`);
  assert.equal(fs.statSync(path.join(root, file)).mtimeMs, snapshot.mtimeMs, `Protected source was rewritten: ${file}`);
}
if (fs.existsSync(csvOutput)) assert(fs.readFileSync(csvOutput).equals(bytes), 'Refusing to overwrite a different existing recovery CSV');
else fs.writeFileSync(csvOutput, bytes, { flag: 'wx' });
const report = { status: 'prepared-not-imported', authorizedScope: 'Only native fallback package lists condensed to structured strength/yard/color summaries',
  originalCsv: input, originalCsvSha256: hash(originalBytes), originalCsvUnchanged: true,
  csvCreated: true, recoveryCsv: csvOutput, recoveryCsvBytes: bytes.length, recoveryCsvSha256: hash(bytes),
  rows: 2, columns: headers.length, typedRoundTripPassed: true, exactByteRoundTripPassed: true,
  imported: false, productionFilesModified: false, protectedFilesUnchanged: Object.fromEntries(protectedFiles),
  documentedLimit: limit, target, limitSource: 'https://commerce-apis.squarespace.com/commerce-apis/create-product',
  checks };
fs.writeFileSync(path.join(output, 'jerry-brown-recovery-validation.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, protectedFilesUnchanged: protectedFiles.size,
  checks: checks.map(({ combinations, ...check }) => check) }, null, 2));
