import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { headers, typedRoundTrip, validateGuideRows } from './line-csv-validate.mjs';
import { Workbook } from '@oai/artifact-tool';
import { buildLineGuideLinks } from '../build-line-guide-links.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const batchId = 'next-batch-2026-12-10';
const research = `research/${batchId}`;
const output = `outputs/${batchId}/post-import`;
const previouslyPublicProducts = 2085;
const recoveryIds = ['jerry-brown-line-one-hollow', 'jerry-brown-standard-braid'];
const evidenceFile = `${research}/publication-evidence.json`;
const snapshotFile = `${output}/originals/manifest.json`;
const receiptFile = `${output}/registration.json`;
const targets = ['data/reel-pages.json', 'data/line-page-release.json',
  'generated/line-pages/imported-products.json', 'data/line-guide-links.json'];
const csvFiles = [
  { file: `outputs/${batchId}/reels-UPLOAD-30-NEW-REEL-GUIDES-HIDDEN.csv`, count: 30, collection: 'reel-pages' },
  { file: 'generated/line-pages/UPLOAD-THIS-23-new-line-guides.csv', count: 23, collection: 'lines' },
];
const absolute = file => path.resolve(root, file);
const bytes = file => fs.readFileSync(absolute(file));
const json = file => JSON.parse(bytes(file).toString('utf8'));
const sha = value => createHash('sha256').update(value).digest('hex');
const fingerprint = file => ({ file, sha256: sha(bytes(file)) });
const write = (file, value) => {
  fs.mkdirSync(path.dirname(absolute(file)), { recursive: true });
  fs.writeFileSync(absolute(file), JSON.stringify(value, null, 2) + '\n');
};
const unique = (values, label) => assert.equal(new Set(values).size, values.length, `Duplicate ${label}`);
const sameSet = (a, b, label) => assert.deepEqual([...a].sort(), [...b].sort(), label);
const nativeId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
function fresh(value, label) {
  const age = Date.now() - Date.parse(value);
  assert(Number.isFinite(age) && age >= -300000 && age < 24 * 3600000, `${label}: missing, future, or older than 24 hours`);
}
function matchingFingerprint(entry) {
  assert(entry && typeof entry.file === 'string' && /^[a-f0-9]{64}$/.test(entry.sha256), 'Missing file/hash proof');
  assert.equal(sha(bytes(entry.file)), entry.sha256, `Evidence changed: ${entry.file}`);
}

async function loadBatch() {
  const reels = json(`${research}/reels-manifest.json`);
  const pending = json(`${research}/reels-pending-pages.json`).pages;
  const lineScope = json(`${research}/line-pages-manifest.json`);
  const products = json('data/line-page-products.json').products;
  const imports = json('data/line-page-imports.json').pages;
  const catalog = json('data/lines.json');
  assert.equal(reels.length, 30); assert.equal(pending.length, 30);
  assert.equal(lineScope.newGuideIds.length, 23);
  sameSet(lineScope.existingGuideUpdates, ['sufix-revolve', 'sufix-performance-ice-braid']);
  const expected = [], sources = [];
  for (const csv of csvFiles) {
    const source = bytes(csv.file);
    const { matrix } = await typedRoundTrip(source, csv.file);
    const rows = validateGuideRows(matrix, csv.count, csv.collection);
    for (const row of rows) {
      const pagePath = `/${csv.collection}/p/${row['Product URL']}`;
      let id;
      if (csv.collection === 'reel-pages') {
        const matches = reels.filter(reel => reel.path === pagePath);
        assert.equal(matches.length, 1, `Unapproved reel path: ${pagePath}`);
        const reel = matches[0]; id = reel.reelId;
        assert.equal(row.SKU, reel.importSku); assert.equal(row.MPN, reel.sku);
        const pages = pending.filter(page => page.reelId === id);
        assert.equal(pages.length, 1); assert.equal(pages[0].path, pagePath);
        assert.equal(pages[0].verifiedLive, false, 'Pending manifest must remain unmodified');
      } else {
        const entry = imports[row['Product URL']];
        assert(entry && lineScope.newGuideIds.includes(entry.id), `Unapproved line path: ${pagePath}`);
        id = entry.id;
        assert.equal(row.SKU, entry.sku); assert.equal(row.Title, entry.title);
        assert.equal(entry.url, 'https://www.reelcalc.com' + pagePath);
        assert.equal(products[id].slug, row['Product URL']);
      }
      expected.push({ id, collection: csv.collection, path: pagePath, url: 'https://www.reelcalc.com' + pagePath,
        title: row.Title, sku: row.SKU, importFile: csv.file });
    }
    assert(bytes(csv.file).equals(source), `CSV changed during validation: ${csv.file}`);
    sources.push({ ...fingerprint(csv.file), rows: rows.length });
  }
  assert.equal(expected.length, 53);
  for (const key of ['id', 'path', 'sku']) unique(expected.map(row => row[key]), key);
  sameSet(expected.filter(row => row.collection === 'lines').map(row => row.id), lineScope.newGuideIds);
  sameSet(expected.filter(row => row.collection === 'reel-pages').map(row => row.id), pending.map(row => row.reelId));
  return { expected, sources, pending, lineScope, products, imports, catalog };
}

