import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const parent = path.resolve(root, '../..');
export const output = path.join(root, 'outputs/offshore-hollow-core-2026-12-10/sealed');
export const research = 'research/offshore-hollow-core-2026-12-10';
const phases = 'outputs/tier3-capacity-research';
const phase9 = `${phases}/phase-9-2026-09-27`;
const phase10 = `${phases}/phase-10-2026-09-27`;
export const ownedScripts = ['build-sealed-candidate.mjs', 'test-sealed.mjs']
  .map(name => `scripts/offshore-hollow-core/${name}`);
export const sha = value => createHash('sha256').update(
  typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export const plain = value => JSON.parse(JSON.stringify(value));
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const pick = (value, keys) => Object.fromEntries(keys.filter(key => value[key] !== undefined).map(key => [key, value[key]]));
const slash = file => file.replaceAll('\\', '/');

export function assertIsolation() {
  assert.equal(root.toLowerCase(), path.resolve('C:/Users/Tyler/Documents/reelcalc WIZARD/tmp/offshore-hollow-core-2026-12-10').toLowerCase(),
    'This tool is restricted to the explicitly assigned isolated checkout.');
  assert.equal(fs.realpathSync(root).toLowerCase(), root.toLowerCase(), 'Checkout cannot redirect writes through a symlink.');
}

function contained(base, file) {
  const relative = path.relative(base, file);
  assert(relative && !relative.startsWith('..') && !path.isAbsolute(relative), `Path escapes its boundary: ${file}`);
  return file;
}

export function outputPath(name) {
  assertIsolation();
  const target = contained(output, path.resolve(output, name));
  // Check every existing component, including output ancestors, before creating anything.
  for (let current = target; current !== root; current = path.dirname(current)) {
    if (fs.existsSync(current)) assert(!fs.lstatSync(current).isSymbolicLink(), `Symlink output is forbidden: ${current}`);
  }
  return target;
}

export function writeOutput(name, value) {
  const target = outputPath(name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2) + '\n');
}

export function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en')).flatMap(entry => {
    assert(!entry.isSymbolicLink(), `Symlink input is forbidden: ${entry.name}`);
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : [];
  });
}

export function protectedSnapshot() {
  const result = {};
  for (const [scope, base] of [['checkout', root], ['parent', parent]]) {
    const files = new Set([
      'data/lines.json', 'js/calculator-core.js',
      'js/capacity-resolver.js', 'js/capacity-config.js', 'js/capacity-service.js', 'js/capacity-adapters.js',
      ...walk(path.join(base, 'data/capacity-production')).map(file => slash(path.relative(base, file))),
      ...walk(path.join(base, 'data')).filter(file => /(?:release|pointer)/i.test(path.basename(file)))
        .map(file => slash(path.relative(base, file)))
    ]);
    for (const name of [...files].sort()) {
      const file = path.join(base, name);
      result[`${scope}/${name}`] = fs.existsSync(file) ? sha(fs.readFileSync(file)) : null;
    }
  }
  return result;
}

export function manifestOf(source) {
  const matches = [...source.matchAll(/^const MANIFEST=(\{[^\r\n]+\});$/gm)];
  assert.equal(matches.length, 1, 'Expected one existing single-line sealed manifest.');
  return { value: JSON.parse(matches[0][1]), text: matches[0][0] };
}

export function loadRuntime(coreSource, resolverSource, observe) {
  const context = vm.createContext({ window: { crypto: webcrypto }, structuredClone, TextEncoder });
  vm.runInContext(coreSource, context, { filename: 'frozen/calculator-core.js', timeout: 10000 });
  vm.runInContext(resolverSource, context, { filename: 'offline/capacity-resolver.js', timeout: 10000 });
  const original = context.window.ReelCalcCore;
  // An optional test observer records arguments only; the unmodified core still does all calculations.
  const core = observe ? { ...original, capacityBasisForActualLine(...args) {
    observe(...args);
    return original.capacityBasisForActualLine(...args);
  } } : original;
  return { context, core, api: context.window.ReelCalcCapacityResolver };
}

function exportedFunction(source, name) {
  const normalized = source.replaceAll('\r\n', '\n');
  const start = normalized.indexOf(`export function ${name}(`);
  assert(start >= 0, `Missing sealed function ${name}`);
  const tail = normalized.slice(start), next = tail.indexOf('\nexport ', 1);
  return (next < 0 ? tail : tail.slice(0, next)).replace(/^export /, '');
}

