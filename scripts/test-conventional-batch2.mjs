import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parse, parseFragment } from './line-page-publishing/node_modules/parse5/dist/index.js';
import { generateReelPage } from './generate-reel-page.mjs';
import { renderSquarespaceBlock } from './reel-pages/render.mjs';
import { normalizeAffiliateRegistry, resolvePreferredReelOffer } from './reel-pages/affiliates.mjs';
import { importDescription } from './product-expansion-2026-10/build-pages.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const baseCommit = '2df16ba00bac0837cbd02c8dcdd9cac5d9f7d193';
export const reportDirectory = 'outputs/conventional-expansion-2026-12-05-batch2';
export const manifestPath = `${reportDirectory}/build-report.json`;
export const read = file => fs.readFileSync(repoPath(file), 'utf8');
export const json = file => JSON.parse(read(file));
export const plain = value => JSON.parse(JSON.stringify(value));
export const normalizedText = value => String(value).replace(/\r\n/g, '\n');
export const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
export const nodes = node => [node, ...(node.childNodes || []).flatMap(nodes)];
const textContent = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textContent).join('');
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 80e6 });
const baseline = file => JSON.parse(git(['show', `${baseCommit}:${file}`]));
const key = value => String(value || '').trim().toLowerCase();
const sorted = values => [...values].sort();

export function repoPath(file) {
  assert.equal(typeof file, 'string', 'Expected a repository-relative path');
  const resolved = path.resolve(root, file);
  const relative = path.relative(root, resolved);
  assert(relative && !relative.startsWith('..') && !path.isAbsolute(relative), `Path outside repository: ${file}`);
  return resolved;
}

export function close(actual, expected, label, tolerance = 1e-9) {
  assert(Number.isFinite(actual) && Number.isFinite(expected) &&
    Math.abs(actual - expected) <= Math.max(1, Math.abs(expected)) * tolerance,
  `${label}: ${actual} != ${expected}`);
}

export function loadCore() {
  const sandbox = { window: {} };
  vm.runInNewContext(read('js/calculator-core.js'), sandbox, { filename: 'js/calculator-core.js' });
  return sandbox.window.ReelCalcCore;
}

export function options(args, browser = false) {
  const allowed = new Set(['--help', ...(browser ? ['--live-assets'] : [])]);
  let waitSeconds = 0;
  for (const arg of args) {
    if (/^--wait-manifest=\d+$/.test(arg)) waitSeconds = Number(arg.split('=')[1]);
    else assert(allowed.has(arg), `Unknown option: ${arg}`);
  }
  assert(waitSeconds <= 3600, '--wait-manifest accepts 0-3600 seconds');
  return { waitSeconds, help: args.includes('--help'), liveAssets: args.includes('--live-assets') };
}

