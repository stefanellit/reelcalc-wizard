import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, ids, json, hash, signature } from './prepare-publication.mjs';

const output = 'outputs/offshore-hollow-core-2026-12-10/post-import';
const evidence = 'research/line-pages/reviews/offshore-hollow-core-publication.json';
const targets = ['data/line-page-release.json', 'data/line-guide-links.json', 'generated/line-pages/imported-products.json'];
const [mode] = process.argv.slice(2);
assert(['observe', 'register', 'check'].includes(mode));
const write = (file, value) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), JSON.stringify(value, null, 2) + '\n');
};

function backup() {
  for (const file of targets) {
    const target = path.join(root, output, 'originals', file);
    if (fs.existsSync(target)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target, fs.constants.COPYFILE_EXCL);
  }
}

if (mode === 'observe') {
  backup();
  const registry = Object.values(json('data/line-page-imports.json').pages);
  const pages = [];
  for (const id of ids) {
    const entry = registry.find(page => page.id === id);
    assert(entry, id);
    const response = await fetch(entry.url + '?format=json', { cache: 'no-cache', signal: AbortSignal.timeout(45000) });
    assert.equal(response.status, 200, id);
    const { item } = await response.json();
    assert.equal(item.fullUrl, new URL(entry.url).pathname);
    assert.equal(item.title, entry.title);
    assert.equal(item.structuredContent.variants.length, 1);
    const variant = item.structuredContent.variants[0];
    assert.equal(variant.sku, entry.sku);
    assert(item.id && variant.id);
    pages.push({ id, title: entry.title, url: entry.url, nativeProductId: item.id,
      nativeVariantId: variant.id, sku: variant.sku, publicHttpStatus: response.status });
  }
  assert.equal(new Set(pages.map(page => page.nativeProductId)).size, 6);
  assert.equal(new Set(pages.map(page => page.sku)).size, 6);
  write(evidence, { observedAt: new Date().toISOString(), userConfirmation: 'ok it uploaded. finish off what you usually do',
    importPerformedBy: 'user', publicationPerformedBy: 'Codex through the existing Squarespace visibility controls',
    nativeUiObservation: { exactSearchMatchesPerProduct: 1, servicesCountBeforeAndAfter: 2085,
      allSixVisibilityValuesAfterReload: 'Public', noReimport: true, quantitiesOrPricesChanged: false },
    method: 'Existing six products switched from Hidden to Public; anonymous public JSON independently confirms canonical paths and imported SKUs.',
    importFile: 'generated/line-pages/UPLOAD-THIS-6-new-line-guides.csv',
    importFileSha256: signature('generated/line-pages/UPLOAD-THIS-6-new-line-guides.csv').sha256,
    pages });
  console.log(JSON.stringify({ publicPages: pages.length, urls: pages.map(page => page.url) }, null, 2));
}

if (mode === 'register') {
  backup();
  const observed = json(evidence);
  const browser = json(output + '/live-pages.json');
  assert(browser.passed && browser.pages.length === 12, 'Complete live desktop/mobile page verification first');
  assert.deepEqual(observed.pages.map(page => page.id), ids);
  const release = json(targets[0]), ledger = json(targets[2]);
  assert.equal(release.version, 28);
  assert(ids.every(id => release.products.includes(id) && !release.publishedProducts.includes(id)));
  assert(ids.every(id => !ledger.importedProducts.includes(id)));
  release.version = 29;
  release.publishedProducts.push(...ids);
  ledger.importedProducts.push(...ids);
  ledger.importBatches.push({ id: 'offshore-hollow-core-2026-12-10', ids, observedAt: observed.observedAt,
    performedBy: 'user', importedAt: null, importFile: observed.importFile, importFileSha256: observed.importFileSha256,
    proofFile: evidence, proofSha256: hash(fs.readFileSync(path.join(root, evidence))),
    userConfirmation: { statement: observed.userConfirmation },
    postImportObservation: observed.nativeUiObservation,
    nativeProducts: Object.fromEntries(observed.pages.map(({ id, nativeProductId, nativeVariantId, sku, url }) =>
      [id, { nativeProductId, nativeVariantId, sku, url }])) });
  write(targets[0], release);
  write(targets[2], ledger);
  execFileSync(process.execPath, ['scripts/build-line-guide-links.mjs'], { cwd: root, stdio: 'inherit' });
}

if (mode === 'register' || mode === 'check') {
  const before = file => json(output + '/originals/' + file);
  const release = json(targets[0]), links = json(targets[1]), ledger = json(targets[2]);
  const oldRelease = before(targets[0]), oldLinks = before(targets[1]), oldLedger = before(targets[2]);
  assert.deepEqual(release.products, oldRelease.products);
  assert.deepEqual(release.publishedProducts, [...oldRelease.publishedProducts, ...ids]);
  assert.equal(new Set(release.publishedProducts).size, 142);
  assert.deepEqual(ledger.importedProducts, [...oldLedger.importedProducts, ...ids]);
  assert.deepEqual(ledger.importBatches.slice(0, -1), oldLedger.importBatches);
  for (const [key, value] of Object.entries(oldLedger)) {
    if (!['importedProducts', 'importBatches'].includes(key)) assert.deepEqual(ledger[key], value);
  }
  for (const section of ['guides', 'lines']) {
    for (const [id, value] of Object.entries(oldLinks[section])) assert.deepEqual(links[section][id], value);
  }
  assert.equal(Object.keys(links.guides).length - Object.keys(oldLinks.guides).length, 6);
  assert.equal(Object.keys(links.lines).length - Object.keys(oldLinks.lines).length, 37);
  assert.equal(links.version, 29);
  const report = { passed: true, checkedAt: new Date().toISOString(), previouslyPublishedGuidesRetained: 136,
    publishedLineGuides: 142, newGuides: 6, newExactStrengthLinks: 37,
    historicalImportLedgerPreserved: true, originals: targets.map(file => signature(output + '/originals/' + file)) };
  write(output + '/registry-checks.json', report);
  console.log(JSON.stringify(report, null, 2));
}
