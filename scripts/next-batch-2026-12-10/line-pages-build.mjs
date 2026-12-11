import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildGoldLinePage } from '../line-page-gold-template.mjs';
import { buildHollowCoreLinePage, hollowCorePackageSearches } from '../line-page-hollow-core-template.mjs';
import { editorial } from './line-pages-editorial.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const sha = value => createHash('sha256').update(value).digest('hex');
const hashFile = file => sha(fs.readFileSync(path.join(root, file)));
const write = (file, value) => {
  const target = path.join(root, file);
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  if (existing?.replace(/\r\n/g, '\n') === value.replace(/\r\n/g, '\n')) return;
  const output = existing?.includes('\r\n') ? value.replace(/\r?\n/g, '\r\n') : value;
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, output);
};
const writeJson = (file, value) => write(file, JSON.stringify(value, null, 2) + '\n');
const dir = 'research/next-batch-2026-12-10';
const args = process.argv.slice(2);
assert(args.every(arg => arg.startsWith('--ids=') || arg === '--contextual-links-only'), 'Use --ids=a,b and optionally --contextual-links-only; this script never publishes.');
const contextualOnly = args.includes('--contextual-links-only');
const idArgs = args.filter(arg => arg.startsWith('--ids='));
assert(idArgs.length <= 1 && (!contextualOnly || idArgs.length === 1), 'Link-only rebuilds require an explicit --ids list.');
const manifest = json(`${dir}/line-pages-manifest.json`);
const catalog = json(`${dir}/lines-catalog-manifest.json`);
const assets = contextualOnly ? null : json(`${dir}/line-pages-sources/manifest.json`);
const lines = json('data/lines.json');
const config = json('data/line-page-products.json');
const release = json('data/line-page-release.json');
const reelPages = json('data/reel-pages.json').pages;
const reviewed = contextualOnly ? null : json(`${dir}/lines-catalog-page-review.json`);
const allIds = [...manifest.newGuideIds, ...manifest.existingGuideUpdates];
const ids = idArgs.length ? idArgs[0].slice(6).split(',') : allIds;
assert.equal(new Set(ids).size, ids.length);
ids.forEach(id => assert(allIds.includes(id) && release.products.includes(id), `Out-of-scope page ${id}`));
assert.equal(manifest.newGuideIds.length, 23);
assert.equal(manifest.existingGuideUpdates.length, 2);
if (contextualOnly) ids.forEach(id => {
  assert(release.publishedProducts.includes(id) && editorial[id]?.contextualSpoolingLink, `No approved contextual edit for published guide: ${id}`);
});
else manifest.newGuideIds.forEach(id => assert(!release.publishedProducts.includes(id), `New guide unexpectedly public: ${id}`));