export function compilePayload(source, original, evidenceSource, resolverSource) {
  // Same function extraction and 16-state table compilation as Phases 9 and 10, without importing their writers.
  const evidenceFunctions = ['normalizeAnchor', 'issueApplies', 'targetIdentityIssue', 'hardIssue', 'sourceIssue', 'directGroups'];
  const resolverFunctions = ['preserveSelectedLineDiameter', 'resolveMaterial'];
  const functions = [...evidenceFunctions.map(name => exportedFunction(evidenceSource, name)),
    ...resolverFunctions.map(name => exportedFunction(resolverSource, name))].join('\n');
  const resolveMaterial = vm.runInNewContext(`(function(){
    const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
    const unique=a=>[...new Set(a)]; const ROUTE_VERSION='phase5-offline-v1';
    ${functions}\nreturn resolveMaterial;})()`, { structuredClone }, { timeout: 10000 });
  const plans = [], interned = new Map();
  function compile(context, material) {
    return Array.from({ length: 16 }, (_, mask) => {
      const resolved = resolveMaterial(context, material, { effective_K_yd_mm2: mask & 1 ? 1 : null,
        mono_derived_braid: !!(mask & 2), basis: { actualLineEstimate: mask & 4 ? { anchors: [] } : null }, pe_route: !!(mask & 8) }, null);
      const basis = resolved.reelBasis, lower = resolved.candidates.find(row => ['M5', 'B2', 'B3'].includes(row.route));
      const plan = plain({ route: basis.route, eligibility: basis.eligibility, source_ids: basis.source_ids, warnings: basis.warnings,
        blocking: !!basis.blocking_issues.length,
        review_ids: [...new Set([...basis.blocking_issues.flatMap(row => row.review_id ? [row.review_id] : []), ...(lower?.review_ids ?? [])])],
        compatibility: lower ? pick(lower, ['route', 'state', 'source_ids', 'review_ids']) : null });
      const key = JSON.stringify(plan);
      if (!interned.has(key)) { interned.set(key, plans.length); plans.push(plan); }
      return interned.get(key);
    });
  }
  return {
    schema_version: 1, resolver_version: original.resolver_version, data_version: original.data_version, engine_version: original.engine_version,
    plans,
    reels: source.contexts.map(context => ({
      reel: pick(context.reel, ['id', 'sku', 'brand', 'reel_type', 'generation', 'market_region', 'capacity_yards', 'rated_line_diameter_in', 'braid_capacity_note']),
      inventory_id: context.inventory_id,
      regions: Object.fromEntries(['mono', 'braid'].map(material => [material, [...new Set(context.evidence
        .filter(row => row.decision.state === 'eligible_verified' && row.evidence.material === material).map(row => row.evidence.region))]])),
      plans: { mono: compile(context, 'mono'), braid: compile(context, 'braid') }
    })),
    lines: source.lines.map(line => pick(line, ['id', 'type', 'brand', 'model', 'lb', 'dia_in', 'dia_mm'])),
    charts: source.charts.map(chart => ({
      ...pick(chart, ['case_id', 'reel_id', 'sku', 'material', 'phase5_route', 'source_ids', 'region', 'convention', 'agreement']),
      anchors: chart.anchors.map(anchor => ({ ...pick(anchor, ['anchor_id', 'diameter_mm', 'capacity_yards', 'evidence_ids']),
        originals: anchor.originals.map(row => pick(row, ['evidence_id', 'source_id', 'original'])),
        rounding: pick(anchor.rounding, ['diameter', 'length', 'strict_display_K_interval']) }))
    }))
  };
}

export function normalizeEligibility(row) {
  assert.equal(row.recommendation_eligible, false, `${row.id}: recommendation opt-out required`);
  assert(row.calibration_eligible === false || (row.calibration_eligible === undefined && row.reference_calibration_eligible === false),
    `${row.id}: calibration opt-out required`);
  assert(row.reference_calibration_eligible === undefined || row.reference_calibration_eligible === false,
    `${row.id}: contradictory legacy calibration flag`);
  const normalized = { ...row, calibration_eligible: false };
  delete normalized.reference_calibration_eligible;
  return normalized;
}

export function reviewedRecord(line, document) {
  const id = line.evidence_review?.row_id ?? line.id;
  const rows = document.admitted_rows ?? document.rows;
  assert(Array.isArray(rows), 'Evidence must contain admitted_rows or rows.');
  const matches = rows.filter(row => (row.row_id ?? row.id) === id);
  assert.equal(matches.length, 1, `Exactly one reviewed record required: ${line.id}`);
  const row = matches[0];
  assert(row.status === 'admitted' || /^verified(?:-|$)/.test(row.status ?? document.status ?? ''), `Unadmitted evidence row: ${id}`);
  assert(!(document.held_rows ?? []).some(held => (held.row_id ?? held.id) === id), `Held evidence row cannot be admitted: ${id}`);
  return row;
}

