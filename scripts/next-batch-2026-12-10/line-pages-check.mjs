import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const hash = file => createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
const dir = 'research/next-batch-2026-12-10';
const scope = json(`${dir}/line-pages-manifest.json`);
const ids = [...scope.newGuideIds, ...scope.existingGuideUpdates];
const products = json('data/line-page-products.json').products;
const baseline = JSON.parse(execFileSync('git', ['show', 'HEAD:data/line-page-products.json'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })).products;
const lines = json('data/lines.json');
const catalog = json(`${dir}/lines-catalog-manifest.json`);
const release = json('data/line-page-release.json');
const liveReels = json('data/reel-pages.json').pages.filter(row => row.verifiedLive === true);
const liveLinePaths = new Set(release.publishedProducts.map(id => '/lines/p/' + products[id].slug));
const liveReelPaths = new Set(liveReels.map(row => row.path));
const nodes = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => nodes(child, predicate))];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const text = node => [node.value || '', ...(node.childNodes || []).map(text)].join('');
const byId = (node, id) => nodes(node, n => attr(n, 'id') === id)[0];
const warning = "Hollow-core braid capacity is estimated using the manufacturer's published diameter. Actual capacity may vary with braid construction, spooling tension and compression. Confirm final spool fill before cutting line or purchasing bulk quantities.";
const report = { date: '2026-12-10', passed: false, scope: '23 new guides + 2 existing Sufix catalog connections; static/source checks only', checks: [], pages: [], browserQA: 'Parent-owned; not claimed by this report', publicationPerformed: false };
function check(name, fn) { fn(); report.checks.push({ name, pass: true }); }