const backup = `${dir}/line-pages-existing-sufix-originals.json`;
if (!contextualOnly && !fs.existsSync(path.join(root, backup))) writeJson(backup, Object.fromEntries(manifest.existingGuideUpdates.map(id => [id, config.products[id]])));
const originalSufix = contextualOnly ? {} : json(backup);
const unchanged = Object.fromEntries(Object.entries(config.products).filter(([id]) => !ids.includes(id)).map(([id, value]) => [id, JSON.stringify(value)]));
const identityFields = ['slug', 'h1', 'seoTitle', 'metaDescription', 'localImagePath'];
const base = 'https://stefanellit.github.io/reelcalc-wizard/';
const site = 'https://www.reelcalc.com';
const warning = "Hollow-core braid capacity is estimated using the manufacturer's published diameter. Actual capacity may vary with braid construction, spooling tension and compression. Confirm final spool fill before cutting line or purchasing bulk quantities.";
const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nodes = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => nodes(child, predicate))];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const byId = (node, id) => nodes(node, n => attr(n, 'id') === id)[0];
const hasClass = (node, name) => (attr(node, 'class') || '').split(/\s+/).includes(name);
function setAttr(node, name, value) { const old = node.attrs.find(a => a.name === name); if (old) old.value = value; else node.attrs.push({ name, value }); }
function inner(node, value) { assert(node, 'Required template node missing'); node.childNodes = html.parseFragment(value).childNodes; node.childNodes.forEach(child => { child.parentNode = node; }); }
function append(node, value) { const children = html.parseFragment(value).childNodes; children.forEach(child => { child.parentNode = node; }); node.childNodes.push(...children); }
function applyContextualSpoolingLink(doc, id) {
  const link = editorial[id]?.contextualSpoolingLink;
  if (!link) return;
  assert.equal(link.url, site + '/blog/how-much-line-on-an-ice-fishing-reel');
  const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('');
  const grid = nodes(doc, node => hasClass(node, 'rc-spooling-grid'))[0];
  assert(grid, `Spooling section missing: ${id}`);
  const headings = nodes(grid, node => node.tagName === 'h3' && text(node) === link.noteTitle);
  assert.equal(headings.length, 1, `Contextual note must match exactly once: ${id}`);
  const paragraph = headings[0].parentNode.childNodes.find(node => node.tagName === 'p');
  const original = config.products[id].spoolingGuide.find(note => note.title === link.noteTitle);
  assert(original && paragraph, `Original spooling note missing: ${id}`);
  const updated = link.before + link.label + link.after;
  assert([original.text, updated].includes(text(paragraph)), `Spooling note changed; review before replacing: ${id}`);
  const existing = nodes(doc, node => node.tagName === 'a' && attr(node, 'href') === link.url);
  assert(existing.every(node => node.parentNode === paragraph) && existing.length <= 1, `Duplicate article link: ${id}`);
  inner(paragraph, `${e(link.before)}<a href="${e(link.url)}" data-internal-destination="spooling_guide">${e(link.label)}</a>${e(link.after)}`);
  return paragraph;
}
const format = (number, max = 1) => Number(number).toLocaleString('en-US', { maximumFractionDigits: max });
const converted = (value, precision) => Number(value).toFixed(precision).replace(/0+$/, '').replace(/\.$/, '');
const packageLabel = pack => Number(pack.meters) > 0 ? `${pack.meters} m (about ${format(pack.yards)} yd)` : `${format(pack.yards, 3)} yd`;
const packageList = row => row.spool_sizes_yd.map(yards => packageLabel(row.retail_packages.find(pack => pack.yards === yards))).join(', ');
const evidenceFile = file => ({ file, sha256: hashFile(file) });

function liveReels(useCase) {
  const selected = useCase === 'hollow' || useCase.startsWith('offshore')
    ? [['penn-international-visx-50-int50visx', 'PENN International VISX 50'], ['shimano-tiagra-50wa-ti50wa', 'Shimano Tiagra 50WA'], ['okuma-makaira-lever-drag-20ii-mk-20ii', 'Okuma Makaira Lever Drag 20II']]
    : useCase === 'big-bait' || useCase === 'heavy-braid'
      ? [['shimano-curado-300-k-cu300k', 'Shimano Curado 300 K'], ['daiwa-tatula-200-tatu200', 'Daiwa Tatula 200']]
      : useCase === 'ice' || useCase === 'trout'
        ? [['daiwa-legalis-lt-1000d-leglt1000d-115', 'Daiwa Legalis LT 1000'], ['shimano-nexave-fj-1000-nex1000fj-645', 'Shimano Nexave FJ 1000']]
        : [['shimano-vanford-fa-2500hga-vf2500hga-691', 'Shimano Vanford FA 2500'], ['shimano-stradic-fm-c3000xg-stc3000xgfm-686', 'Shimano Stradic FM C3000XG']];
  return selected.map(([reelId, label]) => {
    const page = reelPages.find(page => page.reelId === reelId && page.verifiedLive === true);
    assert(page, `Related reel is not verified live: ${reelId}`);
    return { reelId, label, url: site + page.path, verification: 'data/reel-pages.json verifiedLive=true; exact-model reference, not a tested line pairing.' };
  });
}
const article = { label: 'Best Line Setup for Conventional Reels: Braid, Mono and Topshots', url: site + '/blog/best-line-setup-for-conventional-reels', publishedDate: '2026-12-07', verification: 'Previously verified published article; existing offshore guide destination retained.' };
const sourceItems = product => product.sources.map(source => `<li><a href="${e(source.url)}" target="_blank" rel="noopener">${e(source.label)}</a><small>${e(source.note)}</small></li>`).join('\n');
const faqs = product => product.faqs.map(faq => `<details><summary>${e(faq.question)}</summary><p>${e(faq.answer)}</p></details>`).join('\n');
function jsonLd(product) {
  const url = `${site}/lines/p/${product.slug}`;
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: product.seoTitle, description: product.metaDescription, isPartOf: { '@id': `${site}/#website` } },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: site + '/' }, { '@type': 'ListItem', position: 2, name: 'Fishing Line Database', item: site + '/line-database' }, { '@type': 'ListItem', position: 3, name: product.h1, item: url }] },
    { '@type': 'FAQPage', mainEntity: product.faqs.map(faq => ({ '@type': 'Question', name: faq.question, acceptedAnswer: { '@type': 'Answer', text: faq.answer } })) }
  ] });
}

