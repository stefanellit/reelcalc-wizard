import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Workbook } from '@oai/artifact-tool';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const research = 'research/next-batch-2026-12-10';
const originals = 'outputs/next-batch-2026-12-10/originals';
const base = 'https://stefanellit.github.io/reelcalc-wizard/';
const sha = value => createHash('sha256').update(value).digest('hex');
const readJson = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
export const headers = [
  'Product ID [Non Editable]', 'Variant ID [Non Editable]', 'Product Type [Non Editable]',
  'Product Page', 'Product URL', 'Title', 'Description', 'SKU', 'GTIN', 'MPN',
  'Option Name 1', 'Option Value 1', 'Option Name 2', 'Option Value 2', 'Option Name 3',
  'Option Value 3', 'Price', 'Sale Price', 'On Sale', 'Stock', 'Categories', 'Tags',
  'Weight', 'Length', 'Width', 'Height', 'Visible', 'Hosted Image URLs',
];

export function serializeMatrix(matrix) {
  const cell = value => /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
  return matrix.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export async function typedRoundTrip(bytes, label) {
  const bom = bytes.subarray(0, 3).equals(Buffer.from([239, 187, 191]));
  const body = bom ? bytes.subarray(3) : bytes;
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body);
  assert(Buffer.from(text, 'utf8').equals(body), `${label}: UTF-8 decoding changed bytes`);
  const workbook = await Workbook.fromCSV(text, { sheetName: 'Import audit' });
  const matrix = workbook.worksheets.getItem('Import audit').getUsedRange().values.map(row => row.map(value => {
    assert(value == null || typeof value === 'string', `${label}: CSV text was coerced to another type`);
    return value ?? '';
  }));

  // Only serialize in memory: neither source CSV is ever opened for writing.
  const serialized = serializeMatrix(matrix);
  const restored = await Workbook.fromCSV(serialized, { sheetName: 'Roundtrip audit' });
  const restoredMatrix = restored.worksheets.getItem('Roundtrip audit').getUsedRange().values
    .map(row => row.map(value => value ?? ''));
  assert.deepEqual(restoredMatrix, matrix, `${label}: typed roundtrip changed cell values or order`);
  const restoredBytes = Buffer.concat([bom ? bytes.subarray(0, 3) : Buffer.alloc(0), Buffer.from(serialized, 'utf8')]);
  assert(restoredBytes.equals(bytes), `${label}: in-memory roundtrip changed source bytes, quoting, order or line endings`);
  return { matrix, bom, serializedBytes: restoredBytes.length, typedRoundTripPassed: true, exactByteRoundTripPassed: true };
}

export function validateGuideRows(matrix, count, collection) {
  assert.equal(matrix.length, count + 1, `${collection}: wrong guide count`);
  assert.deepEqual(matrix[0], headers, `${collection}: header text/order changed`);
  for (const [index, row] of matrix.slice(1).entries()) {
    assert.equal(row.length, headers.length, `${collection}: row ${index + 2} has wrong column count`);
    const entry = Object.fromEntries(headers.map((header, column) => [header, row[column]]));
    for (const key of ['Product ID [Non Editable]', 'Variant ID [Non Editable]']) assert.equal(entry[key], '', `${entry.Title}: existing ID`);
    assert.equal(entry['Product Type [Non Editable]'], 'SERVICE');
    assert.equal(entry['Product Page'], collection);
    assert.equal(entry.Visible, 'No', `${entry.Title}: guide is not Hidden`);
    assert.equal(entry.Price, '0');
    assert.equal(entry['On Sale'], 'No');
    assert.equal(entry.Stock, 'Unlimited');
    for (const key of ['SKU', 'Title', 'Description', 'Hosted Image URLs']) assert(entry[key], `${collection}: missing ${key}`);
    assert.match(entry['Product URL'], /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(entry.Tags, collection === 'lines' ? 'reelcalc-line-guide' : 'reelcalc-reel-guide');
  }
  for (const column of [4, 5, 7]) assert.equal(new Set(matrix.slice(1).map(row => row[column])).size, count, `${collection}: duplicate ${headers[column]}`);
  return matrix.slice(1).map(row => Object.fromEntries(headers.map((header, column) => [header, row[column]])));
}

async function validateFile(batch, expected) {
  const filename = path.join(root, batch.file);
  const before = fs.readFileSync(filename);
  const beforeStat = fs.statSync(filename);
  const roundtrip = await typedRoundTrip(before, batch.collection);
  const entries = validateGuideRows(roundtrip.matrix, batch.count, batch.collection);
  assert.deepEqual(entries.map(row => row['Product URL']), expected.map(row => row.slug), `${batch.collection}: wrong approved guide selection/order`);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i], match = expected[i];
    assert.equal(entry.Title, match.title);
    assert.equal(entry.SKU, match.sku);
    assert.equal(entry['Hosted Image URLs'], match.image);
    if (batch.collection === 'reel-pages') assert.equal(entry.MPN, match.mpn);
  }
  if (batch.collection === 'reel-pages') {
    assert.deepEqual(roundtrip.matrix, readJson('outputs/next-batch-2026-12-10/reels-csv-matrix.json'), 'Reel CSV differs from the generated original matrix');
    const old = readJson(`${originals}/data/reel-pages.json`).pages;
    const oldPaths = new Set(old.map(entry => entry.path));
    for (const entry of entries) assert(!oldPaths.has('/reel-pages/p/' + entry['Product URL']), 'Existing reel page reimport');
  } else {
    const old = readJson(`${originals}/data/line-page-imports.json`).pages;
    for (const entry of entries) assert(!Object.hasOwn(old, entry['Product URL']), 'Existing line page reimport');
  }
  const after = fs.readFileSync(filename);
  assert(after.equals(before), `${batch.collection}: source changed during validation; rerun against the completed file`);
  assert.equal(fs.statSync(filename).mtimeMs, beforeStat.mtimeMs, `${batch.collection}: source was rewritten during validation`);
  return {
    file: batch.file, rows: entries.length, columns: headers.length, utf8: true, bom: roundtrip.bom,
    bytes: before.length, sha256: sha(before), unchangedAfterValidation: true,
    typedRoundTripPassed: true, exactByteRoundTripPassed: true,
    headerAndRowOrderPassed: true, hidden: true, blankProductAndVariantIds: true,
    uniqueUrlsAndSkus: true, noExistingGuidesReimported: true,
    rowsInOrder: entries.map(entry => ({ slug: entry['Product URL'], sku: entry.SKU,
      title: entry.Title, descriptionSha256: sha(entry.Description) })),
  };
}