// Export rows are read as strings; Squarespace's quoting need not match our upload serializer.
async function exportRows(file) {
  const buffer = bytes(file);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  const book = await Workbook.fromCSV(text, { sheetName: 'Native export' });
  const matrix = book.worksheets.getItem('Native export').getUsedRange().values.map(row => row.map(value => {
    assert(value == null || typeof value === 'string', 'Native export coerced an identifier');
    return value ?? '';
  }));
  unique(matrix[0], 'native export headers');
  for (const name of ['Product ID [Non Editable]', 'Variant ID [Non Editable]', 'Product Type [Non Editable]',
    'Product Page', 'Product URL', 'Title', 'SKU', 'Visible', 'Price', 'Stock', 'On Sale']) assert(matrix[0].includes(name), `Missing export column: ${name}`);
  assert(bytes(file).equals(buffer), 'Export changed during validation');
  return matrix.slice(1).filter(row => row.some(Boolean)).map(row => {
    assert.equal(row.length, matrix[0].length, 'Malformed native export row');
    return Object.fromEntries(matrix[0].map((name, index) => [name, row[index]]));
  });
}
function exportPath(row) {
  const value = row['Product URL'];
  if (/^https?:\/\//.test(value)) {
    const url = new URL(value);
    assert.equal(url.origin, 'https://www.reelcalc.com');
    assert(!url.search && !url.hash);
    return url.pathname;
  }
  return value.startsWith('/') ? value : `/${row['Product Page']}/p/${value}`;
}
export function validateUiProof(proof, rows, expected) {
  assert.notEqual(proof.templateOnly, true, 'Replace template placeholders with actual observations');
  assert.equal(proof.schemaVersion, 1); assert.equal(proof.batchId, batchId);
  fresh(proof.observedAt, 'UI/export proof');
  assert.equal(proof.method, 'squarespace-ui-and-export');
  assert.equal(proof.existingProductsReimported, false);
  assert.equal(proof.quantitiesOrPricesChanged, false);
  assert(typeof proof.userConfirmation === 'string' && proof.userConfirmation.trim(), 'Record actual user authorization');
  if (proof.recovery) {
    assert.equal(proof.recovery.performedBy, 'Codex');
    sameSet(proof.recovery.ids, recoveryIds, 'Only the two missing Jerry Brown products may be recovery imports');
    assert.equal(proof.recovery.ids.length, 2);
    assert(typeof proof.recovery.importFile?.file === 'string' && /^[a-f0-9]{64}$/.test(proof.recovery.importFile.sha256), 'Recovery CSV fingerprint missing');
    assert(proof.recovery.importedAt == null || Number.isFinite(Date.parse(proof.recovery.importedAt)), 'Invalid recovery import time');
  }
  for (const [name, count] of Object.entries({ reels: 30, lines: 23, matched: 53, public: 53, missing: 0, duplicates: 0, previouslyPublicProducts })) {
    assert.equal(proof.counts?.[name], count, `UI proof ${name}`);
  }
  const total = new Set(rows.map(row => row['Product ID [Non Editable]']).filter(Boolean)).size;
  assert.equal(total, previouslyPublicProducts + 53, 'Expected 2,138 native products after the two missing guides are recovered');
  assert.equal(proof.counts.totalProductsAfter, total, 'Complete export count does not match UI count');
  assert.equal(proof.counts.totalProductsBefore, total, 'Product count changed during visibility-only publication');
  const found = expected.map(entry => {
    const matches = rows.filter(row => row.SKU === entry.sku || exportPath(row) === entry.path);
    assert.equal(matches.length, 1, `${entry.id}: missing or duplicate exported SKU/path`);
    const row = matches[0];
    assert.equal(row.SKU, entry.sku); assert.equal(exportPath(row), entry.path);
    assert.equal(row.Title, entry.title); assert.equal(row['Product Type [Non Editable]'], 'SERVICE');
    assert.equal(row.Visible, 'Yes', `${entry.id}: not Public`);
    assert(/^(?:0|0\.00)$/.test(row.Price), `${entry.id}: price changed`);
    assert.equal(row.Stock, 'Unlimited'); assert.equal(row['On Sale'], 'No');
    const nativeProductId = row['Product ID [Non Editable]'], nativeVariantId = row['Variant ID [Non Editable]'];
    assert(nativeId(nativeProductId) && nativeId(nativeVariantId), `${entry.id}: native IDs missing`);
    return { ...entry, nativeProductId, nativeVariantId };
  });
  for (const key of ['nativeProductId', 'nativeVariantId']) unique(found.map(row => row[key]), key);
  const newProducts = new Set(found.map(row => row.nativeProductId));
  const existing = rows.filter(row => !newProducts.has(row['Product ID [Non Editable]']));
  assert.equal(new Set(existing.map(row => row['Product ID [Non Editable]'])).size, previouslyPublicProducts);
  assert(existing.every(row => row.Visible === 'Yes'), 'A previously public product is no longer Public');
  return found;
}
async function loadUiProof(file, expected) {
  const proof = json(file); matchingFingerprint(proof.export);
  const found = validateUiProof(proof, await exportRows(proof.export.file), expected);
  if (proof.recovery) {
    matchingFingerprint(proof.recovery.importFile);
    const source = bytes(proof.recovery.importFile.file);
    const { matrix } = await typedRoundTrip(source, 'Recovery CSV');
    const rows = validateGuideRows(matrix, 2, 'lines');
    const required = expected.filter(entry => proof.recovery.ids.includes(entry.id));
    sameSet(rows.map(row => row.SKU), required.map(entry => entry.sku), 'Recovery CSV contains different products');
    for (const row of rows) {
      const entry = required.find(item => item.sku === row.SKU);
      assert.equal('/lines/p/' + row['Product URL'], entry.path); assert.equal(row.Title, entry.title);
      assert(Buffer.byteLength(row.Description, 'utf8') <= 102400, 'Recovery description exceeds the Squarespace limit');
    }
    assert(bytes(proof.recovery.importFile.file).equals(source), 'Recovery CSV changed during validation');
  }
  return { proof, found, signature: fingerprint(file), export: proof.export };
}
export function validatePublicItem(entry, item) {
  assert(item && nativeId(item.id), `${entry.id}: missing public product`);
  const fullUrl = item.fullUrl.startsWith('/') ? 'https://www.reelcalc.com' + item.fullUrl : item.fullUrl;
  assert.equal(fullUrl, entry.url, `${entry.id}: canonical JSON path mismatch`);
  assert.equal(item.title, entry.title); assert.equal(item.id, entry.nativeProductId);
  assert.equal(item.structuredContent?.variants?.length, 1, `${entry.id}: unexpected variants`);
  const variant = item.structuredContent.variants[0];
  assert.equal(variant.sku, entry.sku); assert.equal(variant.id, entry.nativeVariantId);
  return { ...entry, publicHttpStatus: 200, canonical: fullUrl };
}

