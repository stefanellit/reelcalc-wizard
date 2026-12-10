import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { buildGoldLinePage } from '../line-page-gold-template.mjs';
import { root, directory, output, read, json, hash, protectedFiles } from './common.mjs';
import { batch, article, families, familyFor, validateRow, manufacturerUrl, packageLabel, relatedReels, createProduct } from './page-content.mjs';

const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
export const pageDirectory = `${output}/pages`;
const reviewPath = `${directory}/page-review.json`;
const acceptedStatuses = new Set(['verified', 'verified-draft-not-published', 'verified-for-draft', 'verified-manufacturer']);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nodes = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => nodes(child, predicate))];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const byId = (node, id) => nodes(node, n => attr(n, 'id') === id)[0];
const textOf = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textOf).join('');
const stable = value => JSON.stringify(value, (_, v) => v && !Array.isArray(v) && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
function setAttr(node, name, value) {
  const old = node.attrs.find(a => a.name === name);
  if (old) old.value = String(value);
  else node.attrs.push({ name, value: String(value) });
}
function remove(node) {
  if (node?.parentNode) node.parentNode.childNodes = node.parentNode.childNodes.filter(n => n !== node);
}
function inner(node, markup) {
  assert(node, 'Expected native template node missing');
  node.childNodes = html.parseFragment(markup).childNodes;
  node.childNodes.forEach(child => { child.parentNode = node; });
}
function append(node, markup) {
  const fragment = html.parseFragment(markup);
  for (const child of fragment.childNodes) { child.parentNode = node; node.childNodes.push(child); }
}
function writeScoped(file, value) {
  const destination = path.resolve(root, file);
  const allowed = path.resolve(root, pageDirectory) + path.sep;
  assert(destination.startsWith(allowed) || destination === path.resolve(root, reviewPath), 'Write outside owned page scope');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
}
function projection(row) {
  return { ...Object.fromEntries(['id', 'brand', 'model', 'type', 'lb', 'dia_in', 'dia_mm', 'diameter_basis', 'published_diameter',
    'diameter_source', 'construction', 'strands', 'role', 'source_scope_label', 'spool_sizes_yd', 'retail_packages',
    'retail_spools_verified', 'product_source_url', 'diameter_source_url', 'recommendation_eligible']
    .map(key => [key, row[key]])), calibrationOptOut: row.calibration_eligible === false || row.reference_calibration_eligible === false };
}

// Raw captures are deliberately not promoted to reviewed rows by field-name guessing.
export function reviewedEnvelopes(document) {
  if (!document || typeof document !== 'object') return [];
  const accepted = acceptedStatuses.has(document.status) || document.verified === true;
  const rows = document.verifiedRows || document.rows;
  const own = accepted && Array.isArray(rows) ? [{ rows: rows.filter(row => row && row.verified !== false && (!row.status || acceptedStatuses.has(row.status))),
    metadata: document.pageMetadata || {}, checkedAt: document.checkedAt || document.research_date }] : [];
  const children = Array.isArray(document.families) ? document.families : Object.values(document.families || {});
  return [...own, ...children.flatMap(reviewedEnvelopes)];
}

function researchInputs() {
  const files = [`${directory}/verified-cortland-c16.json`];
  const assigned = path.join(root, directory, 'assigned');
  if (fs.existsSync(assigned)) files.push(...fs.readdirSync(assigned).filter(name => name.endsWith('.json')).sort().map(name => `${directory}/assigned/${name}`));
  return files.filter(file => fs.existsSync(path.join(root, file))).map(file => {
    const content = read(file);
    try { return { file, sha256: hash(content), document: JSON.parse(content) }; }
    catch (error) { return { file, sha256: hash(content), document: null, readError: error.message }; }
  });
}

// Join the research team's admitted format to parent-normalized catalog rows;
// this builder does not become a second catalog importer.
function admittedCatalogEnvelopes(input, catalog) {
  const report = input.document;
  if (report?.schema_version !== 1 || report.assignment !== 'B' || !Array.isArray(report.admitted_rows)) return [];
  return report.products.flatMap(product => {
    const rows = catalog.filter(row => row.evidence_review?.file === input.file && row.product_source_url === product.manufacturer_product_url);
    if (!rows.length) return [];
    const errors = [];
    for (const row of rows) {
      try {
        const proof = report.admitted_rows.find(item => item.row_id === row.evidence_review.row_id && item.status === 'admitted');
        assert(proof, 'Catalog row lacks admitted research: ' + row.id);
        assert.equal(proof.brand, row.brand);
        assert.equal(proof.lb, row.lb);
        assert.equal(proof.carriers, row.strands);
        assert.equal(proof.diameter.dia_in, row.dia_in);
        assert.equal(proof.diameter.dia_mm, row.dia_mm);
        assert.deepEqual({ inches: proof.diameter.inch_printed, millimeters: proof.diameter.mm_printed }, row.published_diameter);
        assert.equal(proof.manufacturer_product_url, row.product_source_url);
        assert(proof.diameter_evidence.some(source => source.source_url === row.diameter_source_url));
        const packages = proof.retail_packages.map(pack => {
          assert(pack.status === 'admitted' && pack.lb === row.lb && pack.length_unit === 'yd', 'Package not admitted for this strength/unit');
          return { yards: pack.length_value, color: pack.color_printed, sku: pack.sku, variant_id: pack.variant_id, source_url: pack.retail_variant_url, published_length: pack.length_printed };
        });
        assert.equal(stable(packages), stable(row.retail_packages), 'Catalog/research package disagreement: ' + row.id);
      } catch (error) { errors.push(error.message); }
    }
    const heldRows = (report.held_rows || []).filter(row => row.manufacturer_product_url === product.manufacturer_product_url)
      .map(row => ({ lb: row.lb, reason: row.hold_reason, rowId: row.row_id }));
    return [{ rows, file: input.file, checkedAt: report.research_date, validationErrors: errors,
      metadata: { manufacturerAssets: [product.diameter_chart_manufacturer_url].filter(Boolean), heldRows,
        scopeNotes: [product.diameter_color_scope_note, product.metered_color_scope_note].filter(Boolean),
        image: { url: product.image_manufacturer_url, sourceUrl: product.manufacturer_product_url,
          alt: `${product.brand} ${product.name_printed} manufacturer product photograph`, scope: product.image_scope,
          evidenceFile: input.file, evidenceSha256: input.sha256 } } }];
  });
}

function otherCatalogEnvelopes(input, catalog) {
  const report = input.document;
  const isA = report?.schema_version === 1 && report.status === 'verified-research-only-not-published' && Array.isArray(report.rows);
  const isC = report?.schema_version === 1 && /^C - Diamond/.test(report.assignment || '') && Array.isArray(report.admitted_rows);
  if (!isA && !isC) return [];
  const proofs = (isA ? report.rows : report.admitted_rows).filter(row => row.status === 'admitted' && familyFor(row));
  return families.flatMap(family => {
    const familyProofs = proofs.filter(row => familyFor(row)?.id === family.id);
    if (!familyProofs.length) return [];
    const rows = catalog.filter(row => familyFor(row)?.id === family.id && row.evidence_review?.file === input.file);
    const errors = [], packageSourceUrls = [];
    const packageProjection = pack => ({ yards: pack.yards, color: pack.color, sku: pack.sku || null,
      variant_id: pack.variant_id == null ? null : String(pack.variant_id), source_url: pack.source_url });
    const sortedPackages = packages => packages.map(packageProjection).sort((a, b) => stable(a).localeCompare(stable(b)));
    for (const row of rows) {
      try {
        const proof = familyProofs.find(p => (p.row_id || p.id) === row.evidence_review.row_id);
        assert(proof, 'No admitted research reference for ' + row.id);
        assert.equal(row.lb, proof.lb);
        const raw = isA ? proof.published_diameter : { inches: proof.diameter.dia_in_printed, millimeters: proof.diameter.dia_mm_printed };
        assert.deepEqual(row.published_diameter, raw, 'Raw printed diameter changed');
        assert.equal(row.dia_in, isA ? proof.dia_in : proof.diameter.dia_in);
        assert.equal(row.dia_mm, isA ? proof.dia_mm : proof.diameter.dia_mm);
        if (isA) assert.equal(row.strands ?? null, proof.strands ?? null, 'Unverified carrier count');
        const packages = isA ? proof.retail_packages : proof.retail_packages.map(pack => {
          assert.equal(pack.lb, row.lb);
          assert.equal(pack.length_unit, 'yd');
          return { yards: pack.length_value, color: pack.color_printed, sku: pack.sku, variant_id: pack.variant_id, source_url: pack.url };
        });
        assert.equal(stable(sortedPackages(row.retail_packages)), stable(sortedPackages(packages)), 'Catalog/research package disagreement: ' + row.id);
        packageSourceUrls.push(...packages.map(pack => pack.source_url));
      } catch (error) { errors.push(error.message); }
    }
    const first = familyProofs[0];
    const sourceUrl = isA ? first.source_urls.find(url => manufacturerUrl(url, family)) : first.manufacturer_url;
    const heldRows = (report.held_rows || []).filter(row => familyFor(row)?.id === family.id)
      .map(row => ({ lb: row.lb, rowId: row.row_id || row.id, reason: row.hold_reason || row.reason || (row.hold_reasons || []).join('; ') || 'Unresolved evidence; do not admit.' }));
    return [{ familyId: family.id, rows, file: input.file, checkedAt: report.checkedAt || report.research_date,
      validationErrors: errors, metadata: { heldRows, packageSourceUrls: [...new Set(packageSourceUrls)],
        image: { url: first.image_manufacturer_url || first.manufacturer_image_url, sourceUrl,
          alt: `${family.name} manufacturer product photograph`, evidenceFile: input.file, evidenceSha256: input.sha256 } } }];
  });
}

function imageFor(family, evidence) {
  const supplied = evidence.map(item => item.metadata.image).filter(Boolean);
  if (family.id === 'cortland-c16') {
    const sourceFile = `${directory}/sources/cortland-white.json`;
    const source = json(sourceFile).product;
    assert(source.title === 'C16 Super Braid - White', 'C16 image source identity changed');
    supplied.push({ url: source.image.src, alt: source.image.alt.trim(), sourceUrl: 'https://www.cortlandline.com/products/c-16-super-braid-white',
      evidenceFile: sourceFile, evidenceSha256: hash(read(sourceFile)), manufacturerProductId: String(source.id) });
  }
  return supplied.find(image => {
    try { const url = new URL(image.url); return url.protocol === 'https:' && !url.username && !url.password && image.alt && manufacturerUrl(image.sourceUrl, family); }
    catch { return false; }
  });
}

function affiliateHelper() {
  const context = vm.createContext({ window: {}, URL });
  vm.runInContext(read('js/affiliate-links.js'), context, { filename: 'js/affiliate-links.js' });
  return context.window.ReelCalcAffiliateLinks;
}
export function packageSearches(rows, affiliateData) {
  const helper = affiliateHelper();
  // Reuse the approved search/tag builder, but never inherit exact retailer mappings.
  const searchOnly = { ...affiliateData, lines: {}, lineProducts: {} };
  return rows.flatMap(line => line.retail_packages.map(pack => {
    const offer = helper.buildRecommendedLineOffer({ affiliateData: searchOnly, line, spoolYards: pack.yards });
    assert(offer && offer.matchType === 'generic_search', `No honest search offer for ${line.id}/${pack.yards}`);
    const retailer = searchOnly.retailers[offer.retailerId];
    const url = new URL(offer.url);
    assert(url.origin === new URL(retailer.searchUrl).origin && url.pathname === new URL(retailer.searchUrl).pathname, 'Unexpected non-search destination');
    assert(url.searchParams.get(retailer.searchQueryParameter || 'q') === offer.query, 'Search query changed');
    return { lineId: line.id, lb: line.lb, package: pack, label: offer.label, url: offer.url, query: offer.query,
      retailerName: offer.retailerName, matchType: offer.matchType, disclosure: offer.disclosure, reminder: offer.reminder,
      automaticQuantityRecommendation: false, intent: 'Search this explicitly verified package configuration, not a calculated purchase quantity.' };
  }));
}

function packageMarkup(rows, searches) {
  const disclosure = [...new Set(searches.map(item => item.disclosure))].join(' ');
  return `<section class="rc-section" id="verified-packages" aria-labelledby="packages-title"><div class="rc-line-inner">
    <h2 id="packages-title">Verified packages by strength</h2><p>Reviewed package configurations, not retailer inventory or a required purchase quantity. Confirm construction, strength, color and length at the destination. Searches may show other products.</p>
    <p class="rc-editorial-note">${escape(disclosure)}</p>
    ${rows.map(row => `<details class="rc-package-group"><summary>${escape(row.lb)} lb: ${escape(row.spool_sizes_yd.map(yards => packageLabel(row.retail_packages.find(pack => pack.yards === yards))).join(', '))}</summary><ul>
      ${searches.filter(item => item.lineId === row.id).map(item => `<li><strong>${escape(packageLabel(item.package))}${item.package.color ? ' / ' + escape(item.package.color) : ''}</strong>${item.package.sku ? ` (${manufacturerUrl(item.package.source_url, familyFor(row)) ? 'manufacturer' : 'source'} SKU ${escape(item.package.sku)})` : ''}<br>
        <a href="${escape(item.package.source_url)}" target="_blank" rel="noopener noreferrer">${manufacturerUrl(item.package.source_url, familyFor(row)) ? 'Manufacturer package source' : 'Package verification source'}</a> |
        <a href="${escape(item.url)}" target="_blank" rel="sponsored noopener noreferrer" aria-label="${escape(item.label)}">Search ${escape(item.retailerName)}: ${escape(row.lb)} lb, ${escape(packageLabel(item.package))}</a></li>`).join('')}
    </ul></details>`).join('')}
  </div></section>`;
}

function reelMarkup(product) {
  return `<h3>Conventional reel guides</h3><p>Exact-model references, not validated line pairings or filled-spool tests.</p><ul>${product.offshore.relatedReels.map(reel => `<li><a href="${escape(reel.url)}">${escape(reel.label)}</a></li>`).join('')}</ul><p><a href="${article.url}">${escape(article.label)}</a></p>`;
}

export function renderPage(id, product, rows, searches, native = false) {
  const doc = html.parse(buildGoldLinePage(id, product, rows, {
    escapeHtml: escape,
    jsonLd: p => JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: p.seoTitle, description: p.metaDescription }).replaceAll('<', '\\u003c'),
    sourceItems: p => p.sources.map(source => `<li><a href="${escape(source.url)}" target="_blank" rel="noopener noreferrer">${escape(source.label)}</a><small>${escape(source.note)}</small></li>`).join(''),
    faqs: p => p.faqs.map(faq => `<details><summary>${escape(faq.question)}</summary><p>${escape(faq.answer)}</p></details>`).join('')
  }));
  const head = nodes(doc, n => n.tagName === 'head')[0];
  const main = nodes(doc, n => attr(n, 'data-reelcalc-line-page') !== undefined)[0];
  setAttr(main, 'data-asset-base', '/');
  setAttr(main, 'data-offshore-preview', native ? 'native' : 'static');
  for (const link of nodes(head, n => n.tagName === 'link')) {
    if (attr(link, 'rel') === 'canonical') remove(link);
    else if (attr(link, 'rel') === 'stylesheet') setAttr(link, 'href', './' + path.basename(attr(link, 'href')));
  }
  append(head, '<meta name="robots" content="noindex,nofollow"><style>.rc-package-group{padding:14px 0;border-bottom:1px solid var(--rc-border)}.rc-package-group summary{cursor:pointer;font-weight:700}.rc-package-group li{margin:14px 0;overflow-wrap:anywhere}.rc-offline-note{font-size:14px;padding:12px 0;border-bottom:1px solid var(--rc-border)}.rc-line-gold .rc-table td,.rc-line-gold .rc-table th{overflow-wrap:anywhere}@media(max-width:480px){.rc-line-gold .rc-table td,.rc-line-gold .rc-table th{padding:9px 6px}}</style>');
  for (const [property, value] of Object.entries({ 'og:title': product.seoTitle, 'og:description': product.metaDescription, 'og:image': product.imageUrl })) append(head, `<meta property="${property}" content="${escape(value)}">`);
  const image = nodes(main, n => n.tagName === 'img')[0];
  setAttr(image, 'src', product.imageUrl);
  const headerInner = nodes(main, n => attr(n, 'class') === 'rc-line-inner')[0];
  const note = html.parseFragment('<p class="rc-offline-note">Offline review draft. Not published. Manufacturer images require a network connection.</p>').childNodes[0];
  note.parentNode = headerInner;
  headerInner.childNodes.unshift(note);
  const chart = byId(doc, 'diameter-chart');
  for (const tr of nodes(chart, n => attr(n, 'data-chart-line') !== undefined)) {
    const row = rows.find(r => r.id === attr(tr, 'data-chart-line'));
    const cells = (tr.childNodes || []).filter(n => n.tagName === 'td');
    inner(cells[0], escape(row.published_diameter.inches ?? `${row.dia_in} (converted)`));
    inner(cells[1], escape(row.published_diameter.millimeters ?? `${row.dia_mm} (converted)`));
    const colors = [...new Set(row.retail_packages.map(pack => pack.color).filter(Boolean))];
    const packages = row.spool_sizes_yd.map(yards => packageLabel(row.retail_packages.find(pack => pack.yards === yards))).join(', ');
    inner(cells[2], escape(packages + (colors.length === 1 ? ' / ' + colors[0] : '')));
    if (!native) inner(nodes(tr, n => n.tagName === 'th')[0], `${escape(row.lb)} lb`);
  }
  const headings = nodes(chart, n => n.tagName === 'thead')[0];
  const columns = nodes(headings, n => n.tagName === 'th');
  inner(columns[3], 'Verified packages');
  const sidebar = nodes(main, n => attr(n, 'class') === 'rc-strength-next')[0];
  inner(sidebar, reelMarkup(product) + (native ? '<a class="rc-inline-link" id="rcStrengthWizard" href="https://www.reelcalc.com/reelcalc-wizard">Open Setup Wizard</a>' : ''));
  append(main, packageMarkup(rows, searches));
  if (native && !product.exampleSetups.length) setAttr(byId(doc, 'rcExamples').parentNode.parentNode, 'hidden', '');
  for (const script of nodes(doc, n => n.tagName === 'script' && attr(n, 'src'))) {
    const name = path.basename(attr(script, 'src'));
    if (!native || name === 'analytics.js') remove(script);
    else setAttr(script, 'src', '/js/' + name);
  }
  if (!native) {
    inner(byId(doc, 'use-this-line'), `<div class="rc-line-inner"><h2 id="line-tool-title">Capacity, backing and topshot planning</h2><p>Use the exact listed diameter with the reel's published capacity reference. Hollow-core packing and tension can change actual fill; no measured capacity or automatic buying quantity is claimed.</p><p>The interactive calculator remains in the separate local native preview. Its shared warning, conventional selectors and package-selection behavior require runtime review before integration.</p><p><a href="${article.url}">${escape(article.label)}</a></p></div>`);
    remove(byId(doc, 'compare-lines'));
    remove(byId(doc, 'rcExamples')?.parentNode?.parentNode);
    const nav = nodes(main, n => attr(n, 'class') === 'rc-page-nav')[0];
    inner(nav, '<a href="#diameter-chart">Diameter chart</a><a href="#line-guide">Offshore setup</a><a href="#verified-packages">Verified packages</a><a href="#sources">Sources</a>');
    const back = nodes(main, n => n.tagName === 'a' && textOf(n) === 'Back to calculator')[0];
    if (back) inner(back, 'Back to capacity guidance');
  }
  return html.serialize(doc) + '\n';
}

