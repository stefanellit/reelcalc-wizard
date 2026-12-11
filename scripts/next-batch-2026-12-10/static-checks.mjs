import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {parse, parseFragment} from '../line-page-publishing/node_modules/parse5/dist/index.js';
import {root, json, read, hash} from '../offshore-hollow-core/common.mjs';

const output = 'outputs/next-batch-2026-12-10';
const original = file => json(output + '/originals/' + file);
const registry = json('data/reel-pages.json');
const reels = json('data/reels.json');
const oldReels = original('data/reels.json');
const lines = json('data/lines.json');
const oldLines = original('data/lines.json');
const products = json('data/line-page-products.json').products;
const oldProducts = original('data/line-page-products.json').products;
const release = json('data/line-page-release.json');
const lineManifest = json('research/next-batch-2026-12-10/lines-catalog-manifest.json');
const pageManifest = json('research/next-batch-2026-12-10/line-pages-manifest.json');
const oldPages = original('data/reel-pages.json');
const newPages = json('research/next-batch-2026-12-10/reels-pending-pages.json').pages;
const newLines = lines.filter(line => !oldLines.some(old => old.id === line.id));
const newReels = reels.filter(reel => !oldReels.some(old => old.id === reel.id));
assert.equal(newPages.length, 30);
assert.equal(newReels.length, 29);
assert.equal(newLines.length, 149);
assert.equal(Object.keys(products).length - Object.keys(oldProducts).length, 23);
assert.deepEqual(release.publishedProducts, original('data/line-page-release.json').publishedProducts);
assert.deepEqual(json('generated/line-pages/imported-products.json'), JSON.parse(execFileSync('git', ['show', 'HEAD:generated/line-pages/imported-products.json'], {cwd: root, encoding: 'utf8'})));
for (const page of newPages) assert.equal(page.verifiedLive, false, page.path);
assert.deepEqual(registry, oldPages, 'Public reel directory changed before import');
for (const [id, product] of Object.entries(oldProducts)) {
  if (!pageManifest.existingGuideUpdates.includes(id)) assert.deepEqual(products[id], product, id);
  else {
    for (const key of ['slug', 'h1', 'seoTitle', 'metaDescription', 'localImagePath']) assert.equal(products[id][key], product[key], id + ': ' + key);
  }
}
const newIds = new Set(newLines.map(line => line.id));
assert(!newLines.some(line => line.brand === 'Seaguar' && line.model === 'TactX' && [10, 80].includes(line.lb)));
assert(!newLines.some(line => /Hollow.?Ace|Depth.?Hunter|Overtex|Trout Real Fighter Nylon/i.test(line.model)));
assert(!newLines.some(line => line.role !== 'mainline' || /leader/i.test(line.type)));
assert(!newLines.some(line => /line_laboratory|measured/i.test(line.diameter_source)));
const unchanged = ['js/calculator-core.js', 'js/recommendation-engine.js', 'js/capacity-resolver.js', 'js/capacity-adapters.js',
  'js/capacity-page-bridge.js', 'js/capacity-config.js', 'js/line-selector.js', 'js/line-sources.js', 'js/line-database.js',
  'js/homepage-calculator-v2.js', 'js/analytics.js',
  'data/capacity-production/capacity-runtime.json', 'data/conventional-guide-reels.json', 'data/pe-lines.json', 'data/line-laboratory-matches.json'];
for (const file of unchanged) assert.equal(read(file), read(output + '/originals/' + file), file);
const normalizeStrengthLabels = source => source.replaceAll('\r\n', '\n')
  .replace(/cleanNumber\(((?:line|selected|result\.line)\.lb), [01]\)/g, 'Number($1)')
  .replace(/String\(Number\(((?:line|result\.line)\.lb)\)\)/g, 'Number($1)');
