import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { buildGoldLinePage } from './line-page-gold-template.mjs';

const require = createRequire(new URL('./line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
const nodes = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => nodes(child, predicate))];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const byId = (node, id) => nodes(node, n => attr(n, 'id') === id)[0];
const packageLabel = pack => pack.meters ? `${pack.meters} m (about ${pack.yards} yd)` : `${pack.yards} yd`;
function inner(node, markup) {
  assert(node, 'Required hollow-core template element missing');
  node.childNodes = html.parseFragment(markup).childNodes;
  node.childNodes.forEach(child => { child.parentNode = node; });
}
function append(node, markup) {
  for (const child of html.parseFragment(markup).childNodes) {
    child.parentNode = node;
    node.childNodes.push(child);
  }
}

export function hollowCorePackageSearches(records) {
  const context = vm.createContext({ window: {}, URL });
  vm.runInContext(fs.readFileSync(new URL('../js/affiliate-links.js', import.meta.url), 'utf8'), context);
  const affiliateData = JSON.parse(fs.readFileSync(new URL('../data/reel-affiliates.json', import.meta.url), 'utf8'));
  // Packages are evidence-backed searches, never exact retailer listings or quantity recommendations.
  const searchOnly = { ...affiliateData, lines: {}, lineProducts: {} };
  return records.flatMap(line => line.retail_packages.map(pack => {
    const offer = context.window.ReelCalcAffiliateLinks.buildRecommendedLineOffer({ affiliateData: searchOnly, line, spoolYards: pack.yards });
    assert(offer?.matchType === 'generic_search', `Expected an honest package search for ${line.id}`);
    const retailer = searchOnly.retailers[offer.retailerId];
    const url = new URL(offer.url), search = new URL(retailer.searchUrl);
    assert.equal(url.origin + url.pathname, search.origin + search.pathname);
    assert.equal(url.searchParams.get(retailer.searchQueryParameter || 'q'), offer.query);
    return { lineId: line.id, lb: line.lb, package: pack, label: offer.label, url: offer.url, query: offer.query,
      retailerName: offer.retailerName, matchType: offer.matchType, disclosure: offer.disclosure,
      reminder: offer.reminder, automaticQuantityRecommendation: false,
      intent: 'Search this explicitly verified package configuration, not a calculated purchase quantity.' };
  }));
}

export function validateHollowCorePage(id, product, records) {
  assert.equal(product.offshore?.familyId, id, 'Hollow-core family identity changed');
  assert.notEqual(product.offshore.draftOnly, true, 'Draft configuration is not a production page');
  assert.equal(product.defaultSpoolYards, null, 'A hollow-core package requires explicit user selection');
  assert.equal(product.defaultReelType, 'conventional');
  assert.equal(product.offshore.automaticBulkQuantity, false);
  assert.deepEqual(records.map(row => row.id), product.offshore.verifiedLineIds, 'New strengths require source review before appearing on this page');
  assert(records.some(row => row.id === product.defaultLineId));
  for (const row of records) {
    assert.equal(row.construction, 'hollow-core');
    assert.equal(row.role, 'mainline');
    assert(row.retail_spools_verified && row.retail_packages?.length);
    const raw = row.published_diameter;
    assert(raw && (raw.inches || raw.millimeters), `Missing printed diameter: ${row.id}`);
    if (raw.inches != null) assert.equal(Number(raw.inches), row.dia_in);
    if (raw.millimeters != null) assert.equal(Number(raw.millimeters), row.dia_mm);
    assert(row.retail_packages.every(pack => pack.source_url && row.spool_sizes_yd.includes(pack.yards)));
  }
}