export function verifyPublishedDiameter(line) {
  const printed = line.published_diameter;
  assert(printed && (printed.inches || printed.millimeters), `${line.id}: manufacturer numeric diameter required`);
  assert(Number.isFinite(line.dia_in) && line.dia_in > 0 && Number.isFinite(line.dia_mm) && line.dia_mm > 0);
  const hasInches = printed.inches !== null && printed.inches !== undefined;
  const hasMillimeters = printed.millimeters !== null && printed.millimeters !== undefined;
  assert.equal(line.dia_in, hasInches ? Number(printed.inches) : Number(printed.millimeters) / 25.4);
  assert.equal(line.dia_mm, hasMillimeters ? Number(printed.millimeters) : Number(printed.inches) * 25.4);
  const allowedBasis = hasInches && hasMillimeters ? ['published-pair'] : hasInches ? ['published-inches'] : ['published-mm', 'published-millimeters'];
  assert(allowedBasis.includes(line.diameter_basis), `${line.id}: diameter basis contradicts printed units`);
  if (!hasInches || !hasMillimeters) {
    const conversion = line.diameter_unit_conversion;
    assert(conversion?.note, `${line.id}: derived units need explicit provenance`);
    assert.equal(printed[hasInches ? 'millimeters' : 'inches'], null, 'Unprinted values must remain null, not invented specifications.');
    assert.equal(conversion.source_unit, hasInches ? 'in' : 'mm');
    assert.equal(conversion.derived_unit, hasInches ? 'mm' : 'in');
    assert.equal(conversion.factor, hasInches ? 25.4 : 1 / 25.4);
  }
}

export function verifyReviewedProduct(line, row, document) {
  verifyPublishedDiameter(line);
  if (row.status === undefined) {
    assert.deepEqual(normalizeEligibility(line), normalizeEligibility(row), `Verified row differs from catalog: ${line.id}`);
    return;
  }
  assert.equal(row.status, 'admitted');
  const reviewedNames = {
    'Diamond Fishing Products|Diamond Generation 3 Hollow Core Braid': ['Diamond', 'Generation 3 Hollow Core'],
    'Berkley|ProSpec\u00ae Chrome Premium Hollow Braid': ['Berkley', 'ProSpec Chrome Premium Hollow Braid'],
    'Jerry Brown / JB Line One|Hollow Core Spliceable Braided Fishing Line': ['Jerry Brown', 'Line One Hollow'],
    'Tasline|Tasline X12 Hollow Elite Braid': ['Tasline', 'X12 Hollow Elite Braid']
  };
  const [brand, model] = reviewedNames[`${row.brand}|${row.model}`] ?? [row.brand, row.model];
  assert.equal(line.brand, brand, `${line.id}: brand`); assert.equal(line.lb, row.lb);
  if (row.id) assert.equal(line.id, row.id);
  if (model) assert.equal(line.model, model);
  const diameter = row.diameter ?? row;
  assert.equal(line.dia_in, diameter.dia_in ?? diameter.dia_mm / 25.4);
  assert.equal(line.dia_mm, diameter.dia_mm ?? diameter.dia_in * 25.4);
  assert.deepEqual(line.published_diameter, row.published_diameter ?? {
    inches: diameter.dia_in_printed ?? diameter.inch_printed ?? null,
    millimeters: diameter.dia_mm_printed ?? diameter.mm_printed ?? null
  });
  if ('carriers' in row || 'strands' in row) assert.equal(line.strands, row.carriers ?? row.strands);
  if (row.manufacturer_product_url) assert.equal(line.product_source_url, row.manufacturer_product_url);
  if (row.manufacturer_url) assert.equal(line.product_source_url, row.manufacturer_url);
  if (row.diameter_evidence) assert(row.diameter_evidence.some(source => source.source_url === line.diameter_source_url));
  if (diameter.source_id && document) assert.equal(line.diameter_source_url, document.sources.find(source => source.id === diameter.source_id)?.requested_url);
  const packageIdentity = item => {
    const url = item.source_url ?? item.retail_variant_url ?? item.url;
    assert(item.sku && url, `Exact SKU and package URL required: ${line.id}`);
    assert(item.status === undefined || item.status === 'admitted', `Held package: ${item.sku}`);
    const unit = item.source_length_unit ?? item.length_unit ?? 'yd';
    assert(['yd', 'm'].includes(unit), `Unsupported package unit: ${unit}`);
    if (unit === 'm' && item.yards !== undefined) assert.equal(item.yards, item.meters / 0.9144);
    return { yards: item.yards ?? (unit === 'm' ? item.length_value / 0.9144 : item.length_value),
      meters: unit === 'm' ? item.meters ?? item.length_value : null, color: item.color ?? item.color_printed ?? null,
      sku: item.sku, variant_id: item.variant_id == null ? null : String(item.variant_id), source_url: url };
  };
  const order = packages => packages.map(packageIdentity).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b), 'en'));
  assert.deepEqual(order(line.retail_packages), order(row.retail_packages), `Unverified package change: ${line.id}`);
  assert.deepEqual(line.spool_sizes_yd, [...new Set(line.retail_packages.map(item => item.yards))].sort((a, b) => a - b));
  normalizeEligibility(line);
}