function productConfig(family, records) {
  const id = family.page_id, copy = editorial[id], image = assets.families[id].image;
  assert(copy && image && fs.existsSync(path.join(root, image.file)));
  assert.equal(hashFile(image.file), image.sha256, `Image changed since retrieval: ${id}`);
  const line = records.find(row => row.lb === copy.defaultLb);
  assert(line, `Missing exact default strength: ${id}`);
  const hollow = copy.useCase === 'hollow', offshore = hollow || copy.useCase.startsWith('offshore');
  const mmOnly = records.every(row => row.published_diameter.inches == null);
  const inOnly = records.every(row => row.published_diameter.millimeters == null);
  const units = mmOnly ? 'The manufacturer publishes millimeters; the inch values are labeled unit conversions.' : inOnly ? 'The manufacturer publishes inches; the millimeter values are labeled unit conversions.' : 'Both original printed diameter columns are retained, including their stated precision. Slight differences may reflect rounding.';
  const relatedReels = liveReels(copy.useCase);
  const defaultSpoolYards = hollow ? null : Math.min(...line.spool_sizes_yd);
  const p = {
    presentation: 'gold', role: 'mainline', brand: family.brand, model: family.model, lineType: family.type,
    slug: family.suggested_slug, h1: `${family.brand} ${family.model}`, shortName: copy.shortName,
    seoTitle: `${family.brand} ${copy.shortName.replace(new RegExp('^' + family.brand + ' '), '')} Diameter & Capacity | ReelCalc`,
    metaDescription: `Compare ${family.brand} ${copy.shortName.replace(new RegExp('^' + family.brand + ' '), '')} diameters and verified packages by strength. Plan ${offshore ? 'conventional reel fills, braid backing and topshots' : 'a full reel fill or main line over backing'}.`,
    construction: copy.construction, quickSummary: copy.quickSummary,
    suitabilityTitle: copy.suitabilityTitle, suitabilitySummary: copy.suitabilitySummary,
    strengthGuide: copy.strengthGuide,
    spoolingGuide: [...copy.notes.map(([title, text]) => ({ title, text })),
      offshore ? { title: 'Plan both parts of the line system', text: 'Allow space for the working topshot and connection, not just the braid underneath. Use compatible tackle and verify the completed fill before cutting line.', url: article.url, linkText: 'Read the conventional line and topshot guide' }
        : { title: 'Full spool or a working section', text: `You can fill the reel entirely with ${copy.shortName}, or keep suitable backing under a working section. Leave enough fresh line for your longest presentation, fish runs and future retying.` },
      { title: hollow ? 'Check fill before buying bulk' : 'Check the last part of the fill', text: hollow ? warning : "Wind under steady tension and stop at the reel manufacturer's fill level. A calculated yardage is an estimate, not a reason to keep winding once the spool is full." }],
    faqs: copy.faqs.map(([question, answer]) => ({ question, answer })),
    chartNote: `${family.market}. ${units} Only reviewed strength-and-package combinations are included; unlisted combinations are not inferred.${copy.sourceCaution ? ' ' + copy.sourceCaution : ''}`,
    chartCaption: 'Manufacturer diameter specifications and verified package lengths; availability may change.',
    convertedMm: inOnly, convertedInches: mmOnly,
    sourceNote: `Specifications checked December 10, 2026. ${family.package_proof_summary} ${family.admission_notes || ''}${copy.sourceCaution ? ' ' + copy.sourceCaution : ''}`.trim(),
    reviewNote: `This is a specification-based ${offshore ? 'offshore setup' : copy.useCase === 'ice' ? 'ice-line setup' : copy.useCase === 'trout' ? 'trout-line setup' : 'line setup'} guide, not a ReelCalc hands-on performance or filled-spool test.`,
    defaultLineId: line.id, defaultMode: 'capacity', defaultSpoolYards,
    defaultReelType: offshore ? 'conventional' : copy.useCase === 'big-bait' || copy.useCase === 'heavy-braid' ? 'baitcasting' : 'spinning',
    defaultBackingLineId: null, excludedLineIds: [],
    localImagePath: image.file, imageUrl: image.url,
    imageAlt: `${family.brand} ${family.model} manufacturer product photograph; representative package`,
    imageCaption: 'Manufacturer product image. The pictured strength, color or length does not represent every option in the chart.',
    sources: [...new Set(family.sources.filter(url => !/\.js(?:\?|$)/.test(url)))].map((url, index) => ({ label: index ? `${family.brand} additional manufacturer specifications` : `${family.brand} ${family.model}: manufacturer specifications`, url, note: index ? 'Product or physical-diameter evidence; no generic pound-test or PE conversion used.' : 'Exact family, published physical diameters and strength-specific package evidence.' })),
    exampleSetups: hollow ? [] : relatedReels.slice(0, 2).map(reel => ({ reelId: reel.reelId, lineId: line.id, workingYards: Math.min(75, defaultSpoolYards), spoolYards: defaultSpoolYards })),
    verifiedLineIds: records.map(row => row.id), relatedReels,
    nativeGuide: { schemaVersion: 1, authoringSource: 'scripts/next-batch-2026-12-10/line-pages-editorial.mjs', renderer: 'scripts/next-batch-2026-12-10/line-pages-build.mjs', useCase: copy.useCase, printedDiameterPrecision: true, verifiedPackages: true, automaticQuantityRecommendation: false, manufacturerMeasurementOnly: true, noLabMatchClaim: true }
  };
  if (hollow) p.offshore = { familyId: id, scope: family.market + '; exact hollow-core family', verifiedLineIds: p.verifiedLineIds, relatedReels, article, packageSelection: 'explicit-user-selection-only', automaticBulkQuantity: false, rowEvidence: [...new Set(records.map(row => row.evidence_review.file))].map(evidenceFile), calculatorContract: { engine: 'js/line-page-engine.js', core: 'js/calculator-core.js', warning: 'ReelCalcCore.hollowCoreWarning(line)', defaultLineIsRecommendation: false } };
  if (manifest.existingGuideUpdates.includes(id)) {
    for (const field of identityFields) p[field] = originalSufix[id][field];
    for (const field of ['imageAlt', 'imageUrl']) p[field] = originalSufix[id][field];
  }
  return p;
}