function inputFingerprints(batch) {
  const files = [`${research}/reels-manifest.json`, `${research}/reels-pending-pages.json`, `${research}/line-pages-manifest.json`,
    ...batch.sources.map(source => source.file)];
  return files.map(fingerprint);
}
function snapshot(batch) {
  const files = execFileSync('git', ['ls-files', '--', 'data', 'js', 'css'], { cwd: root, encoding: 'utf8', maxBuffer: 16e6 })
    .trim().split(/\r?\n/).filter(file => file && !targets.includes(file));
  if (fs.existsSync(absolute(snapshotFile))) {
    const original = json(snapshotFile);
    for (const item of [...original.targets, ...original.protectedFiles, ...original.inputs]) matchingFingerprint(item);
    return original;
  }
  const originals = targets.map(file => {
    const saved = `${output}/originals/${file}`;
    fs.mkdirSync(path.dirname(absolute(saved)), { recursive: true });
    if (!fs.existsSync(absolute(saved))) fs.copyFileSync(absolute(file), absolute(saved), fs.constants.COPYFILE_EXCL);
    assert.equal(sha(bytes(file)), sha(bytes(saved)), `Incomplete backup differs: ${file}`);
    return { ...fingerprint(file), backup: saved };
  });
  const original = { capturedAt: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    targets: originals, protectedFiles: files.map(fingerprint), inputs: inputFingerprints(batch) };
  write(snapshotFile, original);
  return original;
}
function verifySnapshot(original, beforeRegistration) {
  for (const item of [...original.protectedFiles, ...original.inputs]) matchingFingerprint(item);
  for (const item of original.targets) {
    assert.equal(sha(bytes(item.backup)), item.sha256, `Backup changed: ${item.backup}`);
    if (beforeRegistration) matchingFingerprint(item);
  }
}

function lineLinks(release, batch) {
  const guides = {}, lines = {};
  for (const id of release.publishedProducts) {
    const product = batch.products[id], entry = batch.imports[product.slug];
    assert.equal(entry?.id, id); assert.equal(entry.url, `https://www.reelcalc.com/lines/p/${product.slug}`);
    guides[id] = { url: entry.url, title: product.h1 };
    if (product.presentation === 'diameter-reference') continue;
    const excluded = new Set(product.excludedLineIds || []);
    const choices = batch.catalog.filter(line => line.brand === product.brand && line.model === product.model &&
      line.type === product.lineType && !excluded.has(line.id) && line.lb > 0 && line.dia_in > 0 && line.dia_mm > 0 && line.spool_sizes_yd?.length);
    assert(choices.length, `No verified strengths: ${id}`);
    for (const line of choices) {
      assert(!lines[line.id], `Ambiguous line guide: ${line.id}`);
      lines[line.id] = { guide: id, brand: line.brand, model: line.model, type: line.type, lb: line.lb, dia_in: line.dia_in, dia_mm: line.dia_mm };
    }
  }
  return { version: release.version, guides, lines };
}
export function projectRegistration(before, batch, evidence, evidenceSha, registeredAt) {
  const [oldReels, oldRelease, oldLedger, oldLinks] = before;
  const reelIds = new Set(oldReels.pages.map(page => page.reelId)), paths = new Set(oldReels.pages.map(page => page.path));
  const lineIds = batch.lineScope.newGuideIds;
  const recovery = evidence.ui.proof.recovery;
  assert(recovery, 'This batch needs recovery provenance for the two Codex-imported Jerry Brown guides');
  assert.equal(recovery.performedBy, 'Codex'); sameSet(recovery.ids, recoveryIds);
  const originalUserIds = lineIds.filter(id => !recovery.ids.includes(id));
  assert.equal(originalUserIds.length, 21);
  for (const page of batch.pending) assert(!reelIds.has(page.reelId) && !paths.has(page.path), `Reel already registered: ${page.reelId}`);
  assert(Number.isSafeInteger(oldReels.version) && Number.isSafeInteger(oldRelease.version), 'Unexpected registry versions');
  for (const id of lineIds) {
    assert(oldRelease.products.includes(id) && !oldRelease.publishedProducts.includes(id), `Line already published or unsupported: ${id}`);
    assert(!oldLedger.importedProducts.includes(id), `Line already recorded as imported: ${id}`);
  }
  for (const id of batch.lineScope.existingGuideUpdates) assert(oldRelease.publishedProducts.includes(id), `Existing guide lost: ${id}`);
  const nativeProducts = Object.fromEntries(evidence.pages.filter(page => page.collection === 'lines')
    .map(({ id, nativeProductId, nativeVariantId, sku, url }) => [id, { nativeProductId, nativeVariantId, sku, url }]));
  sameSet(Object.keys(nativeProducts), lineIds);
  const reelRegistry = { ...oldReels, version: oldReels.version + 1, generatedAt: registeredAt,
    pages: [...oldReels.pages, ...batch.pending.map(page => ({ ...page, verifiedLive: true }))] };
  const release = { ...oldRelease, version: oldRelease.version + 1, publishedProducts: [...oldRelease.publishedProducts, ...lineIds] };
  const lineCsv = batch.sources.find(source => source.file === csvFiles[1].file);
  const ledger = { ...oldLedger, importedProducts: [...oldLedger.importedProducts, ...lineIds], importBatches: [...oldLedger.importBatches, {
    id: batchId, ids: lineIds, observedAt: evidence.observedAt, performedBy: 'mixed', importedAt: null,
    importFile: lineCsv.file, importFileSha256: lineCsv.sha256, proofFile: evidenceFile, proofSha256: evidenceSha,
    userConfirmation: { statement: evidence.ui.proof.userConfirmation },
    postImportObservation: { counts: evidence.ui.proof.counts, existingProductsReimported: false, quantitiesOrPricesChanged: false }, nativeProducts,
    importProvenance: [
      { performedBy: 'user', ids: originalUserIds, count: 21, importFile: lineCsv.file, importFileSha256: lineCsv.sha256, importedAt: null },
      { performedBy: 'Codex', ids: recovery.ids, count: 2, importFile: recovery.importFile.file,
        importFileSha256: recovery.importFile.sha256, importedAt: recovery.importedAt ?? null },
    ],
  }] };
  const links = lineLinks(release, batch);
  unique(reelRegistry.pages.map(page => page.reelId), 'registered reel IDs'); unique(reelRegistry.pages.map(page => page.path), 'registered reel paths');
  unique(release.publishedProducts, 'published line IDs'); unique(ledger.importedProducts, 'imported line IDs');
  for (const section of ['guides', 'lines']) for (const [key, value] of Object.entries(oldLinks[section])) assert.deepEqual(links[section][key], value, `Existing ${section} changed: ${key}`);
  assert.equal(Object.keys(links.guides).length, Object.keys(oldLinks.guides).length + 23);
  assert.equal(Object.keys(links.lines).length, Object.keys(oldLinks.lines).length + 154);
  assert.deepEqual(reelRegistry.pages.slice(0, oldReels.pages.length), oldReels.pages);
  assert.deepEqual(release.products, oldRelease.products);
  return [reelRegistry, release, ledger, links];
}