assert.equal(normalizeStrengthLabels(read('js/line-page-engine.js')), normalizeStrengthLabels(read(output + '/originals/js/line-page-engine.js')), 'Only exact strength labels may change in line-page engine');
assert.equal(read('js/affiliate-links.js').replaceAll('\r\n', '\n'), read(output + '/originals/js/affiliate-links.js').replaceAll('\r\n', '\n').replace('Number.isInteger(strength) ? String(strength) : String(Number(strength.toFixed(1)))', 'String(strength)'), 'Only the exact strength search label may change');
const oldAffiliates = original('data/reel-affiliates.json'), affiliates = json('data/reel-affiliates.json');
assert.deepEqual(affiliates.retailers, oldAffiliates.retailers);
assert.equal(affiliates.genericDisclosure, oldAffiliates.genericDisclosure);
for (const [id, value] of Object.entries(oldAffiliates.reels)) assert.deepEqual(affiliates.reels[id], value, id);

const all = node => [node, ...(node.childNodes || []).flatMap(all)];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join(' ');
const forbidden = /define the working scale|front drag inshore|\b(?:undefined|NaN)\b|TODO|TBD/i;
const knownPublic = new Set([...oldPages.pages.filter(row => row.verifiedLive === true).map(row => row.path),
  ...Object.values(original('data/line-page-imports.json').pages).map(row => new URL(row.url).pathname)]);
const draftedPaths = new Set([...newPages.map(row => row.path), ...pageManifest.newGuideIds.map(id => '/lines/p/' + products[id].slug)]);
const review = [];
for (const id of [...pageManifest.newGuideIds, ...pageManifest.existingGuideUpdates]) {
  const product = products[id], family = lineManifest.families.find(family => family.page_id === id);
  assert(product && family, id);
  const source = read('research/line-pages/' + id + '.json');
  const component = read('components/line-pages/' + id + '.html');
  assert(!forbidden.test(text(parseFragment(component))), id);
  assert(product.h1 && product.seoTitle && product.metaDescription && product.quickSummary, id);
  assert(fs.statSync(path.join(root, product.localImagePath)).size > 1000, id);
  assert.equal(product.lineType, family.type, id);
  assert.equal(product.brand, family.brand, id);
  assert.equal(product.model, family.model, id);
  const eligible = lines.filter(line => line.brand === product.brand && line.model === product.model && line.type === product.lineType && !(product.excludedLineIds || []).includes(line.id));
  assert.deepEqual(eligible.map(line => line.id).sort(), [...family.line_ids].sort(), id);
  assert(eligible.some(line => line.id === product.defaultLineId), id);
  if (eligible.some(line => line.construction === 'hollow-core')) assert.equal(product.defaultSpoolYards, null, id);
  for (const node of all(parseFragment(component)).filter(node => node.tagName === 'a')) {
    const href = attr(node, 'href');
    if (!href || href.startsWith('#')) continue;
    const url = new URL(href, 'https://www.reelcalc.com');
    if (url.hostname === 'www.reelcalc.com' && /\/(?:reel-pages|lines)\/p\//.test(url.pathname)) {
      if (url.pathname === '/lines/p/' + product.slug) continue;
      assert(knownPublic.has(url.pathname), id + ': unverified related guide ' + url.pathname);
      assert(!draftedPaths.has(url.pathname), id + ': related guide is not public ' + url.pathname);
    }
  }
  review.push({id, sourcePackSha256: hash(source), componentSha256: hash(component), exactRows: eligible.length, passed: true});
}
for (const page of newPages) {
  const markup = read('generated' + page.path + '-squarespace.html');
  assert(!forbidden.test(text(parseFragment(markup))), page.path);
  const reel = reels.find(reel => reel.id === page.reelId);
  assert(reel && reel.sku && reel.source_url, page.path);
  assert(page.imageUrl && page.imageAlt && page.imageSourcePage, page.path);
}
const report = {date: '2026-12-10', passed: true, reelGuides: newPages.length, newReels: newReels.length,
  lineFamilies: lineManifest.families.length, lineGuides: pageManifest.newGuideIds.length,
  existingGuideUpdates: pageManifest.existingGuideUpdates, newLineStrengths: newIds.size,
  publishedReelGuidesUnchanged: oldPages.pages.length, publishedLineGuideListUnchanged: release.publishedProducts.length,
  heldProductsExcluded: true, formulasTrackingAndSafeguardsUnchanged: true, pageReviews: review};
fs.writeFileSync(path.join(root, output, 'static-checks.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({...report, pageReviews: review.map(row => ({id: row.id, exactRows: row.exactRows}))}, null, 2));