export function buildPages() {
  const previousRegistry = `${pageDirectory}/preview-registry.json`;
  const previousProducts = fs.existsSync(path.join(root, previousRegistry)) ? json(previousRegistry).products || [] : [];
  const catalog = json('data/lines.json');
  const registry = json('data/line-page-products.json');
  const inputs = researchInputs();
  const envelopes = inputs.flatMap(input => [...reviewedEnvelopes(input.document).map(envelope => ({ ...envelope, file: input.file })),
    ...admittedCatalogEnvelopes(input, catalog), ...otherCatalogEnvelopes(input, catalog)]);
  const reels = relatedReels(json('data/reel-pages.json'));
  const products = {}, entries = [], admitted = [];
  const report = { batch, localOnly: true, publicationApproved: false, generatedAt: new Date().toISOString(),
    article, researchInputs: inputs.map(({ file, sha256, readError }) => ({ file, sha256, ...(readError ? { readError, ignored: true } : {}) })), families: [],
    readOnlyInputs: ['data/lines.json', 'data/line-page-products.json', 'data/reel-affiliates.json', 'data/reel-pages.json'],
    architecture: { template: 'scripts/line-page-gold-template.mjs', parser: 'existing publishing parse5', affiliateHelper: 'js/affiliate-links.js',
      nativeMount: 'data-reelcalc-line-page / data-product-id / data-asset-base', productionManifestsChanged: false },
    integrationBlockers: ['Approval required before any deployment or production registry/import/release changes.',
      'Parent/runtime worker must verify conventional selection, hollow mainline/backing, shared warning, and an unselected package on first load.',
      'defaultSpoolYards=null is intentional. A first UI option or estimate is not explicit user selection.',
      'Production builder currently requires a localImagePath/default spool and assumes metric retail_packages; review support before integrating these configs.',
      'No hollow-core packing calibration, physical spooling test, exact retailer listing or price is claimed.'], tests: {} };
  for (const family of families) {
    const evidence = envelopes.filter(envelope => envelope.familyId === family.id || envelope.rows.some(row => familyFor(row)?.id === family.id));
    const state = { id: family.id, status: 'held', reasons: [], verifiedLineIds: [], evidenceFiles: [...new Set(evidence.map(item => item.file))] };
    report.families.push(state);
    if (!evidence.length) { state.reasons.push('No explicit verified row envelope available. Raw captures and pending research do not authorize a page.'); continue; }
    try {
      const evidenceErrors = evidence.flatMap(item => item.validationErrors || []);
      assert(!evidenceErrors.length, evidenceErrors.join('; '));
      const manufacturerAssets = [...new Set(evidence.flatMap(item => item.metadata.manufacturerAssets || []))];
      const reviewedPackageSources = [...new Set(evidence.flatMap(item => item.metadata.packageSourceUrls || []))];
      const unique = new Map();
      for (const envelope of evidence) for (const candidate of envelope.rows.filter(row => familyFor(row)?.id === family.id)) {
        validateRow(candidate, family, manufacturerAssets, reviewedPackageSources);
        const duplicate = unique.get(candidate.id);
        assert(!duplicate || stable(projection(duplicate)) === stable(projection(candidate)), 'Conflicting verified evidence: ' + candidate.id);
        const existing = catalog.find(row => row.id === candidate.id);
        assert(!existing || stable(projection(existing)) === stable(projection(candidate)), 'Catalog/evidence conflict: ' + candidate.id);
        unique.set(candidate.id, existing || candidate);
      }
      const rows = [...unique.values()].sort((a, b) => a.lb - b.lb);
      assert(rows.length, 'Admitted research is available; waiting for parent-normalized catalog records with evidence_review references.');
      assert(new Set(rows.map(row => row.lb)).size === rows.length, 'Multiple records for a strength need separate scope review');
      const image = imageFor(family, evidence);
      assert(image, 'Verified rows found; manufacturer image URL/source/alt metadata still required');
      const product = createProduct(family, rows, image, catalog, reels);
      product.offshore.manufacturerAssets = manufacturerAssets;
      product.offshore.reviewedPackageSources = reviewedPackageSources;
      product.offshore.heldRows = evidence.flatMap(item => item.metadata.heldRows || []);
      for (const held of product.offshore.heldRows) product.chartNote += ` ${held.lb} lb is not included: ${held.reason}`;
      for (const note of new Set(evidence.flatMap(item => item.metadata.scopeNotes || []))) product.strengthGuide.push(note);
      product.offshore.rowEvidence = evidence.map(item => ({ file: item.file, checkedAt: item.checkedAt,
        sha256: inputs.find(input => input.file === item.file).sha256 }));
      const dates = [...new Set(evidence.map(item => item.checkedAt).filter(Boolean))];
      if (dates.length) product.sourceNote = `Evidence checked ${dates.join(', ')}. ` + product.sourceNote;
      const searches = packageSearches(rows, json('data/reel-affiliates.json'));
      assert(!registry.products[family.id], 'Draft product ID already exists in production registry');
      products[family.id] = product;
      admitted.push(...rows);
      entries.push({ id: family.id, product, rows, searches, staticHtml: renderPage(family.id, product, rows, searches), nativeHtml: renderPage(family.id, product, rows, searches, true) });
      Object.assign(state, { status: 'prepared-offline', verifiedLineIds: rows.map(row => row.id), verifiedPackages: searches.length,
        image, heldRows: product.offshore.heldRows, preview: `${pageDirectory}/${family.id}.html`, nativePreview: `${pageDirectory}/${family.id}.native.html`,
        absentFromCatalog: rows.filter(row => !catalog.some(r => r.id === row.id)).map(row => row.id), proposedCanonical: `https://www.reelcalc.com/lines/p/${product.slug}` });
    } catch (error) { state.reasons.push(error.message); }
  }
  const mergedLines = [...catalog, ...admitted.filter(row => !catalog.some(existing => existing.id === row.id))];
  const productOverlay = { ...registry, products: { ...registry.products, ...products } };
  const result = { products, entries, lines: mergedLines, productOverlay, report };
  // Remove only this generator's known artifacts if a previously admitted family
  // becomes held. A stale preview must not outlive its verification gate.
  for (const id of previousProducts.filter(id => families.some(family => family.id === id) && !products[id])) {
    for (const suffix of ['.html', '.native.html', '.json', '-1440.png', '-390.png', '-native-1440.png', '-native-390.png']) {
      const destination = path.resolve(root, pageDirectory, id + suffix);
      assert(destination.startsWith(path.resolve(root, pageDirectory) + path.sep));
      if (fs.existsSync(destination)) fs.unlinkSync(destination);
    }
  }
  for (const entry of entries) {
    writeScoped(`${pageDirectory}/${entry.id}.html`, entry.staticHtml);
    writeScoped(`${pageDirectory}/${entry.id}.native.html`, entry.nativeHtml);
    writeScoped(`${pageDirectory}/${entry.id}.json`, { productId: entry.id, product: entry.product, verifiedRows: entry.rows, affiliateSearches: entry.searches });
  }
  writeScoped(`${pageDirectory}/page-configs.json`, { version: 1, draftOnly: true, products });
  writeScoped(`${pageDirectory}/line-page-products.preview.json`, productOverlay);
  writeScoped(`${pageDirectory}/lines.preview.json`, mergedLines);
  writeScoped(`${pageDirectory}/preview-registry.json`, { localOnly: true, products: Object.keys(products),
    routes: { '/data/line-page-products.json': 'line-page-products.preview.json', '/data/lines.json': 'lines.preview.json' },
    note: 'Overlay for the loopback server only. Not a production release or import registry.' });
  for (const css of ['line-page.css', 'line-page-gold.css']) writeScoped(`${pageDirectory}/${css}`, read('css/' + css));
  writeScoped(`${pageDirectory}/INTEGRATION.md`, integrationNotes(report));
  writeScoped(reviewPath, report);
  return result;
}