export function validateBrowserProof(proof, expected) {
  assert.notEqual(proof.templateOnly, true, 'Browser template is not actual verification');
  assert.equal(proof.schemaVersion, 1); assert.equal(proof.batchId, batchId);
  fresh(proof.checkedAt, 'Browser proof');
  assert.equal(proof.passed, true); assert.equal(proof.productionAssets, true);
  assert.deepEqual(proof.errors, []);
  assert.equal(proof.pages?.length, 106, 'Need desktop and mobile verification of all 53 public guides');
  unique(proof.pages.map(page => `${page.id}:${page.width}`), 'browser cases');
  for (const entry of expected) for (const width of [1440, 390]) {
    const page = proof.pages.find(page => page.id === entry.id && page.width === width);
    assert(page, `${entry.id}: missing ${width}px verification`);
    assert.equal(page.url, entry.url); assert.equal(page.canonical, entry.url); assert.equal(page.status, 200);
    for (const key of ['indexable', 'calculatorReady', 'imageLoaded', 'commerceHidden', 'noProductSchema', 'noOverflow']) assert.equal(page[key], true, `${entry.id}: ${key}`);
  }
}
function validateObservation(evidence, batch) {
  assert.equal(evidence.passed, true); assert.equal(evidence.batchId, batchId); fresh(evidence.observedAt, 'Public JSON observation');
  assert.equal(evidence.pages.length, 53); assert.deepEqual(evidence.sources, batch.sources);
  matchingFingerprint(evidence.ui.signature); matchingFingerprint(evidence.ui.export);
  for (const key of ['id', 'path', 'sku', 'nativeProductId', 'nativeVariantId']) unique(evidence.pages.map(row => row[key]), key);
  for (const entry of batch.expected) {
    const row = evidence.pages.find(page => page.id === entry.id);
    for (const [key, value] of Object.entries(entry)) assert.equal(row?.[key], value, `${entry.id}: observation ${key}`);
    assert.equal(row.publicHttpStatus, 200); assert.equal(row.canonical, entry.url);
    assert(nativeId(row.nativeProductId) && nativeId(row.nativeVariantId));
  }
}

async function observe(batch, uiFile) {
  assert(!fs.existsSync(absolute(receiptFile)), 'Already registered; use check, not observe');
  const ui = await loadUiProof(uiFile, batch.expected);
  snapshot(batch);
  const pages = [], failures = [];
  for (const entry of ui.found) {
    try {
      const response = await fetch(entry.url + '?format=json', { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(30000) });
      assert.equal(response.status, 200, `${entry.id}: public HTTP status`);
      assert(!/noindex/i.test(response.headers.get('x-robots-tag') || ''), `${entry.id}: X-Robots-Tag`);
      const result = await response.json();
      pages.push({ ...validatePublicItem(entry, result.item), responseSha256: sha(JSON.stringify(result)), observedAt: new Date().toISOString() });
    } catch (error) { failures.push({ id: entry.id, url: entry.url, error: error.message }); }
    console.log(`Observed ${pages.length + failures.length}/53; failures ${failures.length}`);
  }
  const evidence = { schemaVersion: 1, batchId, observedAt: new Date().toISOString(), passed: failures.length === 0 && pages.length === 53,
    method: 'Anonymous exact-path public JSON, matched to original upload CSVs and complete Squarespace UI export',
    sources: batch.sources, ui, pages, failures };
  if (!evidence.passed) {
    write(`${output}/observation-failed.json`, evidence);
    throw new Error(`Publication blocked: ${failures.length} public checks failed; see ${output}/observation-failed.json`);
  }
  validateObservation(evidence, batch);
  write(evidenceFile, evidence);
  console.log(JSON.stringify({ passed: true, publicReels: 30, publicLines: 23, evidenceFile, productionFilesChanged: false }));
}

function check(batch) {
  const receipt = json(receiptFile), original = json(snapshotFile), evidence = json(evidenceFile);
  assert.equal(receipt.passed, true); assert.equal(receipt.batchId, batchId);
  matchingFingerprint(receipt.evidence); matchingFingerprint(receipt.browserProof);
  matchingFingerprint(evidence.ui.signature); matchingFingerprint(evidence.ui.export);
  if (evidence.ui.proof.recovery) matchingFingerprint(evidence.ui.proof.recovery.importFile);
  verifySnapshot(original, false);
  const before = original.targets.map(entry => json(entry.backup));
  const expected = projectRegistration(before, batch, evidence, receipt.evidence.sha256, receipt.registeredAt);
  for (let index = 0; index < targets.length; index++) {
    assert.deepEqual(json(targets[index]), expected[index], `Registry differs: ${targets[index]}`);
    matchingFingerprint(receipt.files[index]);
  }
  const native = receipt.nativeProducts;
  sameSet(Object.keys(native), batch.expected.map(entry => entry.id));
  for (const page of evidence.pages) assert.deepEqual(native[page.id], { collection: page.collection, nativeProductId: page.nativeProductId,
    nativeVariantId: page.nativeVariantId, sku: page.sku, url: page.url });
  console.log(JSON.stringify({ passed: true, addedReels: 30, addedLines: 23,
    reelPages: expected[0].pages.length, lineGuides: expected[1].publishedProducts.length,
    strengthLinks: Object.keys(expected[3].lines).length, historicalRecordsAndProtectedFilesPreserved: true, deployed: false }));
}