export async function loadBatch({ waitSeconds = 0 } = {}) {
  const deadline = Date.now() + waitSeconds * 1000;
  let manifest;
  for (;;) {
    try { manifest = json(manifestPath); break; }
    catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      if (Date.now() >= deadline) {
        throw Object.assign(new Error(`WAITING: valid ${manifestPath} is required; no batch checks passed. Use --wait-manifest=SECONDS to wait for the parent build.`), { exitCode: 2 });
      }
      await delay(Math.min(500, deadline - Date.now()));
    }
  }
  assert.equal(manifest.baseCommit, baseCommit, 'Manifest baseline must match the assigned baseline');
  assert(Array.isArray(manifest.checks) && manifest.checks.length, 'Manifest must contain new reel checks');
  assert.equal(manifest.newReels, manifest.checks.length, 'newReels must equal checks.length');
  assert.equal(path.resolve(root, manifest.importMatrixPath), repoPath(`${reportDirectory}/import-matrix.json`));
  assert.equal(typeof manifest.csvPath, 'string');
  assert.equal(path.extname(manifest.csvPath).toLowerCase(), '.csv');
  const catalog = json('data/conventional-guide-reels.json');
  const originalCatalog = baseline('data/conventional-guide-reels.json');
  const oldIds = new Set(originalCatalog.map(reel => reel.id));
  unique(manifest.checks.map(item => item.id), 'manifest IDs');
  unique(catalog.map(item => item.id), 'conventional IDs');
  assert.equal(catalog.length, manifest.totalConventional, 'totalConventional must match the catalog');
  assert.equal(catalog.length, originalCatalog.length + manifest.newReels, 'Catalog must be additive');
  assert.deepEqual(sorted(catalog.filter(reel => !oldIds.has(reel.id)).map(reel => reel.id)),
    sorted(manifest.checks.map(item => item.id)), 'Manifest must cover exactly the newly added catalog records');
  const registry = json('data/reel-pages.json');
  const reelsById = new Map(catalog.map(reel => [reel.id, reel]));
  const entries = manifest.checks.map(check => {
    const reel = reelsById.get(check.id);
    const pages = registry.pages.filter(page => page.reelId === check.id);
    assert.equal(pages.length, 1, `One page registration required: ${check.id}`);
    const page = pages[0];
    assert.equal(check.sku, reel.sku, check.id);
    assert.equal(check.path, page.path, check.id);
    assert.equal(check.slug, page.path.split('/').at(-1), check.id);
    assert.match(page.path, /^\/reel-pages\/p\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(check.source, reel.source_url, check.id);
    assert.equal(check.imageUrl, page.imageUrl, check.id);
    assert.equal(page.verifiedLive, false, `${check.id}: new pages are not verified live`);
    assert(Array.isArray(check.verifiedDiameterMaterials), `${check.id}: verifiedDiameterMaterials must be an array`);
    assert.equal(typeof check.name, 'string');
    assert(check.name.trim());
    return { check, reel, page };
  });
  return { manifest, catalog, originalCatalog, registry, entries, lines: json('data/lines.json'),
    standard: json('data/reels.json'), embeds: json('data/reel-page-embeds.json'),
    affiliates: json('data/reel-affiliates.json') };
}

function unique(values, label) {
  assert(values.every(value => typeof value === 'string' && value.trim()), `${label}: missing value`);
  assert.equal(new Set(values.map(key)).size, values.length, `${label}: duplicate value`);
}

function existingEntries(before, after, identity, label) {
  unique(after.map(identity), `${label} identities`);
  const byId = new Map(after.map(item => [identity(item), item]));
  for (const item of before) assert.deepEqual(byId.get(identity(item)), item, `${label}: changed existing ${identity(item)}`);
}

export function assertNoCommerce(html, label) {
  const document = parseFragment(html);
  const elements = nodes(document);
  const visible = textContent({ childNodes: elements.filter(node => node.nodeName === '#text' &&
    !['script', 'style'].includes(node.parentNode?.tagName)) });
  assert.doesNotMatch(visible, /\b(?:add to cart|sold out|out of stock|in stock|stock:\s*unlimited|quantity:)\b/i, `${label}: public commerce copy`);
  for (const node of elements) {
    const hooks = (node.attrs || []).filter(item => /^(?:class|id|itemprop|data-hook|data-test)$/.test(item.name)).map(item => item.value).join(' ');
    assert.doesNotMatch(hooks, /sqs-add-to-cart|product-quantity|product-stock|product-price|stock-level|availability|buy-button/i, `${label}: commerce markup`);
    if (node.tagName === 'script' && attr(node, 'type') === 'application/ld+json') {
      const schema = JSON.parse(textContent(node));
      assert.doesNotMatch(JSON.stringify(schema), /"(?:availability|offers|price|inventoryLevel)"\s*:/, `${label}: public offer schema`);
    }
  }
}