export function prepareOfflineCore(source) {
  const start = source.indexOf('  function braidCatalogDiameterData(lineCatalog) {');
  const end = source.indexOf('  function interpolateDiameterPoints(', start);
  assert(start >= 0 && end > start, 'Frozen calibration function boundary changed; manual review required.');
  const body = source.slice(start, end), marker = '      if (!isBraidLine(line)) return;';
  assert.equal(body.split(marker).length, 2, 'Calibration guard must occur exactly once in the frozen catalog collector.');
  assert(!/\b(?:reference_calibration_eligible|calibration_eligible)\b/.test(body), 'Frozen core already has eligibility logic; do not patch twice.');
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const inserted = `${newline}      if (line.calibration_eligible === false || line.reference_calibration_eligible === false) return;`;
  const offset = start + body.indexOf(marker) + marker.length;
  const patched = source.slice(0, offset) + inserted + source.slice(offset);
  assert.equal(patched.slice(0, offset) + patched.slice(offset + inserted.length), source);
  return { source: patched, patch: { mode: 'offline', activation: false, user_authorized: true,
    function: 'braidCatalogDiameterData', inserted_text: inserted, insertion_offset: offset,
    original_engine_sha256: sha(source), candidate_engine_sha256: sha(patched),
    scope: 'One catalog-eligibility guard only. All numerical expressions, exported functions, constants, selected-line identity, source plans, charts and holds are untouched. No current-engine substitution or warning helper is imported.' } };
}

export function verifyCorePreservation(original, candidate) {
  assert.deepEqual(Object.keys(candidate), Object.keys(original), 'Frozen export surface changed.');
  let functions = 0;
  for (const [key, value] of Object.entries(original)) {
    if (typeof value === 'function') { assert.equal(candidate[key].toString(), value.toString(), `Exported function changed: ${key}`); functions++; }
    else assert.deepEqual(plain(candidate[key]), plain(value), `Exported constant changed: ${key}`);
  }
  return functions;
}

export function calibrationAudit(core, before, after) {
  const selected = before.lines.find(line => line.id === 'powerpro-spectra-braid-20') ?? before.lines.find(line => line.type === 'Braid');
  assert(selected, 'A real existing braid control is required.');
  const enabledCatalog = after.lines.map((line, index) => index < before.lines.length ? line
    : { ...line, calibration_eligible: true, reference_calibration_eligible: true, recommendation_eligible: true });
  const result = { selected_line_id: selected.id, reels_checked: before.reels.length, changed_basis_count: 0,
    opt_out_versus_enabled_changes: 0, examples: [] };
  const beforeHash = createHash('sha256'), afterHash = createHash('sha256');
  for (const { reel } of before.reels) {
    const a = plain(core.capacityBasisForActualLine(reel, selected, before.lines));
    const b = plain(core.capacityBasisForActualLine(reel, selected, after.lines));
    const c = plain(core.capacityBasisForActualLine(reel, selected, enabledCatalog));
    beforeHash.update(JSON.stringify([reel.id, a]) + '\n');
    afterHash.update(JSON.stringify([reel.id, b]) + '\n');
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      result.changed_basis_count++;
      if (result.examples.length < 12) result.examples.push({ reel_id: reel.id, before: a, candidate: b });
    }
    if (JSON.stringify(b) !== JSON.stringify(c)) result.opt_out_versus_enabled_changes++;
  }
  return { ...result, before_sha256: beforeHash.digest('hex'), candidate_sha256: afterHash.digest('hex') };
}