function packagesHtml(records, searches) {
  return `<div class="rc-line-inner"><h2 id="packages-title">Verified packages by strength</h2>
    <p>These are reviewed package choices, not current retailer stock or a required purchase quantity. Confirm the exact product, strength, color and spool length at the retailer. Search results may include other lines.</p>
    <p class="rc-editorial-note">${e([...new Set(searches.map(item => item.disclosure))].join(' '))}</p>
    ${records.map(row => `<details class="rc-package-group"><summary>${e(row.lb)} lb: ${e(packageList(row))}</summary><ul>${searches.filter(item => item.lineId === row.id).map(item => `<li><strong>${e(packageLabel(item.package))}${item.package.color ? ' / ' + e(item.package.color) : ''}</strong>${item.package.sku ? ` (source SKU ${e(item.package.sku)})` : ''}<br><a href="${e(item.package.source_url)}" target="_blank" rel="noopener noreferrer">Package source</a> | <a href="${e(item.url)}" target="_blank" rel="sponsored noopener noreferrer" aria-label="${e(item.label)}">Search ${e(item.retailerName)} for ${e(row.brand)} ${e(row.model)} ${e(row.lb)} lb, ${e(item.package.meters ? item.package.meters + ' m' : format(item.package.yards) + ' yd')}</a></li>`).join('\n')}</ul></details>`).join('\n')}
    </div>`;
}

function exactPackageSearches(records) {
  return hollowCorePackageSearches(records).map(offer => {
    const row = records.find(row => row.id === offer.lineId);
    if (Number.isInteger(row.lb)) return offer;
    const url = new URL(offer.url);
    const parameter = [...url.searchParams.keys()].find(key => url.searchParams.get(key) === offer.query);
    assert(parameter, 'Search parameter must come from the existing approved affiliate helper');
    const material = row.type === 'Braid' ? 'braid' : row.type === 'Fluorocarbon' ? 'fluorocarbon' : 'monofilament';
    const query = [row.brand, row.model, `${row.lb} lb`, `${material} fishing line`, offer.package.meters ? `${offer.package.meters} meter spool` : `${offer.package.yards} yard spool`].join(' ');
    url.searchParams.set(parameter, query);
    return { ...offer, url: url.href, query, exactStrengthPreserved: true };
  });
}