function integrationNotes(report) {
  return `# Offline hollow-core page handoff

No deployment, push, merge, Squarespace edits, import generation or production release-pointer changes are performed.

## Run from the isolated checkout

\`node scripts/offshore-hollow-core/build-pages.mjs\`

\`node scripts/offshore-hollow-core/build-pages.mjs --test\`

\`node scripts/offshore-hollow-core/build-pages.mjs --test-browser\`

\`node scripts/offshore-hollow-core/build-pages.mjs --serve\` (binds only 127.0.0.1 on a free port; Ctrl+C stops it).

Static \`*.html\` previews open directly as local files. They use local copies of existing CSS and contain no active runtime/analytics scripts. The manufacturer photograph remains a remote URL; it needs a network connection. \`*.native.html\` uses the unchanged native template contract with the current shared runtime through the loopback server. Nothing is served to a production host. Rebuild after evidence/runtime changes; the server uses a fixed overlay snapshot.

The browser command asserts static content/layout and native mounting, then records runtime diagnostics in \`tests.browser\`. Its completion is not publication approval: inspect \`nativeIntegrationReady\` and each \`integrationIssues\` list. Full calculator behavior and initial-package gating belong to the runtime owner. If \`protectedInputHashes.changedDuringBuild\` is nonempty, another worker changed an input during the check; rerun against the settled snapshot.

## Runtime coordination

\`page-configs.json\` contains only reviewed draft products. \`line-page-products.preview.json\` is the cumulative registry snapshot needed by the runtime's normal \`data/line-page-products.json\` fetch. \`lines.preview.json\` includes admitted research rows absent from the isolated catalog without writing that catalog. The loopback server serves these two overlays, leaving all production manifests untouched. Native URLs are printed by --serve. No new release/import/guide-link registry is synthesized.

All products set \`defaultMode: capacity\`, \`defaultSpoolYards: null\`, \`defaultBackingLineId: null\`. Initial strength is only a UI state, not a recommendation. The runtime owner must retain an empty package choice until the user explicitly selects a verified package. Never infer bulk buying quantity from capacity or from the first option. Existing \`ReelCalcCore.hollowCoreWarning(line)\` and affiliate helper own runtime warning/purchase gating. Static package links call the approved helper with that exact verified package; they are explicitly searches, not exact listings, ASINs, inventory or suggested quantities.

## Admitting later families

Place reviewed JSON under \`research/offshore-hollow-core-2026-12-10/assigned/\`. Accepted envelopes have \`status: verified\` (also verified-draft-not-published, verified-for-draft, verified-manufacturer), \`rows\` or \`verifiedRows\`, and optional \`families\` containing envelopes. Raw product captures and pending/rejected rows are never auto-admitted. Each normalized row must include its existing catalog ID/brand/model/type, hollow-core construction, mainline role, manufacturer source URLs, numeric inch/mm diameter, explicit supported diameter basis, raw \`published_diameter\` strings, strength-specific \`retail_packages\` with manufacturer \`source_url\`, verified spool flag, and both specialist eligibility opt-outs. A catalog/evidence mismatch holds the family instead of overwriting either source.

For families other than the initial C16, include \`pageMetadata.image\` with \`url\`, \`alt\`, \`sourceUrl\` and preferably \`evidenceFile\`/\`evidenceSha256\`. The sourceUrl must be the actual manufacturer page; do not invent an image or infer its identity from a generic CDN URL. A manufacturer-hosted chart on a CDN also needs its exact URL in \`pageMetadata.manufacturerAssets\`; the CDN hostname alone is not evidence. C16 uses its already-saved manufacturer product JSON. The current parent opt-out is \`calibration_eligible: false\`; legacy \`reference_calibration_eligible: false\` evidence is accepted as the same policy without editing either input. Conflicting strengths/scopes stay held for explicit review. The six family identity definitions are in \`page-content.mjs\`; no unverified specifications are embedded there.

The completed assignment-B \`assigned/cortland-fins.json\` format is also supported. Its \`admitted_rows\` are joined by \`evidence_review.file\` and \`row_id\` to the parent's already-normalized catalog records. Diameters, raw strings, carrier counts and every exact package are cross-checked. Report product metadata supplies image and manufacturer chart URLs. The C12 200 lb hold is preserved; all FINS color variants remain separate even when their yardages match. This builder does not run \`admit-lines.mjs\` or write catalog records.

The final assignment-A \`assigned/seaguar-tufline.json\` and assignment-C \`assigned/diamond-additional.json\` formats are joined to normalized catalog rows in the same way. Only the required six families are enabled. Seaguar 200 lb and held Diamond strengths remain excluded. Diamond retailer package sources are verification references, never exact affiliate offers or stock claims. The original 54-row catalog may contain three additional admitted families; those are preserved in the local overlay, not silently given pages here.

## Integration after separate approval

1. Review \`research/offshore-hollow-core-2026-12-10/page-review.json\`, evidence rows, the actual photograph, raw chart and package matrix. Confirm any new rows with the parent data owner.
2. Have the runtime owner verify conventional reels, hollow mainline/backing, shared warning, empty package selection and honest exact-user-package searches using the loopback overlay. Review normal catalog/manual workflows too. Do not replace the shared engine with a page-specific calculator.
3. The isolated shared template and runtime now support evidence-backed remote images, unselected hollow-core packages, yard-based package labels and a conventional default. Add the separately approved product configs through the native build workflow only after review. The offline renderer preserves raw printed chart precision and adds exact-package evidence without writing production manifests.
4. Rebuild native/hosted components and run the established source, calculator, affiliate, accessibility and desktop/mobile checks. Review proposed SEO and canonical paths. Previews carry noindex/nofollow and omit a draft production canonical.
5. Only with explicit publication approval may the parent update shared products, release/import/guide-link files or Squarespace. This tool does none of those actions.

## Link evidence and limits

The December 7 article was opened from the live blog index on ${article.checkedAt}: ${article.url}. Related conventional reel links use exact entries marked \`verifiedLive: true\` in \`data/reel-pages.json\`; fresh web-tool access to those three detail URLs was unavailable, so no fresh HTTP check is claimed. No numeric capacity examples or automatic quantity recommendations are authored.

## Current state

${report.families.map(f => `- ${f.id}: ${f.status}${f.reasons.length ? ' (' + f.reasons.join('; ') + ')' : ' (' + f.verifiedLineIds.length + ' strengths)'}`).join('\n')}
`;
}