export async function buildCandidate({ evidenceFiles = [], write = true } = {}) {
  assertIsolation();
  const protectedBefore = protectedSnapshot(), artifacts = new Map(), inputs = new Map();
  const readInput = (scope, name) => {
    const base = scope === 'parent' ? parent : root;
    const file = contained(base, path.resolve(base, name));
    const key = `${scope}/${slash(path.relative(base, file))}`;
    if (!inputs.has(key)) inputs.set(key, fs.readFileSync(file));
    return inputs.get(key);
  };
  const inputJson = (scope, name) => JSON.parse(readInput(scope, name));
  const add = (name, value) => artifacts.set(name, Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n'));
  const baselineBytes = readInput('checkout', 'data/capacity-production/capacity-runtime.json');
  const baseline = JSON.parse(baselineBytes);
  const resolverBytes = readInput('checkout', 'js/capacity-resolver.js'), resolverSource = resolverBytes.toString('utf8');
  const originalManifest = manifestOf(resolverSource);
  assert.equal(sha(baseline), originalManifest.value.data_sha256, 'Existing production seal is invalid.');
  assert.equal(sha(baselineBytes), sha(baseline), 'Existing payload serialization differs from its seal.');

  const p9Manifest = inputJson('parent', `${phase9}/build-manifest.json`);
  const p10Manifest = inputJson('parent', `${phase10}/build-manifest.json`);
  const p10Baseline = inputJson('parent', `${phase10}/baseline.json`);
  const payloadBytes = readInput('parent', `${phase9}/payload.json`), payload = JSON.parse(payloadBytes);
  assert.equal(sha(payloadBytes), originalManifest.value.phase9_payload_sha256);
  assert.equal(sha(payloadBytes), p9Manifest.payload_sha256);
  for (const name of ['payload.json', 'build-manifest.json', 'replay-results.jsonl']) {
    const relative = `${phase9}/${name}`;
    assert.equal(sha(readInput('parent', relative)), p10Baseline.files.find(row => row.path === relative)?.sha256, `Phase 10 input seal: ${name}`);
  }
  for (const key of ['version', 'data_sha256', 'engine_version', 'engine_sha256', 'phase9_payload_sha256']) {
    assert.equal(originalManifest.value[key], p10Manifest[key], `Frozen manifest mismatch: ${key}`);
  }
  assert.equal(payload.production_enabled, false);
  for (const source of p9Manifest.sources) assert.equal(sha(readInput('parent', source.path)), source.sha256, `Phase 9 source changed: ${source.path}`);
  const evidenceSource = readInput('parent', `${phases}/phase-5-2026-09-26/evidence.mjs`).toString('utf8');
  const decisionSource = readInput('parent', `${phases}/phase-5-2026-09-26/resolver.mjs`).toString('utf8');
  const regenerated = compilePayload(payload, baseline, evidenceSource, decisionSource);
  assert.deepEqual(regenerated, baseline, 'Reproduced Phase 10 payload must exactly equal the frozen production payload.');
  const extension = readInput('parent', 'outputs/tier3-capacity-research/phase-11-2026-09-27/before/js/calculator-capacity-test-only.js');
  assert.equal(sha(extension), p10Manifest.extraction.sha256, 'Frozen numeric extraction changed.');
  const extensionSource = extension.toString('utf8');
  const numeric = p10Manifest.extraction.functions.map(name => {
    const start = extensionSource.indexOf(`function ${name}(`);
    assert(start >= 0, name);
    const tail = extensionSource.slice(start), end = tail.indexOf('\n}');
    assert(end >= 0, name);
    return tail.slice(0, end + 2);
  }).join('\n');
  const body = readInput('parent', `${phase10}/resolver-body.js`).toString('utf8');
  const regeneratedResolver = `/* Generated: Phase 10 capacity-only. Public activation is OFF. */\n(function(global){'use strict';\nconst MANIFEST=${JSON.stringify(originalManifest.value)};\n${numeric}\n${body}\n})(window);\n`;
  assert.equal(sha(regeneratedResolver.replaceAll('\r\n', '\n')), sha(resolverSource.replaceAll('\r\n', '\n')),
    'Existing resolver must reproduce from the sealed numeric functions and Phase 10 body (allowing only checkout CRLF conversion).');
  const coreBytes = readInput('parent', `${phases}/phase-5-2026-09-26/frozen/calculator-core.js`);
  assert.equal(sha(coreBytes), originalManifest.value.engine_sha256, 'Use only the genuinely frozen engine, not the current core.');
  const frozenRuntime = loadRuntime(coreBytes.toString('utf8'), resolverSource);
  await frozenRuntime.api.create(baseline, frozenRuntime.core);

  const catalogBytes = readInput('checkout', 'data/lines.json'), catalog = JSON.parse(catalogBytes);
  const previousIds = new Set(baseline.lines.map(line => line.id));
  assert.equal(new Set(catalog.map(line => line.id)).size, catalog.length, 'Duplicate catalog IDs.');
  const additions = catalog.filter(line => line.construction === 'hollow-core' && !previousIds.has(line.id));
  assert(additions.length, 'No new hollow-core records are present in data/lines.json.');
  const candidateLinesName = 'outputs/offshore-hollow-core-2026-12-10/candidate-lines.json';
  const admittedCandidates = readInput('checkout', candidateLinesName);
  assert.deepEqual(JSON.parse(admittedCandidates), additions, 'candidate-lines.json must exactly match the newly admitted catalog records.');
  add('reference/candidate-lines.json', admittedCandidates);
  const admissionName = `${research}/admission-manifest.json`;
  const admissionBytes = fs.existsSync(path.join(root, admissionName)) ? readInput('checkout', admissionName) : null;
  const admissionManifest = admissionBytes ? JSON.parse(admissionBytes) : null;
  if (admissionManifest) {
    assert.equal(admissionManifest.productionApproved, false);
    assert.equal(admissionManifest.catalogSha256, sha(catalog), 'Admission manifest is stale; rerun final admission before building.');
    assert.deepEqual(admissionManifest.ids, additions.map(line => line.id));
    assert.equal(admissionManifest.addedRecords, additions.length);
    add('reference/admission-manifest.json', admissionBytes);
  }
  const documents = [...new Set([
    ...fs.readdirSync(path.join(root, research)).filter(name => /^verified-.*\.json$/.test(name)).map(name => `${research}/${name}`),
    ...(admissionManifest?.evidence ?? []).map(source => source.file),
    ...additions.flatMap(line => line.evidence_review?.file ? [line.evidence_review.file] : []),
    ...evidenceFiles
  ])].sort();
  const verified = new Map();
  for (const name of documents) {
    const bytes = readInput('checkout', name), document = JSON.parse(bytes);
    const admittedDocument = admissionManifest?.evidence.find(source => source.file === name);
    if (admittedDocument) assert.equal(sha(bytes), admittedDocument.sha256, `Admission evidence hash mismatch: ${name}`);
    else assert(/^verified(?:-|$)/.test(document.status ?? ''), `Evidence document must be verified or sealed by the admission manifest: ${name}`);
    const matching = additions.filter(line => line.evidence_review ? line.evidence_review.file === name
      : (document.rows ?? []).some(row => row.id === line.id));
    if (!matching.length) continue;
    const sources = (document.evidenceFiles ?? document.sources ?? []).map(source => ({
      id: source.id,
      file: source.file ?? source.source_file ?? (source.body_file ? path.posix.join(path.posix.dirname(name), source.body_file) : undefined),
      sha256: source.sha256, url: source.url ?? source.requested_url, bytes: source.bytes,
      hash_origin: 'review_document',
      checkedAt: source.checkedAt ?? source.completed_at, http_status: source.http_status ?? (typeof source.status === 'number' ? source.status : undefined)
    })).filter(source => source.file && source.sha256);
    assert(sources.length, `No saved hashed evidence: ${name}`);
    for (const file of document.supplementary_evidence ?? []) {
      assert.equal(typeof file, 'string', 'Supplementary evidence must name a saved local artifact.');
      if (sources.some(source => source.file === file)) continue;
      const supplementary = readInput('checkout', file);
      sources.push({ file, sha256: sha(supplementary), bytes: supplementary.length,
        hash_origin: 'candidate_snapshot_of_review_listed_supplement', independent_manufacturer_source: false,
        review_document_sha256: sha(bytes) });
    }
    for (const source of sources) {
      assert(/^[0-9a-f]{64}$/.test(source.sha256), `Invalid evidence hash: ${source.file}`);
      const bytes = readInput('checkout', source.file);
      assert.equal(sha(bytes), source.sha256, `Evidence hash mismatch: ${source.file}`);
      if (source.bytes !== undefined) assert.equal(bytes.length, source.bytes);
      add(`evidence/${source.file}`, bytes);
    }
    add(`evidence/${name}`, bytes);
    for (const line of matching) {
      const row = reviewedRecord(line, document);
      verifyReviewedProduct(line, row, document);
      const referenced = [...(row.diameter_evidence_files ?? []), ...(row.diameter_evidence ?? []).map(source => source.source_file),
        ...(row.retail_packages ?? []).flatMap(item => [...(item.evidence_files ?? []), ...(item.evidence ?? []).map(source => source.source_file)])];
      for (const id of [row.diameter?.source_id, ...(row.retail_packages ?? []).flatMap(item => item.source_ids ?? [])].filter(Boolean)) {
        const source = sources.find(source => source.id === id);
        assert(source, `Unhashed supporting source ID: ${id}`);
        referenced.push(source.file);
      }
      assert(!referenced.length || referenced.some(file => sources.find(source => source.file === file)?.hash_origin === 'review_document'),
        `Supplementary artifacts cannot be the only evidence for ${line.id}`);
      for (const file of new Set(referenced)) {
        const source = sources.find(source => source.file === file);
        assert(source, `Unhashed supporting evidence: ${file}`);
        assert(source.http_status === undefined || source.http_status >= 200 && source.http_status < 300, `Failed source cannot support admission: ${file}`);
      }
      assert(!verified.has(line.id), `Ambiguous verified records for ${line.id}`);
      verified.set(line.id, { row, document: name, document_sha256: sha(bytes), sources });
    }
  }
  const newLines = additions.map(row => {
    const admission = verified.get(row.id);
    assert(admission, `No verified, hashed evidence record for ${row.id}; do not invent a custom line.`);
    verifyReviewedProduct(row, admission.row);
    assert.equal(row.type, 'Braid');
    assert(row.brand && row.model && row.lb > 0 && row.dia_in > 0 && row.dia_mm > 0, `Incomplete product identity or diameter: ${row.id}`);
    assert(!row.custom_line && !row.generic_recommendation, `${row.id}: catalog products cannot be custom or generic`);
    assert(!row.sealed_provenance && !row.provenance_sha256, `${row.id}: reserved seal metadata already exists`);
    const provenance = { catalog: 'data/lines.json', catalog_sha256: sha(catalogBytes), catalog_record_sha256: sha(row),
      verified_record_sha256: sha(admission.row), evidence_document: admission.document, evidence_document_sha256: admission.document_sha256,
      admission_manifest_sha256: admissionBytes ? sha(admissionBytes) : null,
      evidence_files: admission.sources.map(source => pick(source, ['id', 'file', 'sha256', 'url', 'checkedAt', 'http_status',
        'hash_origin', 'independent_manufacturer_source', 'review_document_sha256'])) };
    return { ...row, calibration_eligible: false, sealed_provenance: provenance, provenance_sha256: sha(provenance) };
  });
  const provenance = { mode: 'offline', activation: false, production_enabled: false,
    original_phase9_payload_sha256: sha(payloadBytes), original_runtime_sha256: sha(baselineBytes),
    added_line_ids: newLines.map(line => line.id), calibration_alias_policy: 'Legacy reference_calibration_eligible=false is accepted only when calibration_eligible is absent; canonical false is retained in the candidate.' };
  const candidatePayload = { ...payload, lines: [...payload.lines, ...newLines], offline_candidate: provenance };
  const candidate = compilePayload(candidatePayload, baseline, evidenceSource, decisionSource);
  candidate.lines = [...candidate.lines.slice(0, baseline.lines.length), ...newLines];
  candidate.offline_candidate = provenance;
  for (const key of ['reels', 'plans', 'charts']) assert.deepEqual(candidate[key], baseline[key]);
  assert.deepEqual(candidate.lines.slice(0, baseline.lines.length), baseline.lines);
  const packed = JSON.stringify(candidate), researchPacked = JSON.stringify(candidatePayload);
  const offlineCore = prepareOfflineCore(coreBytes.toString('utf8'));
  const manifest = { ...originalManifest.value, data_sha256: sha(packed), phase9_payload_sha256: sha(researchPacked),
    engine_sha256: sha(offlineCore.source),
    offline_candidate: { production_enabled: false, activation: false, diagnostic_only: true, provenance_sha256: sha(provenance),
      original_engine_sha256: sha(coreBytes), engine_patch_sha256: sha(offlineCore.patch) } };
  const candidateResolver = resolverSource.replace(originalManifest.text, `const MANIFEST=${JSON.stringify(manifest)};`);
  const candidateRuntime = loadRuntime(offlineCore.source, candidateResolver);
  const unchangedExportedFunctions = verifyCorePreservation(frozenRuntime.core, candidateRuntime.core);
  await candidateRuntime.api.create(candidate, candidateRuntime.core);
  const unfiltered = calibrationAudit(frozenRuntime.core, baseline, candidate);
  const calibration = calibrationAudit(candidateRuntime.core, baseline, candidate);
  calibration.offline_eligibility_filter_applied = true;
  const blockers = [];
  if (calibration.changed_basis_count) blockers.push({
    code: 'CALIBRATION_OPT_OUT_REGRESSION',
    message: 'The permitted offline eligibility guard did not preserve the old calibration basis. No further formula or hold changes are allowed.',
    changed_basis_count: calibration.changed_basis_count, opt_out_versus_enabled_changes: calibration.opt_out_versus_enabled_changes
  });
  add('candidate/capacity-runtime.json', packed);
  add('candidate/capacity-resolver.js', candidateResolver);
  add('candidate/calculator-core.js', offlineCore.source);
  add('engine-patch.json', offlineCore.patch);
  add('candidate/research-payload.json', researchPacked);
  add('baseline/capacity-runtime.json', baselineBytes);
  add('baseline/capacity-resolver.js', resolverBytes);
  add('frozen/calculator-core.js', coreBytes);
  add('reference/phase5-evidence.mjs', evidenceSource);
  add('reference/phase5-resolver.mjs', decisionSource);
  for (const [label, file] of [['phase9-build.mjs', `${phase9}/build.mjs`], ['phase10-build.mjs', `${phase10}/build.mjs`],
    ['phase9-build-manifest.json', `${phase9}/build-manifest.json`], ['phase10-build-manifest.json', `${phase10}/build-manifest.json`]]) {
    add(`reference/${label}`, readInput('parent', file));
  }
  add('reference/catalog.json', catalogBytes);
  add('reference/current-calculator-core.js', readInput('checkout', 'js/calculator-core.js'));
  add('reference/capacity-config.js', readInput('checkout', 'js/capacity-config.js'));
  add('reference/capacity-service.js', readInput('checkout', 'js/capacity-service.js'));
  add('reference/capacity-adapters.js', readInput('checkout', 'js/capacity-adapters.js'));
  for (const file of ownedScripts) readInput('checkout', file);
  add('calibration-audit.json', calibration);
  add('unfiltered-calibration-audit.json', unfiltered);
  add('protected-files.json', protectedBefore);
  const artifactRows = [...artifacts].map(([name, bytes]) => ({ path: name, bytes: bytes.length, sha256: sha(bytes) }));
  const buildManifest = { schema_version: 1, mode: 'offline', activation: false, production_enabled: false,
    status: blockers.length ? 'blocked' : 'awaiting_exhaustive_verification', diagnostic_only: true, ready_for_activation: false,
    blockers, manifest, source_tables_reproduced: baseline.reels.length * 2 * 16,
    engine_patch: offlineCore.patch, unchanged_exported_functions: unchangedExportedFunctions,
    counts: { reels: baseline.reels.length, plans: baseline.plans.length, charts: baseline.charts.length, current_catalog_lines: catalog.length,
      original_lines: baseline.lines.length, added_lines: newLines.length, candidate_lines: candidate.lines.length },
    added_line_ids: newLines.map(line => line.id), evidence_documents: documents,
    version_policy: 'Retain frozen API/data versions for exact-output regression comparison only. Distinct SHA-256 seals and offline-only metadata identify this diagnostic candidate; no release pointer is emitted.',
    inputs: [...inputs].map(([file, bytes]) => ({ path: file, bytes: bytes.length, sha256: sha(bytes) })), artifacts: artifactRows,
    commands: ['node scripts/offshore-hollow-core/build-sealed-candidate.mjs', 'node scripts/offshore-hollow-core/test-sealed.mjs'],
    evidence_contract: 'Read the catalog-matched admission-manifest.json, candidate-lines.json, exact evidence_review pointers, and verified-*.json. Require admitted/verified identity, original printed diameter(s), explicit exact conversions for unprinted units, exact packages, and hashed saved sources. --evidence can add verified documents. Rebuild and rerun after final admission; count is never hard-coded. No network access.' };
  add('build-manifest.json', buildManifest);
  add('README.txt', [
    'OFFLINE ONLY. NO ACTIVATION. DIAGNOSTIC CANDIDATE, NOT A RELEASE.',
    `Build status: ${buildManifest.status}. ${newLines.length} verified hollow-core records added to ${baseline.lines.length} frozen line records.`,
    ...blockers.map(blocker => `${blocker.code}: ${blocker.message}`),
    'The original generators were read as references, never imported or executed. Their math and source/hold decision tables are preserved.',
    `The offline frozen-core copy has exactly one user-authorized eligibility guard. ${unchangedExportedFunctions} original exported function bodies and all constants are unchanged; engine-patch.json records the complete reversible delta and both hashes.`,
    'The current public core is not substituted. No warning helper, formula change, version rewrite, catalog filtering wrapper or custom-line disguise is introduced.',
    'Run test-sealed.mjs for exhaustive exact-output parity, identity, tamper, hold, provenance and OFF-switch checks.',
    'Exit 2 means a genuine safety blocker. Exit 1 means a build or test error. Neither means ready or activated.',
    'Candidate runtime seals are checksums, not authorization to publish. Production data, resolver, config and release pointers are not written.',
    ''
  ].join('\n'));
  assert.deepEqual(protectedSnapshot(), protectedBefore, 'Protected inputs changed during the build.');
  for (const [key, bytes] of inputs) {
    const boundary = key.startsWith('parent/') ? parent : root;
    assert.equal(sha(fs.readFileSync(path.join(boundary, key.slice(key.indexOf('/') + 1)))), sha(bytes), `Input changed during build: ${key}`);
  }
  if (write) {
    // Invalidate any older verification result before writing a new candidate.
    writeOutput('test-results.json', { mode: 'offline', activation: false, status: 'not_run', candidate_sha256: sha(packed) });
    writeOutput('TEST-REPORT.txt', 'OFFLINE ONLY. NO ACTIVATION. New candidate written; exhaustive verification has not run for this seal.\n');
    for (const [name, value] of artifacts) writeOutput(name, value);
    writeOutput('files-changed.json', { mode: 'offline', activation: false, code_files: ownedScripts,
      output_directory: slash(path.relative(root, output)), generated_files: [...artifacts.keys(), 'test-results.json', 'files-changed.json'].sort() });
  }
  assert.deepEqual(protectedSnapshot(), protectedBefore, 'Protected production files changed.');
  return buildManifest;
}

async function main() {
  const evidenceFiles = [];
  for (let i = 2; i < process.argv.length; i++) {
    assert.equal(process.argv[i], '--evidence', `Unknown argument: ${process.argv[i]}`);
    assert(process.argv[i + 1], '--evidence requires a checkout-relative JSON path');
    evidenceFiles.push(process.argv[++i]);
  }
  const result = await buildCandidate({ evidenceFiles });
  console.log(JSON.stringify({ mode: 'OFFLINE', activation: false, status: result.status, counts: result.counts,
    blockers: result.blockers, manifest: slash(path.relative(root, path.join(output, 'build-manifest.json'))) }, null, 2));
  if (result.blockers.length) process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.stack); process.exitCode = 1;
    try {
      writeOutput('test-results.json', { mode: 'offline', activation: false, status: 'build_failed', error: error.stack });
      writeOutput('TEST-REPORT.txt', `OFFLINE ONLY. NO ACTIVATION. Build failed; previous verification is invalid.\n${error.stack}\n`);
    } catch { /* Preserve the original error if the output boundary is unavailable. */ }
  });
}
