import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { families, validateRow } from './page-content.mjs';
import { hollowCorePackageSearches } from '../line-page-hollow-core-template.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ids = families.map(family => family.id);
export const reviewDirectory = 'research/line-pages/reviews';
const batch = 'offshore-hollow-core-2026-12-10';
const draftDirectory = `outputs/${batch}/pages`;
const researchDirectory = `research/${batch}`;
const preparationFile = `${reviewDirectory}/${batch}-preparation.json`;
export const read = file => fs.readFileSync(path.join(root, file), 'utf8');
export const json = file => JSON.parse(read(file));
export const hash = value => createHash('sha256').update(value).digest('hex');
export const signature = file => ({ file, sha256: hash(fs.readFileSync(path.join(root, file))) });
export function write(file, value) {
  const allowed = ['data/line-page-products.json', 'data/line-page-release.json', 'research/line-pages/review-status.json'];
  assert(allowed.includes(file) || file.startsWith(reviewDirectory + '/') || ids.some(id => file === `research/line-pages/${id}.json` || file.startsWith(`assets/line-products/${id}/`)), `Write outside page preparation scope: ${file}`);
  const target = path.resolve(root, file);
  assert(target.startsWith(root + path.sep));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2) + '\n');
}
const run = file => execFileSync(process.execPath, [file, '--ids=' + ids.join(',')], { cwd: root, stdio: 'inherit' });
const originalEntries = object => Object.fromEntries(Object.entries(object).filter(([id]) => !ids.includes(id)));
function baseline() {
  const registry = json('data/line-page-imports.json');
  const products = originalEntries(json('data/line-page-products.json').products);
  assert.equal(Object.keys(products).length, 136);
  return {
    originalProductsSha256: hash(JSON.stringify(products)),
    originalReleaseIds: json('data/line-page-release.json').products.filter(id => !ids.includes(id)),
    publishedProducts: json('data/line-page-release.json').publishedProducts,
    importedLedgerSha256: signature('generated/line-pages/imported-products.json').sha256,
    originalImportIdentitiesSha256: hash(JSON.stringify(Object.fromEntries(Object.entries(registry.pages).filter(([, page]) => !ids.includes(page.id))))),
    originalLaunchSettingsSha256: hash(JSON.stringify(json('generated/line-pages/launch-settings.json').filter(page => !ids.includes(page.id))))
  };
}
function evidenceFiles(value, found = new Set()) {
  if (typeof value === 'string' && value.startsWith('research/') && fs.existsSync(path.join(root, value)) && fs.statSync(path.join(root, value)).isFile()) found.add(value);
  else if (Array.isArray(value)) value.forEach(item => evidenceFiles(item, found));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => evidenceFiles(item, found));
  return [...found].sort();
}

function checkC16(rows) {
  const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
  const html = require('parse5');
  const all = node => [node, ...(node.childNodes || []).flatMap(all)];
  const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('');
  const sourceHtml = `${researchDirectory}/sources/cortland-white.html`;
  const sourceJson = `${researchDirectory}/sources/cortland-white.json`;
  const table = all(html.parse(read(sourceHtml))).find(node => node.attrs?.some(attr => attr.name === 'class' && attr.value === 'c16-table'));
  assert(table, 'C16 original manufacturer table missing');
  const chart = all(table).filter(node => node.tagName === 'tr').map(tr => tr.childNodes.filter(node => node.tagName === 'td').map(node => text(node).trim())).filter(cells => cells.length);
  const product = json(sourceJson).product;
  assert.equal(product.title, 'C16 Super Braid - White');
  assert.equal(product.variants.length, 24);
  for (const row of rows) {
    const cells = chart.find(cells => Number(cells[0]) === row.lb);
    assert.deepEqual(cells.slice(1, 3), [row.published_diameter.inches, row.published_diameter.millimeters]);
    assert.equal(Number(cells[4]), row.strands);
    const variants = product.variants.filter(v => parseFloat(v.option2) === row.lb);
    assert.equal(variants.length, row.retail_packages.length);
    for (const pack of row.retail_packages) {
      const variant = variants.find(v => String(v.id) === String(pack.variant_id));
      assert(variant, 'C16 package missing from original manufacturer capture');
      assert.equal(variant.sku, pack.sku);
      assert.equal(parseFloat(variant.option3), pack.yards);
      assert.equal(variant.option1.toLowerCase(), pack.color.toLowerCase());
    }
  }
  const file = `${reviewDirectory}/cortland-c16-source-review.json`;
  write(file, { reviewedAt: new Date().toISOString(), reviewer: 'Codex page preparation agent',
    method: 'Independent reparse of the original manufacturer HTML chart and exact product JSON variants; no fresh physical measurements or human signature claimed.',
    verdict: 'pass-white-mainline-only', rows: rows.length, exactPackages: 24,
    sourceEvidence: [signature(sourceHtml), signature(sourceJson)],
    checks: ['All seven raw inch/mm strings and carrier counts matched the source table.', 'All 24 exact variant IDs, SKUs, strengths, colors and yardages matched the source JSON.'],
    blockers: [] });
  return signature(file);
}