async function register(batch, options) {
  assert.equal(options['approve-register'], batchId, 'Registration requires explicit parent approval: --approve-register=next-batch-2026-12-10');
  if (fs.existsSync(absolute(receiptFile))) { check(batch); return; }
  const original = json(snapshotFile), evidence = json(evidenceFile);
  verifySnapshot(original, true); validateObservation(evidence, batch);
  const currentUi = await loadUiProof(evidence.ui.signature.file, batch.expected);
  assert.deepEqual(currentUi, evidence.ui, 'UI/export proof changed after observation');
  for (const page of currentUi.found) {
    const observed = evidence.pages.find(row => row.id === page.id);
    assert.equal(observed.nativeProductId, page.nativeProductId); assert.equal(observed.nativeVariantId, page.nativeVariantId);
  }
  assert(options['browser-proof'], 'Provide --browser-proof=<verified actual-site report.json>');
  validateBrowserProof(json(options['browser-proof']), batch.expected);
  const evidenceSignature = fingerprint(evidenceFile), browserProof = fingerprint(options['browser-proof']);
  const registeredAt = new Date().toISOString();
  const before = targets.map(json);
  const proposed = projectRegistration(before, batch, evidence, evidenceSignature.sha256, registeredAt);
  const journal = { batchId, registeredAt, status: 'prepared-not-deployed', evidence: evidenceSignature, browserProof,
    originals: original.targets, plannedValuesSha256: proposed.map(value => sha(JSON.stringify(value))) };
  verifySnapshot(original, true);
  write(`${output}/registration-journal.json`, journal);
  try {
    // Validate all four proposed documents before any write. Backups are never overwritten.
    for (let index = 0; index < 3; index++) {
      matchingFingerprint(original.targets[index]);
      write(targets[index], proposed[index]);
    }
    matchingFingerprint(original.targets[3]);
    const generated = buildLineGuideLinks();
    assert.deepEqual(generated, proposed[3], 'Public link builder disagrees with the preservation preflight');
    verifySnapshot(original, false);
    write(receiptFile, { ...journal, passed: true, status: 'registered-locally-not-deployed', files: targets.map(fingerprint),
      nativeProducts: Object.fromEntries(evidence.pages.map(page => [page.id, { collection: page.collection,
        nativeProductId: page.nativeProductId, nativeVariantId: page.nativeVariantId, sku: page.sku, url: page.url }])),
      hub: 'Existing hub reads reel-pages/imports/publishedProducts automatically; no hub HTML or JavaScript rewrite.',
      committed: false, pushed: false, deployed: false, squarespaceModifiedByScript: false });
  } catch (error) {
    write(`${output}/registration-journal.json`, { ...journal, status: 'failed-do-not-deploy', failure: error.message });
    throw new Error(`Registration stopped; do not deploy. Inspect ${output}/registration-journal.json and immutable originals. ${error.message}`);
  }
  check(batch);
}

async function selfTest(batch, quiet = false) {
  const beforeHashes = targets.map(fingerprint);
  const rows = batch.expected.map((entry, index) => ({ ...Object.fromEntries(headers.map(name => [name, ''])),
    'Product ID [Non Editable]': 'product-' + index, 'Variant ID [Non Editable]': 'variant-' + index,
    'Product Type [Non Editable]': 'SERVICE', 'Product Page': entry.collection, 'Product URL': entry.path,
    Title: entry.title, SKU: entry.sku, Visible: 'Yes', Price: '0', Stock: 'Unlimited', 'On Sale': 'No' }));
  rows.push(...Array.from({ length: previouslyPublicProducts }, (_, index) => ({ ...rows[0],
    'Product ID [Non Editable]': 'existing-product-' + index, 'Variant ID [Non Editable]': 'existing-variant-' + index,
    'Product URL': '/existing-public-' + index, SKU: 'existing-' + index })));
  const proof = { schemaVersion: 1, batchId, observedAt: new Date().toISOString(), method: 'squarespace-ui-and-export',
    existingProductsReimported: false, quantitiesOrPricesChanged: false, userConfirmation: 'Synthetic test fixture only',
    recovery: { performedBy: 'Codex', ids: recoveryIds, importedAt: null,
      importFile: { file: 'synthetic-not-written-recovery.csv', sha256: '0'.repeat(64) } },
    counts: { reels: 30, lines: 23, matched: 53, public: 53, missing: 0, duplicates: 0, previouslyPublicProducts,
      totalProductsBefore: 2138, totalProductsAfter: 2138 } };
  const found = validateUiProof(proof, rows, batch.expected);
  assert.throws(() => validateUiProof(proof, rows.filter((_, index) => index !== 8 && index !== 9), batch.expected));
  assert.throws(() => validateUiProof(proof, [...rows, rows[0]], batch.expected));
  const changed = structuredClone(rows); changed[0].Visible = 'No'; assert.throws(() => validateUiProof(proof, changed, batch.expected));
  changed[0].Visible = 'Yes'; changed[0].SKU = 'wrong'; assert.throws(() => validateUiProof(proof, changed, batch.expected));
  const oldHidden = structuredClone(rows); oldHidden.at(-1).Visible = 'No';
  assert.throws(() => validateUiProof(proof, oldHidden, batch.expected));
  assert.throws(() => validateUiProof({ ...proof, quantitiesOrPricesChanged: true }, rows, batch.expected));
  const item = entry => ({ id: entry.nativeProductId, fullUrl: entry.path, title: entry.title,
    structuredContent: { variants: [{ id: entry.nativeVariantId, sku: entry.sku }] } });
  const pages = found.map(entry => validatePublicItem(entry, item(entry)));
  assert.throws(() => validatePublicItem(found[0], { ...item(found[0]), fullUrl: found[1].path }));
  assert.throws(() => validatePublicItem(found[0], { ...item(found[0]), id: 'other' }));
  const wrongVariant = item(found[0]); wrongVariant.structuredContent.variants[0].sku = 'wrong';
  assert.throws(() => validatePublicItem(found[0], wrongVariant));
  const browser = { schemaVersion: 1, batchId, checkedAt: new Date().toISOString(), passed: true, productionAssets: true, errors: [],
    pages: batch.expected.flatMap(entry => [1440, 390].map(width => ({ id: entry.id, url: entry.url, canonical: entry.url, width,
      status: 200, indexable: true, calculatorReady: true, imageLoaded: true, commerceHidden: true, noProductSchema: true, noOverflow: true }))) };
  validateBrowserProof(browser, batch.expected);
  assert.throws(() => validateBrowserProof({ ...browser, pages: browser.pages.slice(1) }, batch.expected));
  assert.throws(() => validateBrowserProof({ ...browser, checkedAt: '2000-01-01T00:00:00Z' }, batch.expected));
  const before = targets.map(json), evidence = { observedAt: proof.observedAt, ui: { proof }, pages };
  const projected = projectRegistration(before, batch, evidence, '0'.repeat(64), proof.observedAt);
  assert.equal(projected[0].pages.length, before[0].pages.length + 30);
  assert.equal(projected[1].publishedProducts.length, before[1].publishedProducts.length + 23);
  assert.equal(projected[2].importedProducts.length, before[2].importedProducts.length + 23);
  const provenance = projected[2].importBatches.at(-1).importProvenance;
  assert.equal(projected[2].importBatches.at(-1).performedBy, 'mixed');
  assert.equal(provenance[0].performedBy, 'user'); assert.equal(provenance[0].ids.length, 21);
  assert.equal(provenance[1].performedBy, 'Codex'); sameSet(provenance[1].ids, recoveryIds);
  assert.equal(provenance[1].importFileSha256, proof.recovery.importFile.sha256);
  const noRecovery = structuredClone(evidence); delete noRecovery.ui.proof.recovery;
  assert.throws(() => projectRegistration(before, batch, noRecovery, '0'.repeat(64), proof.observedAt));
  assert.throws(() => projectRegistration(projected, batch, evidence, '0'.repeat(64), proof.observedAt));
  for (const entry of beforeHashes) matchingFingerprint(entry);
  const report = { passed: true, syntheticOnly: true, fixturesWritten: false, networkRequests: 0,
    productionFilesChanged: false, checked: ['53 CSV rows', '51 missing blocked', 'duplicates blocked', 'Hidden blocked', 'wrong SKU blocked',
      'wrong canonical/native ID blocked', '2,085 existing Public products retained', 'price/quantity changes blocked',
      '106 browser cases', 'stale/incomplete browser proof blocked', '21 user + 2 Codex recovery provenance',
      'missing recovery provenance blocked', 'preservation projection', 'repeat registration blocked'] };
  if (!quiet) console.log(JSON.stringify(report));
  return { before, projected, report };
}