function buildPage(id, product, records, searches) {
  const helper = { escapeHtml: e, jsonLd, sourceItems, faqs, testLinks: [] };
  const doc = html.parse((product.offshore ? buildHollowCoreLinePage : buildGoldLinePage)(id, product, records, helper));
  const main = nodes(doc, node => attr(node, 'data-reelcalc-line-page') !== undefined)[0];
  const chart = byId(doc, 'diameter-chart');
  for (const tr of nodes(chart, node => attr(node, 'data-chart-line') !== undefined)) {
    const row = records.find(line => line.id === attr(tr, 'data-chart-line'));
    const cells = tr.childNodes.filter(node => node.tagName === 'td');
    inner(cells[0], e(row.published_diameter.inches ?? (product.offshore ? `${row.dia_in} (converted)` : converted(row.dia_in, 6))));
    inner(cells[1], e(row.published_diameter.millimeters ?? (product.offshore ? `${row.dia_mm} (converted)` : converted(row.dia_mm, 4))));
    inner(cells[2], e(packageList(row)));
  }
  const th = nodes(nodes(chart, node => node.tagName === 'thead')[0], node => node.tagName === 'th');
  inner(th[1], product.convertedInches ? 'Inches (converted)' : 'Inches');
  inner(th[2], product.convertedMm ? 'mm (converted)' : 'mm');
  inner(th[3], 'Verified package lengths');
  const mainType = product.lineType === 'Braid' ? 'braid' : /fluoro/i.test(product.lineType) ? 'fluorocarbon' : 'mono';
  const sourceParagraphs = byId(doc, 'sources').childNodes.find(node => hasClass(node, 'rc-line-inner')).childNodes.filter(node => node.tagName === 'p');
  inner(sourceParagraphs[1], e(product.convertedInches
    ? 'The source publishes millimeter diameters. Inch values are unit conversions for the calculator, not extra manufacturer measurements. Package yards marked "about" are converted from the printed meter lengths.'
    : product.convertedMm ? 'The source publishes inch diameters. Millimeters are unit conversions, not extra manufacturer or laboratory measurements. Calculations use the exact catalog record for the selected strength.'
      : 'The chart retains the original manufacturer inch and millimeter values. Their printed rounding is not an independent laboratory measurement. Calculations use the exact catalog record for the selected strength.'));
  const sidebar = nodes(main, node => hasClass(node, 'rc-strength-next'))[0];
  inner(sidebar, `<h3>${product.defaultReelType === 'conventional' ? 'Conventional reel guides' : 'Reel capacity references'}</h3><p>Exact-model references, not physically tested line pairings or strength recommendations.</p><ul>${product.relatedReels.map(reel => `<li><a href="${e(reel.url)}">${e(reel.label)}</a></li>`).join('')}</ul>${product.defaultReelType === 'conventional' ? `<p><a href="${article.url}">${e(article.label)}</a></p>` : ''}<a class="rc-inline-link" id="rcStrengthWizard" href="${site}/reelcalc-wizard">Open this line in the Setup Wizard</a>`);
  if (product.offshore) inner(nodes(main, node => hasClass(node, 'rc-tool-footnote'))[0], e(warning));
  const packages = byId(doc, 'verified-packages');
  if (packages) inner(packages, packagesHtml(records, searches));
  else {
    append(main, `<section class="rc-section" id="verified-packages" aria-labelledby="packages-title">${packagesHtml(records, searches)}</section>`);
    append(nodes(main, node => hasClass(node, 'rc-page-nav'))[0], '<a href="#verified-packages">Verified packages</a>');
  }
  if (product.lineType === 'Copolymer') {
    const guide = nodes(byId(doc, 'rcManualReel'), node => hasClass(node, 'rc-manual-guide'))[0];
    inner(guide, 'Enter one matching capacity rating printed on your reel. Use its mono rating for this copolymer monofilament.');
  }
  setAttr(main, 'data-native-guide-source', product.nativeGuide.renderer);
  setAttr(main, 'data-mainline-material', mainType);
  applyContextualSpoolingLink(doc, id);
  return html.serialize(doc);
}