async function main() {
  const args = process.argv.slice(2);
  assert(args.every(arg => arg === '--prepare'), 'Only --prepare is supported; source CSV paths are fixed and read-only');
  const batches = [
    { file: 'outputs/next-batch-2026-12-10/reels-UPLOAD-30-NEW-REEL-GUIDES-HIDDEN.csv', count: 30, collection: 'reel-pages' },
    { file: 'generated/line-pages/UPLOAD-THIS-23-new-line-guides.csv', count: 23, collection: 'lines' },
  ];
  const reelManifest = readJson(`${research}/reels-manifest.json`);
  const reelMatrix = readJson('outputs/next-batch-2026-12-10/reels-csv-matrix.json');
  const reelTitles = new Map(reelMatrix.slice(1).map(row => [row[4], row[5]]));
  const reelExpected = reelManifest.map(entry => ({ slug: entry.slug, title: reelTitles.get(entry.slug),
    sku: entry.importSku, mpn: entry.sku, image: entry.page.imageUrl }));
  const lineManifest = readJson(`${research}/line-pages-manifest.json`);
  const lineIds = new Set(lineManifest.newGuideIds);
  assert.equal(lineIds.size, 23);
  for (const id of lineManifest.existingGuideUpdates) assert(!lineIds.has(id), `Existing update must not be reimported: ${id}`);
  const lineSettings = readJson('generated/line-pages/launch-settings.json').filter(entry => lineIds.has(entry.id));
  const expected = { 'reel-pages': reelExpected, lines: lineSettings.map(entry => ({ slug: entry.slug,
    title: entry.title, sku: 'RCL' + sha(entry.id).slice(0, 17).toUpperCase(), image: new URL(entry.thumbnail, base).href })) };
  const results = [], missing = [];
  for (const batch of batches) {
    if (!fs.existsSync(path.join(root, batch.file))) { missing.push(batch.file); continue; }
    assert.equal(expected[batch.collection].length, batch.count, `${batch.collection}: source manifest not ready`);
    results.push(await validateFile(batch, expected[batch.collection]));
  }
  const actualRows = results.reduce((sum, result) => sum + result.rows, 0);
  if (!missing.length) {
    assert.equal(actualRows, 53);
    const allRows = results.flatMap(result => result.rowsInOrder.map(row => ({ ...row, collection: result.file.includes('line-pages') ? 'lines' : 'reel-pages' })));
    assert.equal(new Set(allRows.map(row => row.sku)).size, 53, 'Cross-file SKU collision');
    assert.equal(new Set(allRows.map(row => row.collection + '/p/' + row.slug)).size, 53, 'Cross-file URL collision');
  }
  const report = { status: missing.length ? 'waiting-for-line-csv' : 'passed', validationOnly: true,
    expectedTotalRows: 53, validatedRows: actualRows, csvFilesModified: false,
    sourceSchema: 'scripts/line-page-publishing/build-import.mjs', reportDate: '2026-12-10',
    excludedExistingLineUpdates: lineManifest.existingGuideUpdates, missing, results };
  fs.writeFileSync(path.join(root, research, 'line-csv-validation.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, results: results.map(({ rowsInOrder, ...result }) => result) }, null, 2));
  if (missing.length && !args.includes('--prepare')) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