export function buildHollowCoreLinePage(id, product, records, helpers) {
  validateHollowCorePage(id, product, records);
  const { escapeHtml: e } = helpers;
  const doc = html.parse(buildGoldLinePage(id, product, records, helpers));
  const main = nodes(doc, n => attr(n, 'data-reelcalc-line-page') !== undefined)[0];
  main.attrs.find(a => a.name === 'class').value += ' rc-hollow-core';
  const head = nodes(doc, n => n.tagName === 'head')[0];
  for (const [property, value] of Object.entries({ 'og:title': product.seoTitle, 'og:description': product.metaDescription,
    'og:image': new URL(product.localImagePath, 'https://stefanellit.github.io/reelcalc-wizard/').href })) {
    append(head, `<meta property="${property}" content="${e(value)}">`);
  }
  const chart = byId(doc, 'diameter-chart');
  for (const tr of nodes(chart, n => attr(n, 'data-chart-line') !== undefined)) {
    const row = records.find(r => r.id === attr(tr, 'data-chart-line'));
    const cells = tr.childNodes.filter(n => n.tagName === 'td');
    inner(cells[0], e(row.published_diameter.inches ?? `${row.dia_in} (converted)`));
    inner(cells[1], e(row.published_diameter.millimeters ?? `${row.dia_mm} (converted)`));
    const colors = [...new Set(row.retail_packages.map(pack => pack.color).filter(Boolean))];
    const lengths = row.spool_sizes_yd.map(yards => packageLabel(row.retail_packages.find(pack => pack.yards === yards))).join(', ');
    inner(cells[2], e(lengths + (colors.length === 1 ? ' / ' + colors[0] : '')));
  }
  inner(nodes(nodes(chart, n => n.tagName === 'thead')[0], n => n.tagName === 'th')[3], 'Verified packages');
  const offshore = product.offshore;
  inner(nodes(main, n => attr(n, 'class') === 'rc-strength-next')[0], `<h3>Conventional reel guides</h3>
    <p>Exact-model references, not validated line pairings or filled-spool tests.</p>
    <ul>${offshore.relatedReels.map(reel => `<li><a href="${e(reel.url)}">${e(reel.label)}</a></li>`).join('')}</ul>
    <p><a href="${e(offshore.article.url)}">${e(offshore.article.label)}</a></p>
    <a class="rc-inline-link" id="rcStrengthWizard" href="https://www.reelcalc.com/reelcalc-wizard">Open Setup Wizard</a>`);
  if (!product.exampleSetups.length) byId(doc, 'rcExamples').parentNode.parentNode.attrs.push({ name: 'hidden', value: '' });
  append(nodes(main, n => attr(n, 'class') === 'rc-page-nav')[0], '<a href="#verified-packages">Verified packages</a>');
  const searches = hollowCorePackageSearches(records);
  const manufacturer = (row, pack) => new URL(row.product_source_url).hostname.replace(/^www\./, '') === new URL(pack.source_url).hostname.replace(/^www\./, '');
  append(main, `<section class="rc-section" id="verified-packages" aria-labelledby="packages-title"><div class="rc-line-inner">
    <h2 id="packages-title">Verified packages by strength</h2>
    <p>Reviewed package configurations, not retailer inventory or a required purchase quantity. Confirm construction, strength, color and length at the destination. Searches may show other products.</p>
    <p class="rc-editorial-note">${e([...new Set(searches.map(item => item.disclosure))].join(' '))}</p>
    ${records.map(row => `<details class="rc-package-group"><summary>${e(row.lb)} lb: ${e(row.spool_sizes_yd.map(yards => packageLabel(row.retail_packages.find(pack => pack.yards === yards))).join(', '))}</summary><ul>
      ${searches.filter(item => item.lineId === row.id).map(item => `<li><strong>${e(packageLabel(item.package))}${item.package.color ? ' / ' + e(item.package.color) : ''}</strong>${item.package.sku ? ` (${manufacturer(row, item.package) ? 'manufacturer' : 'source'} SKU ${e(item.package.sku)})` : ''}<br>
        <a href="${e(item.package.source_url)}" target="_blank" rel="noopener noreferrer">${manufacturer(row, item.package) ? 'Manufacturer package source' : 'Package verification source'}</a> |
        <a href="${e(item.url)}" target="_blank" rel="sponsored noopener noreferrer" aria-label="${e(item.label)}">Search ${e(item.retailerName)}: ${e(row.lb)} lb, ${e(packageLabel(item.package))}</a></li>`).join('')}
    </ul></details>`).join('')}
    </div></section>`);
  return html.serialize(doc);
}