function buildHosted(id, product, standalone) {
  const doc = html.parse(standalone);
  const page = nodes(doc, node => attr(node, 'data-reelcalc-line-page') !== undefined)[0];
  const schema = nodes(doc, node => node.tagName === 'script' && attr(node, 'type') === 'application/ld+json')[0];
  page.tagName = 'article';
  setAttr(page, 'data-asset-base', base);
  const title = nodes(page, node => node.tagName === 'h1')[0];
  title.tagName = 'h2'; setAttr(title, 'class', 'rc-product-title');
  for (const image of nodes(page, node => node.tagName === 'img')) {
    const imagePath = new URL(attr(image, 'src'), base + 'examples/line-pages/').pathname.replace('/reelcalc-wizard/', '');
    setAttr(image, 'data-line-page-image', imagePath); setAttr(image, 'src', new URL(imagePath, base).href);
  }
  schema.parentNode = page; page.childNodes.push(schema);
  write(`components/line-pages/${id}.html`, html.serializeOuter(page) + '\n');
  const snippet = `<div id="reelcalc-line-page-app"><p>Loading the ${e(product.h1)} guide...</p><noscript><p>This guide needs JavaScript. <a href="${base}examples/line-pages/${id}.html">Read the diameter chart and line guide</a>.</p></noscript></div>\n<script src="${base}js/line-page-loader.js" data-product="${id}"></script>\n`;
  write(`generated/line-pages/${id}-squarespace-snippet.html`, snippet);
  const localSnippet = snippet.replace(`src="${base}js/line-page-loader.js"`, 'src="../../js/line-page-loader.js"');
  write(`previews/line-pages/${id}-hosted.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${e(product.h1)} - Hosted preview</title><style>html{font-size:20px}body{margin:0;background:#f3f3f3;font-family:Georgia,serif;color:#342838}body>header,body>footer{padding:18px 24px}body>main{max-width:1120px;margin:auto;background:white}h1{font-size:32px;padding:24px;margin:0}button{font-family:Georgia,serif}a{color:#86144d}img{max-width:100%}</style></head><body><header id="host-header"><a href="${site}/">ReelCalc</a></header><main><h1>${e(product.h1)}</h1>${localSnippet}</main><footer id="host-footer">ReelCalc</footer></body></html>\n`);
}