check('Exactly 23 new guides, two updates, no duplicate family IDs or URLs', () => {
  assert.equal(scope.newGuideIds.length, 23); assert.equal(scope.existingGuideUpdates.length, 2);
  assert.equal(new Set(ids).size, 25);
  const slugs = Object.values(products).map(product => product.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const id of scope.newGuideIds) { assert(!baseline[id]); assert(!release.publishedProducts.includes(id)); }
});
check('All previously existing unrelated configs preserved', () => {
  for (const [id, product] of Object.entries(baseline)) if (!scope.existingGuideUpdates.includes(id)) assert.deepEqual(products[id], product, id);
});
check('Existing Sufix import identity fields unchanged', () => {
  for (const id of scope.existingGuideUpdates) for (const field of ['slug', 'h1', 'seoTitle', 'metaDescription', 'localImagePath']) assert.equal(products[id][field], baseline[id][field], `${id}.${field}`);
});
for (const id of ids) {
  const p = products[id], family = catalog.families.find(family => family.page_id === id);
  const rows = family.line_ids.map(lineId => lines.find(row => row.id === lineId)).sort((a, b) => a.lb - b.lb);
  const raw = read(`examples/line-pages/${id}.html`), doc = html.parse(raw);
  const component = html.parseFragment(read(`components/line-pages/${id}.html`));
  const source = json(`research/line-pages/${id}.json`);
  const chart = nodes(doc, node => attr(node, 'data-chart-line') !== undefined);
  check(`${id}: exact catalog and source-pack identities`, () => {
    assert.equal(p.presentation, 'gold'); assert.equal(p.role, 'mainline');
    assert.equal(p.brand, family.brand); assert.equal(p.model, family.model); assert.equal(p.lineType, family.type);
    assert.deepEqual(p.verifiedLineIds, rows.map(row => row.id));
    assert.deepEqual(source.product, p); assert.deepEqual(source.verifiedRows, rows);
    assert.equal(chart.length, rows.length);
    assert(rows.some(row => row.id === p.defaultLineId));
    assert.equal(p.defaultMode, 'capacity');
    assert(rows.every(row => row.calibration_eligible === false && row.recommendation_eligible === false));
  });
  check(`${id}: raw printed diameters and native package units`, () => {
    for (const tr of chart) {
      const row = rows.find(row => row.id === attr(tr, 'data-chart-line'));
      const cells = tr.childNodes.filter(node => node.tagName === 'td');
      assert(row);
      if (row.published_diameter.inches != null) assert.equal(text(cells[0]), row.published_diameter.inches);
      else {
        assert(p.convertedInches);
        if (p.offshore) assert.equal(text(cells[0]), `${row.dia_in} (converted)`);
        else assert(Math.abs(Number(text(cells[0])) - row.dia_in) < 0.000001);
      }
      if (row.published_diameter.millimeters != null) assert.equal(text(cells[1]), row.published_diameter.millimeters);
      else {
        assert(p.convertedMm);
        if (p.offshore) assert.equal(text(cells[1]), `${row.dia_mm} (converted)`);
        else assert(Math.abs(Number(text(cells[1])) - row.dia_mm) < 0.0001);
      }
      for (const pack of row.retail_packages) {
        assert(pack.source_url && row.spool_sizes_yd.includes(pack.yards));
        if (pack.meters) assert(text(cells[2]).includes(`${pack.meters} m (about `));
      }
      assert(!/\d\.\d{8,}/.test(text(cells[2])), 'Unrounded binary-float package length in chart');
    }
  });
  check(`${id}: original source captures and image hashes`, () => {
    for (const file of [...source.sourceEvidence, ...source.capturedSourceFiles, source.independentResearch]) assert.equal(hash(file.file), file.sha256, file.file);
    assert.equal(hash(source.originalImage.localPath), source.originalImage.sha256);
    assert.equal(hash(p.localImagePath), source.displayedImage.sha256);
    assert(source.originalImage.originalUnmodifiedBytes);
  });
  check(`${id}: native content, schema, controls and package searches`, () => {
    assert.equal(nodes(doc, node => node.tagName === 'h1').length, 1);
    assert.equal(nodes(component, node => node.tagName === 'h1' || node.tagName === 'main').length, 0);
    assert.equal(nodes(component, node => node.tagName === 'article' && attr(node, 'data-product-id') === id).length, 1);
    const schemas = nodes(component, node => node.tagName === 'script' && attr(node, 'type') === 'application/ld+json');
    assert.equal(schemas.length, 1);
    const graph = JSON.parse(text(schemas[0]))['@graph'];
    assert(graph.find(node => node['@type'] === 'WebPage').url.endsWith('/' + p.slug));
    assert.equal(graph.find(node => node['@type'] === 'FAQPage').mainEntity.length, p.faqs.length);
    const nodeIds = nodes(doc, node => attr(node, 'id') !== undefined).map(node => attr(node, 'id'));
    assert.equal(new Set(nodeIds).size, nodeIds.length, 'Duplicate DOM ID');
    for (const required of ['rcStrength', 'rcSpool', 'rcReelBrand', 'rcManualDiameter', 'rcBackingModeButton', 'rcBackingLb', 'rcCalculate', 'verified-packages', 'rcExamples', 'rcStrengthWizard']) assert(byId(doc, required), required);
    assert(p.quickSummary.length > 200 && p.strengthGuide.length >= 3 && p.spoolingGuide.length >= 3 && p.faqs.length >= 2);
    assert(!text(doc).includes('Want a guided recommendation?'));
    const searches = source.affiliateSearches;
    assert.equal(searches.length, rows.reduce((sum, row) => sum + row.retail_packages.length, 0));
    for (const offer of searches) {
      assert.equal(offer.matchType, 'generic_search'); assert.equal(offer.automaticQuantityRecommendation, false);
      const row = rows.find(row => row.id === offer.lineId), url = new URL(offer.url);
      assert(url.searchParams.get('tag'), 'Missing existing affiliate tag');
      assert(offer.label.startsWith('Search ') && offer.query.includes(row.model) && offer.query.includes(String(row.lb)));
      assert.equal(url.searchParams.get('k'), offer.query);
      if (offer.package.meters) assert(offer.query.includes(offer.package.meters + ' meter spool'));
      assert(offer.disclosure && offer.reminder);
    }
  });
  check(`${id}: internal related guides already public`, () => {
    for (const anchor of nodes(doc, node => node.tagName === 'a')) {
      const href = attr(anchor, 'href'); if (!href?.startsWith('https://www.reelcalc.com/')) continue;
      const url = new URL(href);
      if (url.pathname.startsWith('/reel-pages/p/')) assert(liveReelPaths.has(url.pathname), href);
      if (url.pathname.startsWith('/lines/p/') && url.pathname !== '/lines/p/' + p.slug) assert(liveLinePaths.has(url.pathname), href);
    }
  });
  if (p.offshore) check(`${id}: hollow-core warning and no automatic bulk selection`, () => {
    assert.equal(p.defaultSpoolYards, null); assert.equal(p.defaultBackingLineId, null); assert.equal(p.defaultReelType, 'conventional');
    assert.equal(p.offshore.automaticBulkQuantity, false); assert.equal(p.exampleSetups.length, 0);
    assert(text(doc).includes(warning)); assert(rows.every(row => row.construction === 'hollow-core'));
    if (id.startsWith('tasline')) assert(/advises against spinning-reel use/i.test(text(doc)));
  });
  report.pages.push({ id, rows: rows.length, packages: rows.reduce((sum, row) => sum + row.retail_packages.length, 0), componentBytes: Buffer.byteLength(read(`components/line-pages/${id}.html`)), words: text(doc).split(/\s+/).length, sourcePackSha256: hash(`research/line-pages/${id}.json`), preview: `previews/line-pages/${id}-hosted.html` });
}
report.passed = true;
report.totals = { pages: report.pages.length, rows: report.pages.reduce((sum, page) => sum + page.rows, 0), packages: report.pages.reduce((sum, page) => sum + page.packages, 0), assertionsGrouped: report.checks.length };
fs.writeFileSync(path.join(root, dir, 'line-pages-check-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, ...report.totals, output: `${dir}/line-pages-check-results.json` }));