async function directoryTest(batch) {
  const protectedFiles = [...targets, 'data/reels.json', 'data/lines.json', 'data/conventional-guide-reels.json',
    'data/line-page-products.json', 'data/line-page-imports.json', 'js/calculator-core.js', 'js/recommendation-engine.js',
    'js/analytics.js', 'js/affiliate-links.js', 'js/reel-guide-list.js', 'js/setup-guide-hub.js',
    'js/line-guide-links.js', 'css/setup-guide-hub.css'].map(fingerprint);
  const { before, projected, report: guards } = await selfTest(batch, true);
  assert.equal(before[0].pages.length, 1943); assert.equal(before[1].publishedProducts.length, 142);
  assert.equal(projected[0].pages.length, 1973); assert.equal(projected[1].publishedProducts.length, 165);
  const moduleFile = process.env.PLAYWRIGHT_MODULE || path.join(process.env.USERPROFILE,
    '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
  const { chromium } = await import(pathToFileURL(moduleFile).href);
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  const cases = [], blockedRequests = [];
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        // Fulfil only local image assets; every other request is blocked before any network access.
        await context.route('**/*', async route => {
          const url = new URL(route.request().url());
          const prefix = '/reelcalc-wizard/assets/';
          if (route.request().method() === 'GET' && url.origin === 'https://stefanellit.github.io' && url.pathname.startsWith(prefix)) {
            const file = absolute('assets/' + decodeURIComponent(url.pathname.slice(prefix.length)));
            if (file.startsWith(absolute('assets') + path.sep) && fs.existsSync(file)) {
              await route.fulfill({ status: 200, path: file }); return;
            }
          }
          blockedRequests.push(url.href); await route.abort();
        });
        const page = await context.newPage();
        const errors = []; page.on('pageerror', error => errors.push(error.message));
        await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><base href="https://www.reelcalc.com/"></head><body><main id="fixture"></main></body></html>');
        await page.addStyleTag({ content: 'body{margin:0;padding:16px;font-family:Arial,sans-serif}#fixture{max-width:1200px;margin:auto}' });
        await page.addStyleTag({ content: bytes('css/setup-guide-hub.css').toString('utf8') });
        for (const file of ['js/reel-guide-list.js', 'js/setup-guide-hub.js', 'js/line-guide-links.js']) {
          await page.addScriptTag({ content: bytes(file).toString('utf8') });
        }
        const result = await page.evaluate(({ before, projected, catalogReels, imports, products, legacy, newPages, newLines, lineCatalog, existingUpdates }) => {
          const check = (condition, message) => { if (!condition) throw new Error(message); };
          const same = (a, b, message) => check(JSON.stringify([...a].sort()) === JSON.stringify([...b].sort()), message);
          const paths = entries => entries.map(entry => entry.path);
          const directory = window.ReelCalcGuideList, hub = window.ReelCalcSetupHub;
          const oldReels = directory.mergeEntries(legacy, before[0], catalogReels, new Set(), false);
          const oldLines = hub.buildLineEntries(imports, before[1], products);
          const reels = directory.mergeEntries(legacy, projected[0], catalogReels, new Set(), false);
          const lines = hub.buildLineEntries(imports, projected[1], products);
          check(oldReels.length === 1943 && oldLines.length === 142, 'Existing directory has missing entries');
          check(reels.length === 1973 && lines.length === 165, 'Projected directory count mismatch');
          same(paths(reels), [...paths(oldReels), ...newPages.map(page => page.path)], 'Existing reel destinations were lost or duplicated');
          same(paths(lines), [...paths(oldLines), ...newLines.map(id => Object.values(imports.pages).find(page => page.id === id).url)], 'Existing line destinations were lost or duplicated');
          for (const entry of oldReels) {
            const next = reels.find(row => row.reelId === entry.reelId);
            for (const field of ['path', 'reelId', 'brand', 'model', 'sku', 'category']) check(next[field] === entry[field], `Existing reel ${field} changed: ${entry.reelId}`);
          }
          for (const entry of oldLines) check(JSON.stringify(lines.find(row => row.id === entry.id)) === JSON.stringify(entry), `Existing line entry changed: ${entry.id}`);
          for (const id of existingUpdates) check(lines.filter(row => row.id === id).length === 1, 'Sufix duplicate: ' + id);
          const section = hub.buildHub(reels, lines, 'https://stefanellit.github.io/reelcalc-wizard');
          document.querySelector('#fixture').appendChild(section);
          const all = selector => [...section.querySelectorAll(selector)];
          const reelLinks = all('#reelcalc-reel-guide-directory a[data-reel-id]');
          const lineLinks = all('#reelcalc-line-guide-directory a[href*="/lines/p/"]');
          check(reelLinks.length === 1973 && new Set(reelLinks.map(link => link.dataset.reelId)).size === 1973, 'Reel tracking IDs or links duplicated');
          check(lineLinks.length === 165 && new Set(lineLinks.map(link => link.href)).size === 165, 'Line links duplicated');
          const elementIds = all('[id]').map(node => node.id); check(new Set(elementIds).size === elementIds.length, 'Duplicate hub element IDs');
          const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
          for (const type of ['reel', 'line']) {
            const brands = all(`#reelcalc-${type}-guide-directory .rc-hub-brand-name`).map(node => node.textContent);
            check(JSON.stringify(brands) === JSON.stringify([...brands].sort(collator.compare)), type + ': brand order');
          }
          const input = (id, value) => { const control = section.querySelector('#' + id); control.value = value; control.dispatchEvent(new Event('input', { bubbles: true })); };
          const shown = link => !link.closest('li').hidden && !link.closest('.rc-hub-family').hidden && !link.closest('details').hidden && link.closest('details').open;
          const searches = [];
          for (const pending of newPages) {
            const entry = reels.find(row => row.reelId === pending.reelId);
            input('rc-hub-reels-search', entry.label);
            input('rc-hub-reels-type', entry.category);
            const link = reelLinks.find(node => node.dataset.reelId === pending.reelId);
            check(shown(link), 'Missing reel in model/type search: ' + pending.reelId);
            input('rc-hub-reels-search', entry.sku);
            check(shown(link), 'Missing reel in SKU search: ' + pending.reelId);
            searches.push(pending.reelId);
          }
          const lastReelSearch = section.querySelector('#rc-hub-reels-search').value;
          for (const id of newLines) {
            const entry = lines.find(row => row.id === id);
            input('rc-hub-lines-search', entry.label); input('rc-hub-lines-type', entry.material); input('rc-hub-lines-role', entry.role);
            check(shown(lineLinks.find(node => node.href === entry.path)), 'Missing line in model/material/role search: ' + id);
            check(section.querySelector('#rc-hub-reels-search').value === lastReelSearch, 'Line search changed reel search');
            searches.push(id);
          }
          for (const type of ['reel', 'line']) {
            const dir = section.querySelector(`#reelcalc-${type}-guide-directory`);
            dir.querySelector('.rc-hub-actions button').click();
            check(!dir.querySelector('input').value, 'Reset did not clear search');
            dir.querySelector('.rc-hub-actions button:last-child').click();
            check([...dir.querySelectorAll('details')].every(node => node.open), 'Expand all failed');
          }
          check(document.documentElement.scrollWidth <= innerWidth + 1, 'Expanded hub overflows viewport');
          const separateDirectory = document.createElement('div');
          directory.renderDirectory(separateDirectory, reels);
          same([...separateDirectory.querySelectorAll('a')].map(node => new URL(node.href).pathname), paths(reels), 'Standalone reel directory differs from hub');
          for (const entry of newPages) check(separateDirectory.querySelectorAll(`[data-reel-id="${entry.reelId}"]`).length === 1, 'Standalone directory tracking ID missing');
          const guideResolver = window.ReelCalcLineGuides;
          const newLineSet = new Set(newLines);
          const linked = Object.entries(projected[3].lines).filter(([, row]) => newLineSet.has(row.guide));
          check(linked.length === 154, 'Expected 154 newly linked strengths');
          for (const [id, info] of linked) {
            const row = lineCatalog.find(line => line.id === id);
            const resolved = guideResolver.resolve(row, projected[3], { reel: newPages[0].reelId });
            check(resolved, 'Exact catalog row did not resolve: ' + id);
            const url = new URL(resolved.url);
            check(url.searchParams.get('line') === id && url.searchParams.get('lb') === String(row.lb), 'Deep-link line/strength changed');
            check(url.searchParams.get('reel') === newPages[0].reelId, 'Deep-link reel changed');
            check(url.origin + url.pathname === projected[3].guides[info.guide].url, 'Deep-link guide route changed');
            check(guideResolver.resolve({ ...row, custom_line: true }, projected[3]) === null, 'Custom line gained a false exact guide match');
          }
          return { preservedReels: oldReels.length, preservedLines: oldLines.length, projectedReels: reels.length, projectedLines: lines.length,
            searchedNewGuides: searches.length, exactStrengthLinksChecked: linked.length, standaloneDirectoryLinks: separateDirectory.querySelectorAll('a').length,
            uniqueTrackingIds: true, alphabeticalBrands: true, independentFilters: true, expandAndReset: true, expandedOverflow: false,
            sufixDuplicates: false, nativeSquarespaceCollectionsVerified: false };
        }, { before, projected, catalogReels: json('data/reels.json'), imports: json('data/line-page-imports.json'),
          products: json('data/line-page-products.json'), legacy: json('data/reel-guide-legacy.json'), newPages: batch.pending,
          newLines: batch.lineScope.newGuideIds, lineCatalog: batch.catalog, existingUpdates: batch.lineScope.existingGuideUpdates });
        assert.deepEqual(errors, []); cases.push({ width, ...result });
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  for (const entry of protectedFiles) matchingFingerprint(entry);
  console.log(JSON.stringify({ passed: true, mode: 'offline-projected-directories', guardsPassed: guards.passed,
    cases, productionFilesChanged: false, proofFilesWritten: false, registered: false, networkAccessAllowed: false,
    unexpectedRequestsBlocked: blockedRequests.length, actualSiteVerified: false, physicalIPhoneSafariTested: false }, null, 2));
}

function templates(batch) {
  const ui = { templateOnly: true, schemaVersion: 1, batchId, observedAt: null, method: 'squarespace-ui-and-export',
    userConfirmation: null, export: { file: '', sha256: '' }, existingProductsReimported: null, quantitiesOrPricesChanged: null,
    counts: { reels: 30, lines: 23, matched: null, public: null, missing: null, duplicates: null,
      previouslyPublicProducts: 2085, totalProductsBefore: null, totalProductsAfter: null },
    recovery: { performedBy: 'Codex', ids: recoveryIds, importedAt: null, importFile: { file: '', sha256: '' } } };
  const browser = { templateOnly: true, schemaVersion: 1, batchId, checkedAt: null, passed: false, productionAssets: null, errors: null,
    pages: batch.expected.flatMap(entry => [1440, 390].map(width => ({ id: entry.id, url: entry.url, canonical: null, width, status: null,
      indexable: null, calculatorReady: null, imageLoaded: null, commerceHidden: null, noProductSchema: null, noOverflow: null }))) };
  console.log(JSON.stringify({ instructions: 'Parent-owned report templates only; no files written. Populate actual observations and remove templateOnly before use.',
    templates: [{ suggestedFile: `${output}/ui-proof.json`, content: ui }, { suggestedFile: `${output}/browser-proof.json`, content: browser }] }, null, 2));
}

function help() {
  console.log(`Usage: node scripts/${batchId}/finish-publication.mjs <command> [--name=value]
  validate                 Read original upload CSVs/manifests; no writes or network.
  self-test                In-memory positive/negative guards; no writes or network.
  directory-test           Projected hub/standalone directory checks at 1440/390px;
                           local Edge only, all external requests blocked, no writes.
  templates                Print parent-owned UI/browser JSON templates; no writes.
  observe --ui-proof=PATH  Validate complete UI/export proof, back up four registries,
                           GET all 53 exact public JSON paths; any missing item fails.
  register --browser-proof=PATH --approve-register=${batchId}
                           LOCAL registry changes only, after explicit parent approval.
  check                    Read-only preservation check of completed local registration.

No command imports, changes Squarespace, commits, pushes or deploys. No default command.
Originals/receipt: ${output}/ ; successful observation: ${evidenceFile}
UI proof JSON (schemaVersion 1, batchId ${batchId}):
  observedAt, method: "squarespace-ui-and-export", actual userConfirmation,
  export: {file: path-to-complete-Squarespace-CSV, sha256: actual-file-hash},
  existingProductsReimported: false, quantitiesOrPricesChanged: false,
  counts: {reels:30, lines:23, matched:53, public:53, missing:0, duplicates:0,
           previouslyPublicProducts:2085, totalProductsBefore:2138, totalProductsAfter:2138}.
Use the complete export AFTER missing-page recovery and before/after visibility
changes. All 2,085 earlier products must remain Public. Do not invent observations.
Optional UI recovery object (REQUIRED for registration of this recovered batch):
  recovery: {performedBy:"Codex", ids:["jerry-brown-line-one-hollow",
    "jerry-brown-standard-braid"], importedAt:null or actual ISO timestamp,
    importFile:{file:actual-two-row-Hidden-recovery-CSV, sha256:actual-file-hash}}.
It is validated against the original two identities; shortened descriptions are
allowed. Ledger provenance is 21 user imports + two Codex recovery imports, not
23 user imports. Blank native MPNs are not changed or used as identity proof.
Browser proof JSON (schemaVersion 1, same batchId):
  checkedAt, passed:true, productionAssets:true, errors:[], pages:[106 actual cases].
Each case: {id, url, canonical, width:1440 or 390, status:200, indexable:true,
  calculatorReady:true, imageLoaded:true, commerceHidden:true,
  noProductSchema:true, noOverflow:true}.
Proofs must be less than 24 hours old. Both Sufix upgrades are excluded.
Do not rerun upload/build-import or a generic all-page builder after publication.
If registration is interrupted, inspect the journal and backups; do not deploy or
silently overwrite concurrent work. check never rebuilds files.`);
}
async function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (!mode || ['help', '--help'].includes(mode)) { help(); return; }
  assert(['validate', 'self-test', 'directory-test', 'templates', 'observe', 'register', 'check'].includes(mode), 'Unknown command');
  const options = {};
  for (const argument of args) {
    const match = /^--(ui-proof|browser-proof|approve-register)=(.+)$/.exec(argument);
    assert(match && !Object.hasOwn(options, match[1]), `Unknown or duplicate argument: ${argument}`);
    options[match[1]] = match[2];
  }
  const allowed = mode === 'observe' ? ['ui-proof'] : mode === 'register' ? ['browser-proof', 'approve-register'] : [];
  for (const name of Object.keys(options)) assert(allowed.includes(name), `${mode} does not accept --${name}`);
  if (mode === 'register') assert.equal(options['approve-register'], batchId, 'No parent approval flag; nothing will be changed');
  const batch = await loadBatch();
  if (mode === 'validate') console.log(JSON.stringify({ passed: true, reels: 30, lines: 23, excludedExistingUpdates: batch.lineScope.existingGuideUpdates,
    sources: batch.sources, productionFilesChanged: false }));
  else if (mode === 'self-test') await selfTest(batch);
  else if (mode === 'directory-test') await directoryTest(batch);
  else if (mode === 'templates') templates(batch);
  else if (mode === 'observe') { assert(options['ui-proof'], 'Provide --ui-proof=<actual UI/export proof.json>'); await observe(batch, options['ui-proof']); }
  else if (mode === 'register') await register(batch, options);
  else check(batch);
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
}