const pageResults = [];
for (const id of ids) {
  if (contextualOnly) {
    // Published editorial refreshes preserve all numerical config and historical evidence.
    const source = read(`examples/line-pages/${id}.html`);
    const doc = html.parse(source, { sourceCodeLocationInfo: true });
    const paragraph = applyContextualSpoolingLink(doc, id);
    const location = paragraph.sourceCodeLocation;
    const standalone = source.slice(0, location.startTag.endOffset) + html.serialize(paragraph) + source.slice(location.endTag.startOffset);
    write(`examples/line-pages/${id}.html`, standalone);
    buildHosted(id, config.products[id], standalone);
    continue;
  }
  const family = catalog.families.find(family => family.page_id === id);
  assert(family, `Missing catalog manifest: ${id}`);
  const records = family.line_ids.map(lineId => { const row = lines.find(line => line.id === lineId); assert(row, `Catalog mapping missing: ${lineId}`); return row; }).sort((a, b) => a.lb - b.lb);
  const exact = lines.filter(row => row.brand === family.brand && row.model === family.model && row.type === family.type).sort((a, b) => a.lb - b.lb);
  assert.deepEqual(exact.map(row => row.id), records.map(row => row.id), `Unreviewed same-family row: ${id}`);
  records.forEach(row => { assert(row.published_diameter && row.retail_spools_verified && row.retail_packages.length); assert.equal(row.role, 'mainline'); });
  const product = productConfig(family, records);
  const searches = exactPackageSearches(records);
  const standalone = buildPage(id, product, records, searches);
  config.products[id] = product;
  write(`examples/line-pages/${id}.html`, standalone + '\n');
  buildHosted(id, product, standalone);
  const sourceReview = reviewed.pages.find(page => page.id === id);
  assert(sourceReview?.context_review);
  const independentFile = records[0].evidence_review.file;
  const source = assets.families[id];
  const captured = [source.source, source.productEvidence, ...(sourceReview.source_checks || [])].filter(Boolean);
  const originalImage = { ...source.image, localPath: source.image.file, visualReview: 'Assistant visually inspected the product photo on December 10, 2026. FireLine and Tasline default gallery mismatches were replaced and rechecked. Representative family image only.' };
  const sourcePack = {
    id, status: 'source-reviewed; parent browser QA and publication approval pending', sourceCheckedAt: '2026-12-10', product,
    verifiedRows: records, affiliateSearches: searches,
    sourceEvidence: [...new Set(records.map(row => row.evidence_review.file))].map(evidenceFile),
    capturedSourceFiles: [...new Map(captured.map(item => [item.file, { file: item.file, sha256: item.sha256, url: item.url, status: item.status }])).values()],
    independentResearch: evidenceFile(independentFile),
    independentContextReview: { file: `${dir}/lines-catalog-page-review.json`, context: sourceReview.context_review, note: 'Independent catalog reviewer supplied context rules. Final config review remains a separate parent gate; no human sign-off claimed.' },
    reviewAttribution: 'Page authoring and source/asset checking by the line-page worker; catalog verification by the separate catalog researcher. Parent owns browser QA and review-status approval.',
    originalImage, displayedImage: { file: product.localImagePath, sha256: hashFile(product.localImagePath), existingRegistryIdentityPreserved: manifest.existingGuideUpdates.includes(id) },
    sourceConstraints: { admissionNotes: family.admission_notes, packageScope: family.package_proof_summary, units: product.chartNote, noMeasuredLabMatchAdded: true, noRealWorldTestClaim: true },
    heldRows: id === 'seaguar-tactx' ? ['10 lb', '80 lb'] : id === 'jerry-brown-standard-braid' ? ['40 lb', '100 lb'] : id === 'jerry-brown-line-one-hollow' ? ['800 lb'] : [],
    publication: { performed: false, importVisibility: family.group === 3 ? 'existing public guide; no new import' : 'Hidden', csvOwner: 'parent' }
  };
  writeJson(`research/line-pages/${id}.json`, sourcePack);
  pageResults.push({ id, group: family.group, wave: family.wave, slug: product.slug, family: `${family.brand} ${family.model}`, lineIds: records.map(row => row.id), strengths: records.map(row => row.lb), packages: records.reduce((sum, row) => sum + row.retail_packages.length, 0), example: `examples/line-pages/${id}.html`, component: `components/line-pages/${id}.html`, preview: `previews/line-pages/${id}-hosted.html`, sourcePack: `research/line-pages/${id}.json`, newImport: family.group !== 3, status: 'Built; ready for parent browser QA after static checks', configHash: sha(JSON.stringify(product)) });
}
for (const [id, value] of Object.entries(unchanged)) assert.equal(JSON.stringify(config.products[id]), value, `Unrelated config changed: ${id}`);
if (contextualOnly) {
  console.log(JSON.stringify({ built: ids, mode: 'contextual-links-only', configChanged: false, historicalEvidenceChanged: false, releaseChanged: false, published: false }));
} else {
for (const id of manifest.existingGuideUpdates) if (ids.includes(id)) for (const field of identityFields) assert.equal(config.products[id][field], originalSufix[id][field]);
writeJson('data/line-page-products.json', config);
const resultFile = `${dir}/line-pages-build-results.json`;
const prior = fs.existsSync(path.join(root, resultFile)) ? json(resultFile).pages.filter(page => !ids.includes(page.id)) : [];
writeJson(resultFile, { date: '2026-12-10', status: 'Built; static checks and parent browser QA pending', builtIds: ids, pages: [...prior, ...pageResults], scopedBuild: true, sharedRuntimeChanged: false, releaseChanged: false, csvExported: false, published: false, rebuild: 'node scripts/next-batch-2026-12-10/line-pages-build.mjs --ids=<page IDs>', warning: 'Use this authoritative scoped renderer for the new nativeGuide configs; the older generic gold renderer does not preserve all original printed precision, metric package labels and family-specific sidebars.' });
writeJson(`${dir}/line-pages-launch-settings.json`, allIds.filter(id => config.products[id]).map(id => { const product = config.products[id]; return { id, title: product.h1, slug: product.slug, url: site + '/lines/p/' + product.slug, seoTitle: product.seoTitle, seoDescription: product.metaDescription, excerpt: product.quickSummary, thumbnail: product.localImagePath, snippet: `generated/line-pages/${id}-squarespace-snippet.html` }; }));
console.log(JSON.stringify({ built: ids.length, newGuides: ids.filter(id => manifest.newGuideIds.includes(id)).length, existingGuideUpdates: ids.filter(id => manifest.existingGuideUpdates.includes(id)).length, catalogRows: pageResults.reduce((sum, page) => sum + page.lineIds.length, 0), results: resultFile }));
}