export async function startPreview(result) {
  const outputs = new Map();
  outputs.set('/', {type: 'text/html', body: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>ReelCalc Hollow-Core Drafts</title><style>body{font:17px/1.6 system-ui,sans-serif;color:#202723;max-width:900px;margin:0 auto;padding:32px 20px}h1{font-size:30px}a{color:#165f48}li{padding:12px 0}small{display:block;color:#535c56}</style><h1>ReelCalc Hollow-Core Drafts</h1><p>Isolated previews. Nothing has been published. Capacity figures remain estimates.</p><ul>${result.entries.map(entry => `<li><a href="/${entry.id}.native.html">${escape(entry.product.h1)}</a><small>${entry.rows.length} verified strengths; ${entry.searches.length} color/strength/package combinations</small></li>`).join('')}</ul><p>Each preview uses the shared calculator and verified draft catalog. Retailer links are searches, not guaranteed product matches.</p></html>`});
  for (const entry of result.entries) {
    outputs.set('/' + entry.id + '.html', { type: 'text/html', body: entry.staticHtml });
    outputs.set('/' + entry.id + '.native.html', { type: 'text/html', body: entry.nativeHtml });
  }
  for (const css of ['line-page.css', 'line-page-gold.css']) outputs.set('/' + css, { type: 'text/css', body: read('css/' + css) });
  outputs.set('/data/line-page-products.json', { type: 'application/json', body: JSON.stringify(result.productOverlay) });
  outputs.set('/data/lines.json', { type: 'application/json', body: JSON.stringify(result.lines) });
  const server = http.createServer((req, res) => {
    const respond = (status, body, type = 'text/plain') => {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'" });
      res.end(body);
    };
    if (!['GET', 'HEAD'].includes(req.method)) return respond(405, 'Read-only preview');
    if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host || '')) return respond(403, 'Loopback host required');
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch { return respond(400, 'Invalid path'); }
    const selected = outputs.get(pathname);
    if (selected) return respond(200, req.method === 'HEAD' ? '' : selected.body, selected.type);
    // Only public runtime assets are readable; never expose the checkout or research root.
    if (!/^\/(?:js|css|data)\/[a-zA-Z0-9_./-]+\.(?:js|css|json)$/.test(pathname) || pathname.split('/').includes('..')) return respond(404, 'Not a preview asset');
    if (/\/(?:line-page-release|line-page-imports)\.json$/.test(pathname)) return respond(404, 'Production release routes are not used by this preview');
    const file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return respond(404, 'Missing preview asset');
    const type = file.endsWith('.json') ? 'application/json' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    respond(200, req.method === 'HEAD' ? '' : fs.readFileSync(file), type);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function selfTest(result) {
  const checks = [];
  assert.equal(reviewedEnvelopes({ status: 'pending', rows: [{}] }).length, 0);
  assert.equal(reviewedEnvelopes({ product: { variants: [{}] } }).length, 0);
  checks.push('Pending and raw manufacturer captures are not admitted');
  const c16 = result.entries.find(entry => entry.id === 'cortland-c16');
  assert(c16, 'Initial verified C16 page must build');
  assert.equal(c16.rows.length, 7);
  assert.deepEqual(c16.rows.find(row => row.lb === 200).spool_sizes_yd, [600, 1200, 2500]);
  assert.deepEqual(c16.rows.find(row => row.lb === 300).spool_sizes_yd, [2400]);
  assert.equal(c16.searches.length, 24);
  checks.push('C16 has seven strengths and 24 strength-specific packages');
  const c12 = result.entries.find(entry => entry.id === 'cortland-c12');
  const fins = result.entries.find(entry => entry.id === 'fins-hollow-core');
  if (c12) {
    assert.equal(c12.rows.length, 4);
    assert.equal(c12.searches.length, 16);
    assert(!c12.rows.some(row => row.lb === 200));
    assert(c12.product.chartNote.includes('200 lb is not included'));
    checks.push('C12 has four strengths and 16 packages; conflicted 200 lb remains held');
  }
  if (fins) {
    assert.equal(fins.rows.length, 8);
    assert.equal(fins.searches.length, 138);
    assert.equal(new Set(fins.searches.map(item => item.package.variant_id)).size, 138);
    for (const color of ['Yellow', 'White', 'Metered']) assert.equal(fins.searches.filter(item => item.package.color === color).length, 46);
    assert(fins.rows.every(row => new Set(row.spool_sizes_yd).size === row.spool_sizes_yd.length));
    checks.push('FINS retains 138 distinct manufacturer variants, 46 per color, without duplicating chart yardages');
  }
  const threadlock = result.entries.find(entry => entry.id === 'seaguar-threadlock');
  if (threadlock) {
    assert.equal(threadlock.rows.length, 5);
    assert.equal(threadlock.searches.length, 20);
    assert(!threadlock.rows.some(row => row.lb === 200));
    assert.equal(threadlock.rows[0].published_diameter.millimeters, '.370');
    checks.push('Threadlock preserves its printed pair and excludes held 200 lb');
  }
  const diamond = result.entries.find(entry => entry.id === 'diamond-generation-3-hollow-core');
  if (diamond) {
    assert.equal(diamond.rows.length, 8);
    assert.equal(diamond.searches.length, 62);
    assert.equal(diamond.rows[0].published_diameter.inches, '0.0110');
    assert(!diamond.rows.some(row => row.lb >= 500));
    checks.push('Diamond retains four-decimal printed inches and retailer-source attribution; 500/800 lb held');
  }
  const tuf = result.entries.find(entry => entry.id === 'tuf-line-guides-choice-hollow');
  if (tuf) {
    assert.equal(tuf.rows.length, 5);
    assert.equal(tuf.searches.length, 5);
    assert(tuf.product.construction.includes('carrier count not verified'));
    assert.deepEqual(tuf.rows.find(row => row.lb === 150).spool_sizes_yd, [300]);
    checks.push('TUF-Line retains strength-specific US packages without an invented carrier count');
  }
  for (const entry of result.entries) {
    assert.equal(entry.product.defaultSpoolYards, null);
    assert.equal(entry.product.defaultBackingLineId, null);
    const doc = html.parse(entry.staticHtml);
    assert.equal(nodes(doc, n => n.tagName === 'h1').length, 1);
    assert.equal(nodes(doc, n => n.tagName === 'script' && attr(n, 'src')).length, 0);
    assert.equal(nodes(doc, n => n.tagName === 'link' && attr(n, 'rel') === 'canonical').length, 0);
    assert(nodes(doc, n => attr(n, 'name') === 'robots' && attr(n, 'content') === 'noindex,nofollow').length);
    assert(!/undefined|NaN|\/dp\//.test(entry.staticHtml));
    const native = html.parse(entry.nativeHtml);
    for (const id of ['rcStrength', 'rcSpool', 'rcReelType', 'rcCalculate', 'rcBackingBrand', 'rcResults', 'rcStrengthWizard']) assert(byId(native, id), 'Native contract lost: ' + id);
    for (const row of entry.rows) {
      const assets = entry.product.offshore.manufacturerAssets;
      const packageSources = entry.product.offshore.reviewedPackageSources;
      validateRow(row, familyFor(row), assets, packageSources);
      const tr = nodes(doc, n => attr(n, 'data-chart-line') === row.id)[0];
      for (const value of Object.values(row.published_diameter)) assert(textOf(tr).includes(value), 'Raw printed precision lost');
      assert.throws(() => validateRow({ ...row, retail_spools_verified: false }, familyFor(row), assets, packageSources));
      assert.throws(() => validateRow({ ...row, published_diameter: {} }, familyFor(row), assets, packageSources));
      assert.throws(() => validateRow({ ...row, recommendation_eligible: true }, familyFor(row), assets, packageSources));
    }
  }
  checks.push('Native control IDs retained; static previews are inert, noindex, raw-precision faithful');
  const { server, base } = await startPreview(result);
  try {
    const registry = await (await fetch(base + '/data/line-page-products.json')).json();
    assert(registry.products['cortland-c16']);
    assert(!json('data/line-page-products.json').products['cortland-c16']);
    assert.equal((await fetch(base + '/data/line-page-release.json')).status, 404);
    assert.equal((await fetch(base + '/research/offshore-hollow-core-2026-12-10/baseline.json')).status, 404);
    assert.equal((await fetch(base + '/data/%2e%2e%2fresearch/baseline.json')).status, 404);
    assert.equal((await fetch(base + '/data/lines.json', { method: 'POST' })).status, 405);
    assert.equal(server.address().address, '127.0.0.1');
  } finally { await new Promise(resolve => server.close(resolve)); }
  checks.push('Read-only loopback overlays work without production manifests or research exposure');
  return { passed: true, checks };
}

async function browserTest(result) {
  const module = process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
  const { chromium } = await import(pathToFileURL(module).href);
  const { server, base } = await startPreview(result);
  let browser;
  const checks = [];
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      await context.route('**/*', route => {
        const request = route.request();
        return request.url().startsWith(base) || request.resourceType() === 'image' ? route.continue() : route.abort();
      });
      try {
        for (const entry of result.entries) {
          const page = await context.newPage();
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          await page.goto(`${base}/${entry.id}.html`);
          assert.equal(await page.locator('h1').count(), 1);
          await page.locator('#verified-packages details').first().locator('summary').click();
          assert(await page.locator('#verified-packages details').first().evaluate(node => node.open));
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow');
          const image = await page.locator('.rc-product-figure img').evaluate(img => ({ loaded: img.complete && img.naturalWidth > 0, url: img.src }));
          const screenshot = `${pageDirectory}/${entry.id}-${width}.png`;
          await page.screenshot({ path: path.join(root, screenshot), fullPage: true });
          assert.deepEqual(errors, []);
          checks.push({ id: entry.id, width, staticLayoutPassed: true, image, screenshot });
          assert(image.loaded, 'Manufacturer product image did not load');
          await page.goto(`${base}/${entry.id}.native.html`);
          await page.locator('[data-line-page-ready="true"]').waitFor({ timeout: 30000 });
          const native = await page.evaluate(() => {
            const state = window.ReelCalcLinePage.state;
            return { selectedPackageYards: state.selectedSpoolYards,
              initialOfferCount: document.querySelectorAll('#rcSelectedLineOffer a').length,
              invalidPackageLabel: [...document.querySelectorAll('#rcSpool option')].some(option => /undefined|NaN/.test(option.textContent)),
              conventionalSelector: !!document.querySelector('[data-reel-type="conventional"]'),
              defaultReelType: state.reelType,
              sharedWarning: !!document.querySelector('[data-hollow-core-warning="main"]'),
              productIds: state.productLines.map(row => row.id),
              horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
          });
          assert.deepEqual(native.productIds, entry.rows.map(row => row.id));
          assert.equal(native.horizontalOverflow, false);
          assert.equal(native.defaultReelType, 'conventional');
          const nativeScreenshot = `${pageDirectory}/${entry.id}-native-${width}.png`;
          await page.screenshot({ path: path.join(root, nativeScreenshot), fullPage: true });
          const issues = [];
          if (native.selectedPackageYards > 0 || native.initialOfferCount) issues.push('Runtime preselects/offers a package without user selection despite defaultSpoolYards=null.');
          if (native.invalidPackageLabel) issues.push('Runtime assumes meters on a yard-based package.');
          if (!native.conventionalSelector) issues.push('Conventional reel selector not available.');
          if (!native.sharedWarning) issues.push('Shared hollow-core warning not shown.');
          checks.push({ id: entry.id, width, nativeMountPassed: true, native, integrationIssues: issues, screenshot: nativeScreenshot });
          const reel = await page.evaluate(() => window.ReelCalcLinePage.state.reels.find(row => row.id === 'shimano-tiagra-50wa-ti50wa'));
          assert(reel, 'Verified conventional test reel missing');
          await page.locator('#rcReelBrand').selectOption(reel.brand);
          await page.locator('#rcReelModel').selectOption(reel.model);
          await page.locator('#rcReelSize').selectOption(reel.id);
          const calculations = [];
          for (const row of entry.rows) {
            await page.locator('#rcStrength').selectOption(row.id);
            await page.locator('#rcSpool').selectOption(String(row.spool_sizes_yd[0]));
            await page.locator('#rcCalculate').click();
            const calculation = await page.evaluate(() => {
              const state = window.ReelCalcLinePage.state;
              const result = state.lastResult;
              return { id: state.selectedLine.id, ok: result?.ok, diameter: state.selectedLine.dia_in,
                actual: result?.fullCapacity,
                expected: window.ReelCalcCore.calculateFullSpoolCapacity(state.selectedReel, state.selectedLine, {lineCatalog: state.calibrationLines}),
                warning: document.querySelector('#rcResults [data-hollow-core-warning="main"]')?.textContent,
                overflow: document.documentElement.scrollWidth > innerWidth + 1 };
            });
            assert.equal(calculation.id, row.id);
            assert.equal(calculation.diameter, row.dia_in);
            assert.equal(calculation.ok, true);
            assert.equal(calculation.actual, calculation.expected, row.id);
            assert(calculation.actual > 0 && calculation.warning?.includes('Confirm final spool fill'));
            assert.equal(calculation.overflow, false);
            calculations.push(calculation);
          }
          checks.push({ id: entry.id, width, nativeCalculationsPassed: true, calculations });
          assert.deepEqual(errors, []);
          await page.close();
        }
      } finally { await context.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  return { staticAndMountChecksPassed: true, checks, nativeRuntimeTested: 'Mount, all 37 required-family strengths calculated at desktop/mobile widths, source-diameter preservation, conventional defaults, warnings, explicit packages and expanded-result layout.',
      nativeIntegrationReady: checks.every(check => !check.integrationIssues?.length),
    note: 'Local shared-runtime tests; no live calculator or account was changed.' };
}

async function main() {
  const args = process.argv.slice(2);
  assert(args.every(arg => ['--test', '--test-browser', '--serve'].includes(arg)), 'Use --test, --test-browser or --serve; no production flags exist.');
  const before = Object.fromEntries(protectedFiles.filter(file => fs.existsSync(path.join(root, file))).map(file => [file, hash(read(file))]));
  const result = buildPages();
  let testError;
  try {
    if (args.includes('--test') || args.includes('--test-browser')) result.report.tests.unit = await selfTest(result);
    if (args.includes('--test-browser')) result.report.tests.browser = await browserTest(result);
  } catch (error) {
    testError = error;
    result.report.tests.failure = { passed: false, message: error.message };
  }
  const changedDuringBuild = Object.keys(before).filter(file => hash(read(file)) !== before[file]);
  result.report.tests.protectedInputHashes = { unchanged: changedDuringBuild.length === 0, changedDuringBuild,
    note: 'Inputs are read-only in this builder. Concurrent parent/worker changes are reported, never reverted.' };
  writeScoped(reviewPath, result.report);
  const tests = result.report.tests;
  console.log(JSON.stringify({ prepared: result.entries.map(entry => ({ id: entry.id, strengths: entry.rows.length, packages: entry.searches.length })),
    held: result.report.families.filter(f => f.status === 'held'), review: reviewPath,
    tests: { unit: tests.unit, browser: tests.browser && { staticAndMountChecksPassed: tests.browser.staticAndMountChecksPassed,
      nativeIntegrationReady: tests.browser.nativeIntegrationReady,
      runtimeIssues: [...new Set(tests.browser.checks.flatMap(check => check.integrationIssues || []))] },
    failure: tests.failure, protectedInputHashes: tests.protectedInputHashes } }, null, 2));
  if (testError) throw testError;
  if (args.includes('--serve')) {
    const { server, base } = await startPreview(result);
    for (const entry of result.entries) console.log(`${base}/${entry.id}.native.html`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