async function originalImage(id, product) {
  const evidence = product.offshore.imageEvidence;
  assert.equal(signature(evidence.evidenceFile).sha256, evidence.evidenceSha256, 'Image source evidence changed');
  assert.equal(product.imageUrl, evidence.url);
  const extension = path.posix.extname(new URL(evidence.url).pathname).toLowerCase();
  assert(['.jpg', '.jpeg', '.png', '.webp'].includes(extension));
  const file = `assets/line-products/${id}/manufacturer${extension}`;
  const recordFile = `${reviewDirectory}/${id}-image.json`;
  if (fs.existsSync(path.join(root, file)) && fs.existsSync(path.join(root, recordFile))) {
    const record = json(recordFile);
    assert.equal(record.url, evidence.url);
    assert.equal(signature(file).sha256, record.sha256);
    return { file, record };
  }
  const response = await fetch(evidence.url, { signal: AbortSignal.timeout(45000) });
  assert(response.ok, `Manufacturer image retrieval failed: ${id} HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get('content-type');
  assert(contentType?.startsWith('image/') && bytes.length > 1000, `Invalid original image: ${id}`);
  const validMagic = extension === '.png' ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : extension === '.webp' ? bytes.toString('ascii', 8, 12) === 'WEBP' : bytes[0] === 255 && bytes[1] === 216;
  assert(validMagic, `Image format changed: ${id}`);
  write(file, bytes);
  const record = { url: evidence.url, finalUrl: response.url, retrievedAt: new Date().toISOString(), status: response.status,
    contentType, bytes: bytes.length, sha256: hash(bytes), localPath: file, originalUnmodifiedBytes: true,
    sourceEvidence: signature(evidence.evidenceFile), sourceUrl: evidence.sourceUrl };
  write(recordFile, record);
  return { file, record };
}

export async function prepare() {
  const previous = fs.existsSync(path.join(root, preparationFile)) ? json(preparationFile) : null;
  const original = previous?.baseline || baseline();
  assert.deepEqual(baseline(), original, 'Original product or import identities changed during preparation');
  const priorReview = json(`${researchDirectory}/page-review.json`);
  assert(priorReview.tests.unit.passed && priorReview.tests.browser.staticAndMountChecksPassed && priorReview.tests.browser.nativeIntegrationReady);
  const draft = json(`${draftDirectory}/page-configs.json`).products;
  assert.deepEqual(Object.keys(draft), ids);
  const catalog = json('data/lines.json');
  const registry = json('data/line-page-products.json');
  const release = json('data/line-page-release.json');
  assert([27, 28].includes(release.version), 'Recheck the parent-owned release coordination before changing versions');
  release.version = 28;
  const reviews = json('research/line-pages/review-status.json');
  const prepared = [];
  for (const family of families) {
    const id = family.id, product = structuredClone(draft[id]);
    assert(!original.publishedProducts.includes(id));
    const packet = json(`${draftDirectory}/${id}.json`);
    assert.deepEqual(packet.product, draft[id]);
    const rows = product.offshore.verifiedLineIds.map(lineId => {
      const row = catalog.find(candidate => candidate.id === lineId);
      assert(row, `Verified catalog row missing: ${lineId}`);
      assert.deepEqual(row, packet.verifiedRows.find(candidate => candidate.id === lineId), `Catalog changed after page review: ${lineId}`);
      return validateRow(row, family, product.offshore.manufacturerAssets, product.offshore.reviewedPackageSources);
    });
    const searches = hollowCorePackageSearches(rows);
    assert.deepEqual(searches, packet.affiliateSearches, `Package search drift: ${id}`);
    for (const evidence of product.offshore.rowEvidence) assert.equal(signature(evidence.file).sha256, evidence.sha256);
    const priorChecks = priorReview.tests.browser.checks.filter(check => check.id === id);
    assert.equal(priorChecks.length, 6);
    assert(priorChecks.every(check => !check.integrationIssues?.length));
    for (const check of priorChecks.filter(check => check.screenshot)) assert(fs.existsSync(path.join(root, check.screenshot)));
    const sourceFiles = evidenceFiles(product.offshore.rowEvidence.map(evidence => json(evidence.file)));
    const independent = id === 'cortland-c16' ? checkC16(rows) : signature(product.offshore.rowEvidence[0].file);
    const image = await originalImage(id, product);
    product.localImagePath = image.file;
    delete product.offshore.draftOnly;
    const sourcePack = `research/line-pages/${id}.json`;
    write(sourcePack, { id, status: 'source-reviewed-production-preparation', sourceCheckedAt: '2026-12-10',
      product, verifiedRows: rows, affiliateSearches: searches, sourceEvidence: product.offshore.rowEvidence,
      capturedSourceFiles: sourceFiles.map(signature), independentResearch: independent,
      reviewAttribution: id === 'cortland-c16' ? 'Independent source reparse by the page preparation agent.' : 'Existing separately assigned research; not a new human sign-off.',
      earlierBrowserEvidence: signature(`${researchDirectory}/page-review.json`),
      originalImage: image.record, heldRows: product.offshore.heldRows });
    registry.products[id] = product;
    if (!release.products.includes(id)) release.products.push(id);
    reviews[id] = { status: 'source-reviewed-awaiting-local-validation', browserAudit: false,
      sourcePack, sourcePackSha256: signature(sourcePack).sha256,
      independentReview: independent.file, independentReviewSha256: independent.sha256,
      earlierBrowserEvidence: { proof: `${researchDirectory}/page-review.json`, proofSha256: signature(`${researchDirectory}/page-review.json`).sha256,
        surfaces: ['offline-static', 'offline-native'], viewportWidths: [390, 1440] },
      notes: ['Approved for local production preparation and hidden user import only. Not deployed, imported or publicly listed.',
        'Original raw diameters, exact packages, source boundaries and offshore editorial copy retained.'] };
    prepared.push({ id, strengths: rows.length, packages: searches.length, sourcePack, image: image.file });
  }
  assert.equal(prepared.reduce((n, item) => n + item.strengths, 0), 37);
  assert.equal(prepared.reduce((n, item) => n + item.packages, 0), 265);
  write('data/line-page-products.json', registry);
  write('data/line-page-release.json', release);
  write('research/line-pages/review-status.json', reviews);
  run('scripts/build-line-pages.mjs');
  run('scripts/line-page-publishing/build.mjs');
  assert.deepEqual(baseline(), original);
  write(preparationFile, { preparedAt: new Date().toISOString(), baseline: original, pages: prepared,
    publication: 'No deployment or native import performed. PublishedProducts and imported ledger unchanged.',
    releaseVersion: 28,
    sourceReview: 'Existing assigned research plus an independent C16 raw-source reparse. SHA-256 values identify real files, not human signatures.' });
  console.log('Prepared six native pages, 37 strengths and 265 packages; original 136 products retained.');
}

export function buildImport() {
  const original = json(preparationFile).baseline;
  assert.deepEqual(baseline(), original);
  run('scripts/line-page-publishing/build-import.mjs');
  assert.deepEqual(baseline(), original);
  const inventory = json('generated/line-pages/import-inventory.json');
  assert.deepEqual(inventory.includedProducts, ids);
  assert.equal(inventory.count, 6);
  assert.equal(inventory.visibility, 'hidden');
  const allPages = Object.values(json('data/line-page-imports.json').pages);
  assert.equal(new Set(allPages.map(page => page.sku)).size, allPages.length);
  const reviews = json('research/line-pages/review-status.json');
  for (const id of ids) assert.equal(reviews[id].sourcePackSha256, signature(`research/line-pages/${id}.json`).sha256);
  console.log('Hidden import: ' + inventory.importFile);
}

function verifyHandoff() {
  const original = json(preparationFile).baseline;
  assert.deepEqual(baseline(), original);
  const before = file => JSON.parse(execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, maxBuffer: 32 * 1024 * 1024 }));
  for (const file of ['data/line-page-products.json', 'data/line-page-imports.json', 'research/line-pages/review-status.json']) {
    const old = before(file), current = json(file);
    const oldEntries = old.products || old.pages || old, currentEntries = current.products || current.pages || current;
    for (const [id, value] of Object.entries(oldEntries)) assert.deepEqual(currentEntries[id], value, `Original record changed: ${file}/${id}`);
    assert.equal(Object.keys(currentEntries).length - Object.keys(oldEntries).length, 6);
  }
  for (const file of ['generated/line-pages/imported-products.json', 'data/line-guide-links.json']) assert.deepEqual(json(file), before(file));
  const release = json('data/line-page-release.json');
  assert.equal(release.version, 28);
  assert.deepEqual(release.publishedProducts, before('data/line-page-release.json').publishedProducts);
  assert.equal(release.publishedProducts.length, 136);
  assert(ids.every(id => !release.publishedProducts.includes(id)));

  const csvFile = 'generated/line-pages/UPLOAD-THIS-6-new-line-guides.csv';
  const generated = ids.flatMap(id => [`examples/line-pages/${id}.html`, `components/line-pages/${id}.html`,
    `generated/line-pages/${id}-squarespace-snippet.html`, `previews/line-pages/${id}-hosted.html`, `previews/line-pages/${id}-imported.html`]);
  const fingerprints = [...generated, csvFile, 'css/line-page-embed.css'].map(signature);
  for (const file of ['scripts/build-line-pages.mjs', 'scripts/line-page-publishing/build.mjs', 'scripts/line-page-publishing/build-import.mjs']) run(file);
  for (const entry of fingerprints) assert.equal(signature(entry.file).sha256, entry.sha256, `Non-reproducible page artifact: ${entry.file}`);
  assert.deepEqual(baseline(), original);
  const rows = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `Import-Csv -LiteralPath '${csvFile}' | ConvertTo-Json -Depth 5 -Compress`], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
  assert.equal(rows.length, 6);
  assert.equal(new Set(rows.map(row => row.SKU)).size, 6);
  const productRegistry = json('data/line-page-products.json').products;
  assert.deepEqual(rows.map(row => row['Product URL']), ids.map(id => productRegistry[id].slug));
  for (const row of rows) {
    assert.equal(row['Product Type [Non Editable]'], 'SERVICE');
    assert.equal(row.Price, '0');
    assert.equal(row.Stock, 'Unlimited');
    assert.equal(row.Visible, 'No');
    assert.equal(row['Product ID [Non Editable]'], '');
    assert.equal(row['Variant ID [Non Editable]'], '');
    assert(!/Offline review draft|data-offshore-preview|noindex|<(?:script|input|select|button|iframe|style)\b|\.preview\.json/i.test(row.Description));
  }
  const browserEvidence = ['hosted', 'imported'].map(mode => {
    const file = `${reviewDirectory}/offshore-hollow-core-production-${mode}-browser.json`;
    const report = json(file);
    assert(report.passed && report.results.length === 12);
    for (const result of report.results) for (const proof of [result.screenshot, result.sourcePack, result.component, result.fixture]) assert.equal(signature(proof.file).sha256, proof.sha256);
    for (const proof of report.runtimeEvidence) assert.equal(signature(proof.file).sha256, proof.sha256, `Runtime changed after page audit: ${proof.file}`);
    return { ...signature(file), views: report.results.length, strengthCalculations: report.results.reduce((total, result) => total + result.calculations.length, 0) };
  });
  const tests = ['scripts/test-line-page-engine.mjs', 'scripts/test-line-page-clarity.mjs', 'scripts/line-page-publishing/test-import-selection.mjs']
    .map(file => ({ file, passed: true, output: execFileSync(process.execPath, [file], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trim() }));
  const changedFiles = [
    'scripts/offshore-hollow-core/prepare-publication.mjs', 'scripts/offshore-hollow-core/audit-publication-pages.mjs',
    'scripts/line-page-hollow-core-template.mjs', 'scripts/build-line-pages.mjs', 'scripts/line-page-publishing/build-import.mjs',
    'scripts/test-line-page-engine.mjs', 'scripts/test-line-page-clarity.mjs',
    'css/line-page-gold.css', 'css/line-page-embed.css', 'data/line-page-products.json', 'data/line-page-release.json', 'data/line-page-imports.json',
    'research/line-pages/review-status.json', 'generated/line-pages/launch-settings.json', 'generated/line-pages/import-inventory.json', csvFile,
    ...generated, ...ids.flatMap(id => [`research/line-pages/${id}.json`, `${reviewDirectory}/${id}-image.json`, productRegistry[id].localImagePath,
      ...['hosted', 'imported'].flatMap(mode => [390, 1440].map(width => `previews/line-pages/${id}-${mode}-${width}.png`))]),
    `${reviewDirectory}/cortland-c16-source-review.json`, preparationFile, ...browserEvidence.map(proof => proof.file)
  ].sort();
  const handoff = `${reviewDirectory}/offshore-hollow-core-publication-handoff.json`;
  write(handoff, { verifiedAt: new Date().toISOString(), productionPreparedOnly: true, deployed: false, imported: false,
    importFile: csvFile, importSha256: signature(csvFile).sha256, visibility: 'hidden', count: 6,
    releaseVersion: 28, originalProductsPreserved: 136, publishedProductsPreserved: 136,
    originalImportIdentitiesPreserved: true, importedLedgerPreserved: true, publicDirectoryLinksUnchanged: true,
    reproducibleThroughExistingBuilders: true, browserEvidence, tests,
    pages: ids.map((id, index) => ({ id, sku: rows[index].SKU, slug: rows[index]['Product URL'], strengths: productRegistry[id].offshore.verifiedLineIds.length,
      packages: json(`research/line-pages/${id}.json`).affiliateSearches.length })),
    changedFiles: [...changedFiles, handoff], fileSignatures: changedFiles.map(signature),
    scopeNotes: ['The original gold template already had parent/runtime changes; this page-preparation work did not modify it.',
      'The importer fix prevents --ids from creating a missing unrelated preview.',
      'The two existing test files were explicitly assigned in the parent follow-up; legacy checks are retained.',
      'Original manufacturer-image bytes are copied locally. No synthetic images or fabricated source/browser signatures.',
      'No changes to runtime loaders, line data, public guide links, existing imported ledger, or existing published product membership.'] });
  console.log('Page handoff verified: ' + handoff);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, 'Use --prepare, --import or --verify. None publishes anything.');
  if (process.argv[2] === '--prepare') await prepare();
  else if (process.argv[2] === '--import') buildImport();
  else if (process.argv[2] === '--verify') verifyHandoff();
  else throw new Error('Use --prepare, --import or --verify.');
}