// Validate CSV against the structured matrix, accepting quoted or safe unquoted fields.
// This avoids splitting embedded commas, quotes, and multiline HTML descriptions.
export function verifyCsv(csv, matrix) {
  const source = normalizedText(csv.replace(/^\uFEFF/, ''));
  let offset = 0;
  for (const [rowIndex, row] of matrix.entries()) {
    for (const [columnIndex, raw] of row.entries()) {
      const value = normalizedText(String(raw ?? ''));
      const quoted = '"' + value.replaceAll('"', '""') + '"';
      const field = source.startsWith(quoted, offset) ? quoted : value;
      assert(field === quoted || !/[",\n\r]/.test(value), `CSV requires quoting at row ${rowIndex + 1}, column ${columnIndex + 1}`);
      assert(source.startsWith(field, offset), `CSV differs from matrix at row ${rowIndex + 1}, column ${columnIndex + 1}`);
      offset += field.length;
      const delimiter = columnIndex < row.length - 1 ? ',' : '\n';
      if (offset === source.length && rowIndex === matrix.length - 1 && columnIndex === row.length - 1) break;
      assert.equal(source[offset++], delimiter, `CSV delimiter mismatch at row ${rowIndex + 1}, column ${columnIndex + 1}`);
    }
  }
  assert.equal(offset, source.length, 'Unexpected extra CSV rows or content');
}

export function assertMonotonicAnchors(reel) {
  let pairs = 0;
  for (const material of ['mono', 'braid']) {
    const rows = (reel.manufacturer_capacity_ratings || []).filter(row => row.calculation_eligible === true && row.material === material);
    for (const smaller of rows) for (const larger of rows) {
      if (!(larger.normalized.diameter_mm > smaller.normalized.diameter_mm + 1e-9)) continue;
      // Whole-metre/yard source rounding is not evidence of a reversal.
      const increase = larger.normalized.capacity_meters - smaller.normalized.capacity_meters;
      assert(increase <= 1 + 1e-9,
        `${reel.id}/${material}: HOLD contradictory anchor for source review, not a math change: ` +
        `${smaller.id} (${smaller.normalized.diameter_mm} mm / ${smaller.normalized.capacity_meters} m; ${smaller.source_url}) -> ` +
        `${larger.id} (${larger.normalized.diameter_mm} mm / ${larger.normalized.capacity_meters} m; ${larger.source_url})`);
      pairs++;
    }
  }
  return pairs;
}

export async function runNumerical(batch) {
  const { manifest, catalog, originalCatalog, registry, entries, lines, standard, embeds, affiliates } = batch;
  const core = loadCore();
  const results = [];
  const check = async (name, fn) => {
    try { results.push({ name, status: 'passed', detail: await fn() }); console.log(`PASS ${name}`); }
    catch (error) { results.push({ name, status: 'failed', error: error.message }); console.error(`FAIL ${name}: ${error.message}`); }
  };
  await check('Existing records, entries, core, manual units, footer and gold template preserved', () => {
    existingEntries(originalCatalog, catalog, reel => reel.id, 'conventional catalog');
    for (const file of ['data/reels.json', 'data/lines.json', 'data/reel-diameter-evidence.json']) {
      assert.deepEqual(json(file), baseline(file), `Existing data changed: ${file}`);
    }
    const oldRegistry = baseline('data/reel-pages.json');
    existingEntries(oldRegistry.pages, registry.pages, page => page.reelId, 'page registry');
    const additions = new Set(entries.map(entry => entry.reel.id));
    assert.equal(registry.pages.length, oldRegistry.pages.length + additions.size);
    for (const [file, current, field] of [['data/reel-page-embeds.json', embeds, 'pages'], ['data/reel-affiliates.json', affiliates, 'reels']]) {
      const before = baseline(file);
      for (const [id, value] of Object.entries(before[field])) assert.deepEqual(current[field][id], value, `${file}: changed existing ${id}`);
      const newKeys = Object.keys(current[field]).filter(id => !Object.hasOwn(before[field], id));
      assert.deepEqual(sorted(newKeys), sorted(entries.map(entry => field === 'pages' ? entry.check.slug : entry.reel.id)), `${file}: unexpected additions`);
      for (const [name, value] of Object.entries(before)) if (![field, 'version'].includes(name)) assert.deepEqual(current[name], value, `${file}: metadata ${name}`);
    }
    for (const [name, value] of Object.entries(oldRegistry)) if (!['pages', 'version'].includes(name)) assert.deepEqual(registry[name], value, `Registry metadata: ${name}`);
    const additive = new Set(['data/conventional-guide-reels.json', 'data/reel-pages.json', 'data/reel-page-embeds.json', 'data/reel-affiliates.json']);
    const changed = git(['diff', '--name-only', '--diff-filter=DMRTUXB', baseCommit, '--']).trim().split(/\r?\n/).filter(Boolean);
    for (const file of changed.filter(file => !additive.has(file))) {
      // Permit only the parent's declared cache tokens, not changes to application behavior.
      const normalize = value => {
        let source = normalizedText(value);
        if (['js/wizard.js', 'js/squarespace-reel-page-loader.js'].includes(file))
          source = source.replace(/(\bdata\/(?:conventional-guide-reels|reel-affiliates|reel-page-embeds)\.json\?v=)[A-Za-z0-9._-]+/g, '$1<CACHE>');
        if (file === 'index.html') source = source.replace(/(js\/wizard\.js\?v=)[A-Za-z0-9._-]+/g, '$1<CACHE>');
        if (file === 'js/wizard-embed-loader.js') source = source.replace(/(wizardUrl\.searchParams\.set\("v", ")[^"]+("\))/g, '$1<CACHE>$2');
        return source;
      };
      assert.equal(normalize(read(file)), normalize(git(['show', `${baseCommit}:${file}`])), `Non-additive change: ${file}`);
    }
    return { originalConventional: originalCatalog.length, originalPages: oldRegistry.pages.length, changedFilesReviewed: changed.length };
  });

  await check('Exact identities and new-only hidden SERVICE import', () => {
    unique(entries.map(entry => entry.reel.sku), 'new model SKUs');
    unique(registry.pages.map(page => page.path), 'page URLs');
    for (const { reel } of entries) {
      const aliases = [reel.sku, reel.manufacturer_sku].filter(Boolean).map(key);
      const others = [...standard, ...catalog].filter(other => other.id !== reel.id);
      assert(!others.some(other => [other.id, other.sku, other.manufacturer_sku].some(value => aliases.includes(key(value)))), `${reel.id}: existing SKU/MPN collision`);
    }
    const matrix = json(manifest.importMatrixPath);
    assert(Array.isArray(matrix) && Array.isArray(matrix[0]), 'Import matrix must be [headers, ...rows]');
    unique(matrix[0], 'CSV headers');
    const required = ['Product ID [Non Editable]', 'Variant ID [Non Editable]', 'Product Type [Non Editable]', 'Product Page', 'Product URL', 'Title', 'Description', 'SKU', 'MPN', 'Visible', 'Hosted Image URLs'];
    for (const header of required) assert(matrix[0].includes(header), `Missing import column: ${header}`);
    assert.equal(matrix.length - 1, entries.length, 'CSV must contain exactly the new pages');
    const rows = matrix.slice(1).map(row => {
      assert.equal(row.length, matrix[0].length, 'CSV row width');
      return Object.fromEntries(matrix[0].map((header, index) => [header, String(row[index] ?? '')]));
    });
    for (const field of ['SKU', 'Product URL', 'MPN']) unique(rows.map(row => row[field]), `Import ${field}`);
    const oldPages = baseline('data/reel-pages.json').pages;
    const existingImportSkus = new Set([...standard, ...originalCatalog].flatMap(reel => [
      key(reel.sku), key('RC' + createHash('sha256').update(reel.id).digest('hex').slice(0, 18))
    ]));
    const oldMatrixPath = 'outputs/conventional-expansion-2026-12-04/import-matrix.json';
    if (fs.existsSync(repoPath(oldMatrixPath))) {
      const oldMatrix = json(oldMatrixPath), skuIndex = oldMatrix[0].indexOf('SKU');
      assert(skuIndex >= 0);
      for (const row of oldMatrix.slice(1)) existingImportSkus.add(key(row[skuIndex]));
    }
    for (const row of rows) {
      const entry = entries.find(item => item.check.slug === row['Product URL']);
      assert(entry, `Unexpected import URL: ${row['Product URL']}`);
      assert.equal(row['Product Type [Non Editable]'], 'SERVICE');
      assert.equal(row['Product Page'], 'reel-pages');
      assert.equal(row['Product ID [Non Editable]'], '');
      assert.equal(row['Variant ID [Non Editable]'], '');
      assert.equal(row.Visible, 'No');
      assert.equal(row.MPN, entry.reel.sku);
      assert.equal(row['Hosted Image URLs'], entry.page.imageUrl);
      assert(!oldPages.some(page => key(page.path) === key(entry.page.path)), `Existing URL: ${entry.page.path}`);
      assert(!existingImportSkus.has(key(row.SKU)), `Existing import SKU: ${row.SKU}`);
      assertNoCommerce(row.Description, row.MPN);
      const fresh = generateReelPage(entry.reel.id);
      assert.equal(fresh.status, 'generated', entry.reel.id);
      assert.equal(row.Title, fresh.model.pageTitle);
      fresh.model.related = fresh.model.related.filter(link => registry.pages.some(page => page.reelId === link.reelId && page.verifiedLive === true));
      assert.equal(normalizedText(row.Description), normalizedText(importDescription(renderSquarespaceBlock(fresh.model, registry.assetBaseUrl))), `${row.MPN}: CSV description differs from current gold template`);
      assert(textContent(parseFragment(row.Description)).includes(entry.reel.sku), `${row.MPN}: description lacks exact SKU`);
    }
    verifyCsv(fs.readFileSync(path.resolve(root, manifest.csvPath), 'utf8'), matrix);
    return { rows: rows.length, csvMatchesMatrix: true };
  });

  await check('Every new model: finite capacity and two-layer backing using existing core', () => {
    const selected = ['Monofilament', 'Braid', 'Fluorocarbon'].map(type => {
      const candidates = lines.filter(line => line.type.includes(type) && core.isLineReady(line)).sort((a, b) => a.lb - b.lb);
      assert(candidates.length, `No ready ${type} test line`);
      return candidates[Math.floor(candidates.length / 2)];
    });
    let scenarios = 0;
    for (const { reel } of entries) {
      assert.equal(reel.capacity_status, 'ready', reel.id);
      assert.deepEqual(reel.data_warnings, [], `${reel.id}: unresolved warnings`);
      assert.equal(core.isReelReady(reel), true, reel.id);
      for (const main of selected) for (const backing of selected) {
        const full = core.calculateFullSpoolCapacity(reel, main, { lineCatalog: lines });
        assert(Number.isFinite(full) && full > 0, `${reel.id}: invalid full capacity`);
        const mainBasis = core.capacityBasisForActualLine(reel, main, lines);
        const backBasis = core.capacityBasisForActualLine(reel, backing, lines);
        close(mainBasis.capacityYards, full, `${reel.id}: shared capacity parity`);
        for (const fraction of [0, 0.4, 1, 1.1]) {
          const result = core.calculateActualLineCalibratedBacking(reel, main, full * fraction, backing, lines);
          assert(result, `${reel.id}: no backing result`);
          for (const [name, value] of Object.entries(result)) if (typeof value === 'number') assert(Number.isFinite(value), `${reel.id}: nonfinite ${name}`);
          close(result.backingYards, backBasis.capacityYards * Math.max(0, 1 - fraction), `${reel.id}: backing fraction`);
          assert.equal(result.overCapacity, fraction > 1, reel.id);
          scenarios++;
        }
      }
    }
    return { models: entries.length, scenarios, core: 'js/calculator-core.js' };
  });

  await check('New diameter reels: preserved explicit anchors and nearest same-material selection', () => {
    let anchors = 0, scenarios = 0;
    for (const { check: manifestEntry, reel } of entries) {
      const eligible = (reel.manufacturer_capacity_ratings || []).filter(row => row.calculation_eligible === true);
      assert.deepEqual(sorted(new Set(eligible.map(row => row.material))), sorted(manifestEntry.verifiedDiameterMaterials), `${reel.id}: manifest materials`);
      unique(eligible.map(row => row.id), `${reel.id}: anchor IDs`);
      for (const row of eligible) {
        assert.equal(row.reel_id, reel.id, 'Anchor transferred to another model');
        assert.equal(row.source_model, reel.sku, 'Anchor source model must be the exact SKU');
        assert.equal(row.exact_model_verified, true, 'Anchor exact model must be verified');
        assert(['mono', 'braid'].includes(row.material));
        assert(['verified_source', 'reviewed_physical_source'].includes(row.verification_status));
        assert(['mm', 'in'].includes(row.original?.diameter?.unit), `${reel.id}: explicit diameter unit required`);
        assert(['m', 'yd'].includes(row.original?.capacity?.unit), `${reel.id}: explicit capacity unit required`);
        close(row.normalized.diameter_mm, row.original.diameter.value * (row.original.diameter.unit === 'mm' ? 1 : 25.4), 'Anchor diameter conversion');
        close(row.normalized.capacity_meters, row.original.capacity.value * (row.original.capacity.unit === 'm' ? 1 : 0.9144), 'Anchor length conversion');
        assert(row.normalized.diameter_mm > 0 && row.normalized.capacity_meters > 0);
        assert.equal(new URL(row.source_url).protocol, 'https:');
        anchors++;
      }
      const published = (reel.published_capacity_ratings || []).filter(row =>
        row.verification_status === 'verified_exact_sku_manufacturer_diameter' && row.diameterMm > 0 && row.length > 0 && ['mono', 'braid'].includes(row.material));
      for (const row of published) assert(eligible.some(anchor => anchor.material === row.material &&
        Math.abs(anchor.normalized.diameter_mm - row.diameterMm) < 1e-9 &&
        Math.abs(anchor.normalized.capacity_meters - row.length * (row.unit === 'm' ? 1 : 0.9144)) < 1e-7 &&
        anchor.source_url === row.sourceUrl), `${reel.id}: dropped or altered explicit published anchor`);
      for (const material of ['mono', 'braid']) {
        const ratings = eligible.filter(row => row.material === material);
        const diameters = ratings.flatMap(row => [row.normalized.diameter_mm * 0.5, row.normalized.diameter_mm, row.normalized.diameter_mm * 1.37]);
        for (const mm of diameters.length ? diameters : [0.3]) {
          for (const type of material === 'braid' ? ['Braid'] : ['Monofilament', 'Fluorocarbon', 'Copolymer']) {
            const line = { type, lb: 80, dia_in: mm / 25.4, custom_line: true };
            const basis = core.manufacturerDiameterBasis(reel, line);
            if (!ratings.length) { assert.equal(basis, null, `${reel.id}: cross-material anchor leak`); continue; }
            const expectedAnchor = [...ratings].sort((a, b) => Math.abs(Math.log(a.normalized.diameter_mm / mm)) - Math.abs(Math.log(b.normalized.diameter_mm / mm)) || a.id.localeCompare(b.id))[0];
            assert.equal(basis.anchor.id, expectedAnchor.id, `${reel.id}: nearest same-material anchor`);
            const expected = expectedAnchor.normalized.capacity_meters / 0.9144 * (expectedAnchor.normalized.diameter_mm / mm) ** 2;
            close(core.calculateFullSpoolCapacity(reel, line, { lineCatalog: lines }), expected, reel.id);
            close(core.calculateFullSpoolCapacity(reel, { ...line, lb: 999 }, { lineCatalog: lines }), expected, `${reel.id}: diameter overrides pound test`);
            const held = { ...reel, manufacturer_capacity_ratings: eligible.map(row => ({ ...row, calculation_eligible: false })) };
            assert.equal(core.manufacturerDiameterBasis(held, line), null, 'Held anchors cannot be used');
            assert.equal(core.manufacturerDiameterBasis({ ...reel, id: reel.id + '-different' }, line), null, 'No cross-model anchor transfer');
            assert.deepEqual(plain(core.manufacturerDiameterBasis({ ...reel, manufacturer_capacity_ratings: [...eligible].reverse() }, line)), plain(basis));
            scenarios++;
          }
        }
      }
    }
    return { anchors, scenarios, noDiameterModels: anchors === 0 };
  });

  await check('New admitted diameter anchors: monotonic capacity (rounded ties ignored)', () => {
    const pairs = entries.reduce((count, { reel }) => count + assertMonotonicAnchors(reel), 0);
    return { models: entries.length, sameMaterialPairs: pairs, roundingToleranceMeters: 1, existingRecordsTested: false };
  });

  await check('Every new page regenerates from the current gold template with source, image and affiliate disclosures', () => {
    const affiliateRegistry = normalizeAffiliateRegistry(affiliates);
    for (const { reel, page, check: item } of entries) {
      assert.doesNotMatch(reel.generation || '', /kept separate|do not merge|exact.*row|invented|retained/i, `${reel.id}: internal research note in generation label`);
      const result = generateReelPage(reel.id);
      assert.equal(result.status, 'generated', JSON.stringify({ id: reel.id, problems: result.problems, failures: result.validation?.failures }));
      assert.equal(result.model.reel.displayName, item.name);
      assert.equal(result.model.wizardUrl, `/reelcalc-wizard?reel=${reel.id}`);
      assert.equal(result.model.calculatorDefaults.defaultMode, 'capacity');
      assert.equal(result.model.calculatorDefaults.mainLineYards, '');
      assert.equal(result.model.calculatorDefaults.backingLb, '');
      // The builder deliberately omits links to sibling pages that are still hidden.
      result.model.related = result.model.related.filter(link => registry.pages.some(candidate => candidate.reelId === link.reelId && candidate.verifiedLive === true));
      const expectedBlock = renderSquarespaceBlock(result.model, registry.assetBaseUrl);
      const blockPath = `generated${page.path}-squarespace.html`;
      assert.equal(normalizedText(read(blockPath)).trim(), normalizedText(expectedBlock).trim(), `${reel.id}: generated block is stale or not current gold template`);
      const embed = embeds.pages[item.slug];
      assert.equal(embed.reelId, reel.id);
      assert.equal(embed.canonicalPath, page.path);
      assert.equal(embed.imageUrl, page.imageUrl);
      assert.equal(embed.pageTitle, result.model.pageTitle);
      assert.equal(embed.calculator.catalog, 'conventional');
      assert.equal(embed.calculator.defaultMode, 'capacity');
      for (const [label, html] of [['block', expectedBlock], ['preview', read(`generated${page.path}-preview.html`)]]) {
        const elements = nodes(parse(html));
        const links = elements.filter(node => node.tagName === 'a');
        assert(links.some(node => attr(node, 'href') === reel.source_url), `${reel.id}/${label}: source link`);
        assert(elements.some(node => node.tagName === 'img' && new URL(attr(node, 'src') || '/', registry.assetBaseUrl + '/').href === page.imageUrl && attr(node, 'alt')?.trim()) ||
          elements.some(node => node.tagName === 'img' && attr(node, 'src') === page.imageUrl.replace(registry.assetBaseUrl, '') && attr(node, 'alt')?.trim()), `${reel.id}/${label}: image`);
        assert(elements.some(node => attr(node, 'data-reelcalc-calculator') !== undefined && attr(node, 'data-reel-id') === reel.id), `${reel.id}/${label}: exact calculator`);
        assert(links.some(node => new URL(attr(node, 'href') || '/', registry.siteBaseUrl).searchParams.get('reel') === reel.id), `${reel.id}/${label}: Wizard preload`);
        assert.match(textContent(parseFragment(html)), /not a recommended line strength/i);
        assertNoCommerce(html, `${reel.id}/${label}`);
      }
      const offer = resolvePreferredReelOffer(affiliateRegistry, reel.id);
      assert(offer, `${reel.id}: missing affiliate offer`);
      assert(offer.disclosure && /commission|qualifying purchases/i.test(offer.disclosure));
      if (offer.matchType === 'search') {
        assert.match(offer.label, /search/i);
        assert(new URL(offer.url).searchParams.get('k')?.includes(reel.sku), `${reel.id}: search must identify exact SKU`);
      }
      assert.equal(new URL(offer.url).searchParams.get('tag'), affiliateRegistry.retailers[offer.retailerId].affiliateTag);
      assert(nodes(parseFragment(result.productionBlock)).some(node => attr(node, 'data-affiliate-kind') === 'reel' && attr(node, 'data-reel-id') === reel.id));
    }
    return { regenerated: entries.length, publicPagesVerifiedLive: false, affiliateRendering: 'Browser script verifies rendered links and disclosure' };
  });
  return { baseCommit, manifestPath, newReels: entries.length, results, passed: results.filter(item => item.status === 'passed').length,
    failed: results.filter(item => item.status === 'failed').length, publicPagesVerifiedLive: false, productionChanged: false };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = options(process.argv.slice(2));
    if (args.help) console.log('Usage: node scripts/test-conventional-batch2.mjs [--wait-manifest=SECONDS]\nRead-only checks; results go to stdout. Missing/incomplete manifest exits 2, never PASS.');
    else {
      const report = await runNumerical(await loadBatch(args));
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = report.failed ? 1 : 0;
    }
  } catch (error) { console.error(error.stack || error.message); process.exitCode = error.exitCode || 1; }
}
