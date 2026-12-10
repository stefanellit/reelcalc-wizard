import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { root, output, parent, ownedScripts, assertIsolation, outputPath, writeOutput, sha, plain, buildCandidate,
  walk, protectedSnapshot, manifestOf, loadRuntime, compilePayload, normalizeEligibility, calibrationAudit,
  reviewedRecord, verifyReviewedProduct, verifyPublishedDiameter, prepareOfflineCore, verifyCorePreservation } from './build-sealed-candidate.mjs';

const read = name => fs.readFileSync(path.join(output, name), 'utf8');
const json = name => JSON.parse(read(name));
const equivalent = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function jsonl(name) {
  const file = outputPath(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'w');
  const hash = createHash('sha256');
  let count = 0;
  return {
    write(value) { const text = JSON.stringify(value) + '\n'; fs.writeSync(fd, text); hash.update(text); count++; },
    close() { fs.closeSync(fd); return { path: name, rows: count, sha256: hash.digest('hex') }; }
  };
}

function fieldsChanged(before, after) {
  return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(key => !equivalent(before[key], after[key])).map(key => [key, { before: before[key], candidate: after[key] }]));
}

export async function verifyCandidate() {
  assertIsolation();
  const protectedBefore = protectedSnapshot(), build = json('build-manifest.json');
  const checks = [], blockers = [...build.blockers], failures = [], details = [];
  const report = { mode: 'offline', activation: false, production_enabled: false, ready_for_activation: false,
    status: 'running', candidate_sha256: build.manifest.data_sha256, checks, blockers, failures, details };
  writeOutput('test-results.json', report);
  async function check(name, fn) {
    try { const detail = await fn(); checks.push({ name, status: 'passed', ...(detail ? { detail } : {}) }); }
    catch (error) { checks.push({ name, status: 'failed', error: error.message }); failures.push({ check: name, error: error.stack }); }
    writeOutput('test-results.json', report);
  }
  await check('Offline boundary, artifact checksums and unchanged protected files', () => {
    assert.equal(build.mode, 'offline'); assert.equal(build.activation, false); assert.equal(build.production_enabled, false);
    assert.equal(build.ready_for_activation, false); assert.equal(build.diagnostic_only, true);
    assert.deepEqual(protectedBefore, json('protected-files.json'));
    for (const artifact of build.artifacts) {
      const bytes = fs.readFileSync(outputPath(artifact.path));
      assert.equal(bytes.length, artifact.bytes, artifact.path); assert.equal(sha(bytes), artifact.sha256, artifact.path);
    }
    for (const input of build.inputs) {
      const scope = input.path.slice(0, input.path.indexOf('/')), relative = input.path.slice(input.path.indexOf('/') + 1);
      assert(['checkout', 'parent'].includes(scope));
      const base = scope === 'parent' ? parent : root, file = path.resolve(base, relative);
      assert(!path.relative(base, file).startsWith('..'));
      assert.equal(sha(fs.readFileSync(file)), input.sha256, `Input changed; rebuild candidate: ${input.path}`);
    }
    return { artifacts: build.artifacts.length, inputs: build.inputs.length, protected_files: Object.keys(protectedBefore).length };
  });
  if (failures.length) {
    report.status = 'failed'; writeOutput('test-results.json', report); return report;
  }
  await check('Deterministic rebuild and restricted output boundaries', async () => {
    const rebuilt = await buildCandidate({ evidenceFiles: build.evidence_documents, write: false });
    assert.deepEqual(rebuilt, build, 'Identical local inputs must reproduce the entire manifest and every artifact checksum.');
    for (const escape of ['../not-owned.json', '../../data/lines.json', path.join(parent, 'js/capacity-resolver.js')]) {
      assert.throws(() => outputPath(escape), /Path escapes/);
    }
    const valid = { id: 'eligibility-validation-only', recommendation_eligible: false, reference_calibration_eligible: false };
    assert.equal(normalizeEligibility(valid).calibration_eligible, false);
    assert.equal(normalizeEligibility({ ...valid, reference_calibration_eligible: undefined, calibration_eligible: false }).calibration_eligible, false);
    assert.throws(() => normalizeEligibility({ ...valid, calibration_eligible: true }), /opt-out/);
    assert.throws(() => normalizeEligibility({ ...valid, recommendation_eligible: true }), /opt-out/);
    assert.throws(() => normalizeEligibility({ ...valid, reference_calibration_eligible: true, calibration_eligible: false }), /contradictory/);
    return { artifacts_reproduced: rebuilt.artifacts.length, manifest_sha256: sha(build), boundary_escapes_rejected: 3 };
  });
  const before = json('baseline/capacity-runtime.json'), candidate = json('candidate/capacity-runtime.json');
  const payload = json('candidate/research-payload.json'), newLines = candidate.lines.slice(before.lines.length);
  const coreSource = read('frozen/calculator-core.js'), candidateCoreSource = read('candidate/calculator-core.js');
  const originalSource = read('baseline/capacity-resolver.js'), candidateSource = read('candidate/capacity-resolver.js');
  const oldRuntime = loadRuntime(coreSource, originalSource), newRuntime = loadRuntime(candidateCoreSource, candidateSource);
  const oldResolver = await oldRuntime.api.create(before, oldRuntime.core), newResolver = await newRuntime.api.create(candidate, newRuntime.core);
  const oldManifest = manifestOf(originalSource), newManifest = manifestOf(candidateSource);

  await check('Existing seal generation, source tables, evidence and mathematics preserved', () => {
    assert.equal(sha(candidate), newManifest.value.data_sha256);
    assert.equal(sha(payload), newManifest.value.phase9_payload_sha256);
    assert.deepEqual(newManifest.value, build.manifest);
    assert.equal(sha(coreSource), oldManifest.value.engine_sha256);
    assert.equal(newManifest.value.engine_sha256, sha(candidateCoreSource));
    assert.equal(newManifest.value.offline_candidate.original_engine_sha256, oldManifest.value.engine_sha256);
    assert.equal(newManifest.value.engine_version, oldRuntime.core.ENGINE_VERSION);
    assert.equal(originalSource.replace(oldManifest.text, ''), candidateSource.replace(newManifest.text, ''), 'Only manifest data may change in the resolver.');
    const { offline_candidate, ...recovered } = payload;
    recovered.lines = recovered.lines.slice(0, before.lines.length);
    assert.equal(sha(recovered), oldManifest.value.phase9_payload_sha256, 'All original Phase 9 contexts, raw evidence, lines, shadow data and charts preserved.');
    assert.deepEqual(compilePayload(recovered, before, read('reference/phase5-evidence.mjs'), read('reference/phase5-resolver.mjs')), before);
    for (const key of Object.keys(before).filter(key => key !== 'lines')) assert.deepEqual(candidate[key], before[key], key);
    assert.deepEqual(candidate.lines.slice(0, before.lines.length), before.lines);
    assert.deepEqual(candidate.offline_candidate, offline_candidate);
    return { reels: before.reels.length, charts: before.charts.length, plans: before.plans.length,
      all_source_table_combinations: before.reels.length * 32, old_lines_preserved: before.lines.length, formulas_changed: 0 };
  });

  await check('Offline core differs by exactly the authorized eligibility guard', () => {
    const expected = prepareOfflineCore(coreSource), patch = json('engine-patch.json');
    assert.equal(candidateCoreSource, expected.source);
    assert.deepEqual(patch, expected.patch); assert.deepEqual(build.engine_patch, patch);
    assert.equal(sha(patch), newManifest.value.offline_candidate.engine_patch_sha256);
    const offset = patch.insertion_offset;
    assert.equal(candidateCoreSource.slice(offset, offset + patch.inserted_text.length), patch.inserted_text);
    assert.equal(candidateCoreSource.slice(0, offset) + candidateCoreSource.slice(offset + patch.inserted_text.length), coreSource);
    const functions = verifyCorePreservation(oldRuntime.core, newRuntime.core);
    assert.equal(functions, build.unchanged_exported_functions);
    return { original_exported_functions_unchanged: functions, entire_original_source_recovered: true,
      inserted_guard_only: true, constants_and_engine_version_unchanged: true,
      original_engine_sha256: patch.original_engine_sha256, candidate_engine_sha256: patch.candidate_engine_sha256 };
  });

  await check('Every added catalog product has verified identity and hashed provenance', () => {
    const catalog = json('reference/catalog.json');
    assert(newLines.length > 0);
    assert.equal(new Set(candidate.lines.map(line => line.id)).size, candidate.lines.length);
    assert.deepEqual(newLines.map(line => line.id), catalog.filter(line => line.construction === 'hollow-core' && !before.lines.some(old => old.id === line.id)).map(line => line.id));
    assert.deepEqual(newLines.map(line => line.id), json('reference/candidate-lines.json').map(line => line.id));
    for (const line of newLines) {
      assert.equal(line.construction, 'hollow-core'); assert.equal(line.type, 'Braid');
      assert.equal(line.calibration_eligible, false); assert.equal(line.recommendation_eligible, false);
      assert(!line.custom_line && !line.generic_recommendation);
      const provenance = line.sealed_provenance;
      assert.equal(sha(provenance), line.provenance_sha256);
      assert.equal(sha(read('reference/catalog.json')), provenance.catalog_sha256);
      const sourceRow = catalog.find(row => row.id === line.id);
      assert.equal(sha(sourceRow), provenance.catalog_record_sha256);
      const documentText = read(`evidence/${provenance.evidence_document}`), document = JSON.parse(documentText);
      assert.equal(sha(documentText), provenance.evidence_document_sha256);
      const verified = reviewedRecord(line, document);
      assert.equal(sha(verified), provenance.verified_record_sha256);
      const { sealed_provenance, provenance_sha256, ...stored } = line;
      assert.deepEqual(normalizeEligibility(stored), normalizeEligibility(sourceRow));
      verifyReviewedProduct(stored, verified, document);
      if (provenance.admission_manifest_sha256) {
        assert.equal(sha(read('reference/admission-manifest.json')), provenance.admission_manifest_sha256);
        const admission = json('reference/admission-manifest.json');
        assert.equal(admission.catalogSha256, sha(catalog)); assert(admission.ids.includes(line.id));
        if (line.evidence_review) assert.equal(admission.evidence.find(source => source.file === line.evidence_review.file)?.sha256, provenance.evidence_document_sha256);
      }
      for (const source of provenance.evidence_files) assert.equal(sha(fs.readFileSync(outputPath(`evidence/${source.file}`))), source.sha256);
    }
    return { exact_products: newLines.length, fake_custom_products: 0, calibration_opt_out_metadata_present: true };
  });

  await check('Single-unit diameters and metric packages retain their explicit conversion provenance', () => {
    let mmOnly = 0, inchOnly = 0, paired = 0, meterPackages = 0;
    for (const line of newLines) {
      verifyPublishedDiameter(line);
      if (line.published_diameter.inches === null) mmOnly++;
      else if (line.published_diameter.millimeters === null) inchOnly++;
      else paired++;
      if (line.diameter_unit_conversion) {
        const badFactor = structuredClone(line); badFactor.diameter_unit_conversion.factor *= 2;
        assert.throws(() => verifyPublishedDiameter(badFactor));
        const missing = structuredClone(line); delete missing.diameter_unit_conversion;
        assert.throws(() => verifyPublishedDiameter(missing));
      }
      for (const item of line.retail_packages) if (item.source_length_unit === 'm') {
        assert.equal(item.yards, item.meters / 0.9144); meterPackages++;
      }
    }
    return { mm_only_records: mmOnly, inches_only_records: inchOnly, published_pair_records: paired,
      exact_meter_package_conversions: meterPackages, fabricated_printed_units: 0 };
  });

  await check('Held line admissions remain excluded', () => {
    let heldRows = 0;
    for (const name of build.evidence_documents) {
      const file = path.join(output, 'evidence', name);
      if (!fs.existsSync(file)) continue;
      const document = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const held of document.held_rows ?? []) {
        const id = held.row_id ?? held.id;
        assert(id, 'Held review must have an explicit identity.');
        assert(!newLines.some(line => line.id === id || line.evidence_review?.file === name && line.evidence_review.row_id === id));
        assert.throws(() => reviewedRecord({ id, evidence_review: { row_id: id } }, document));
        heldRows++;
      }
    }
    return { held_line_reviews_excluded: heldRows };
  });

  await check('Corrupted seals, evidence, identity and eligibility metadata fail closed', async () => {
    const mutations = {
      schema: data => data.schema_version++,
      version: data => data.data_version += '-tampered',
      engine: data => data.engine_version += '-tampered',
      duplicate_line: data => data.lines.push(data.lines[0]),
      duplicate_reel: data => data.reels.push(data.reels[0]),
      duplicate_chart: data => data.charts.push(data.charts[0]),
      altered_new_diameter: data => data.lines.at(-1).dia_in *= 2,
      calibration_promotion: data => data.lines.at(-1).calibration_eligible = true,
      recommendation_promotion: data => data.lines.at(-1).recommendation_eligible = true,
      fake_custom_product: data => data.lines.at(-1).custom_line = true,
      provenance_hash: data => data.lines.at(-1).provenance_sha256 = '0'.repeat(64),
      stripped_provenance: data => delete data.lines.at(-1).sealed_provenance,
      evidence: data => data.charts[0].anchors[0].originals[0].original.capacity.value++,
      normalized_anchor: data => data.charts[0].anchors[0].capacity_yards++,
      clear_hold: data => data.plans.find(plan => plan.eligibility === 'needs_review').eligibility = 'eligible_verified',
      plan: data => data.reels[0].plans.braid[0] = 999999,
      chart_agreement: data => data.charts[0].agreement.state = 'invented',
      promotion: data => data.offline_candidate.production_enabled = true
    };
    for (const [name, mutate] of Object.entries(mutations)) {
      const altered = structuredClone(candidate); mutate(altered);
      await assert.rejects(newRuntime.api.create(altered, newRuntime.core), /^Error: Capacity data:/, name);
    }
    await assert.rejects(oldRuntime.api.create(candidate, oldRuntime.core), /unsealed payload/);
    await assert.rejects(newRuntime.api.create(before, newRuntime.core), /unsealed payload/);
    const current = loadRuntime(read('reference/current-calculator-core.js'), candidateSource);
    await assert.rejects(current.api.create(candidate, current.core), /engine version mismatch/);
    return { payload_mutations_rejected: Object.keys(mutations).length, cross_seals_rejected: 2, current_engine_rejected: true };
  });

  await check('Canonical and legacy opt-outs preserve calibration; unfiltered control detects contamination', () => {
    const result = calibrationAudit(newRuntime.core, before, candidate), saved = json('calibration-audit.json');
    const { offline_eligibility_filter_applied, ...savedBehavior } = saved;
    assert.deepEqual(result, savedBehavior);
    assert.equal(offline_eligibility_filter_applied, true);
    const unfiltered = calibrationAudit(oldRuntime.core, before, candidate);
    assert.deepEqual(unfiltered, json('unfiltered-calibration-audit.json'));
    for (const flag of ['calibration_eligible', 'reference_calibration_eligible']) {
      const lines = candidate.lines.map((line, index) => {
        if (index < before.lines.length) return line;
        const annotated = { ...line };
        delete annotated.calibration_eligible; delete annotated.reference_calibration_eligible;
        return { ...annotated, [flag]: false };
      });
      assert.equal(calibrationAudit(newRuntime.core, before, { ...candidate, lines }).changed_basis_count, 0, flag);
    }
    assert.equal(result.changed_basis_count, 0);
    if (unfiltered.changed_basis_count) assert(result.opt_out_versus_enabled_changes > 0, 'Negative control must detect the disabled eligibility guard.');
    return { integration_gate: 'passed', changed_basis_count: result.changed_basis_count,
      opt_out_versus_enabled_changes: result.opt_out_versus_enabled_changes, unfiltered_changed_basis_count: unfiltered.changed_basis_count,
      canonical_and_legacy_flags_independently_verified: true };
  });

  const parity = { coverage: 'Every frozen reel x every frozen catalog line, exact known lineId requests; complete outputs compared byte-for-byte including warnings, holds, provenance and version.',
    total: 0, equal: 0, changed: 0, formerly_held: 0, held_to_numeric: 0, changed_reels: 0, changed_fields: {}, examples: [] };
  const byReel = jsonl('parity-by-reel.jsonl'), differences = jsonl('parity-differences.jsonl');
  try {
    for (let index = 0; index < before.reels.length; index++) {
      const { reel } = before.reels[index];
      const aHash = createHash('sha256'), bHash = createHash('sha256');
      let changed = 0, held = 0, heldToNumeric = 0;
      for (const line of before.lines) {
        const request = { mode: 'capacity_only', reelId: reel.id, lineId: line.id };
        const a = oldResolver.resolve(request), b = newResolver.resolve(request), aText = JSON.stringify(a), bText = JSON.stringify(b);
        aHash.update(aText + '\n'); bHash.update(bText + '\n'); parity.total++;
        if (a.held) { parity.formerly_held++; held++; }
        if (a.held && (!b.held || b.numeric_available || b.capacity_yards !== null)) { parity.held_to_numeric++; heldToNumeric++; }
        if (aText === bText) { parity.equal++; continue; }
        parity.changed++; changed++;
        const fields = fieldsChanged(a, b);
        for (const key of Object.keys(fields)) parity.changed_fields[key] = (parity.changed_fields[key] ?? 0) + 1;
        differences.write({ reel_id: reel.id, line_id: line.id, fields });
        if (parity.examples.length < 12) parity.examples.push({ request, before: plain(a), candidate: plain(b) });
      }
      if (changed) parity.changed_reels++;
      byReel.write({ reel_id: reel.id, pairs: before.lines.length, equal: before.lines.length - changed, changed, formerly_held: held,
        held_to_numeric: heldToNumeric, before_sha256: aHash.digest('hex'), candidate_sha256: bHash.digest('hex') });
      if ((index + 1) % 100 === 0 || index + 1 === before.reels.length) console.log(`OFFLINE parity: ${index + 1}/${before.reels.length} reels; ${parity.total} pairs; ${parity.changed} differences.`);
    }
  } finally { details.push(byReel.close(), differences.close()); }
  report.parity = parity;
  assert.equal(parity.total, before.reels.length * before.lines.length);
  checks.push({ name: 'All old resolve outputs unchanged', status: parity.changed ? 'blocked' : 'passed',
    detail: { total: parity.total, equal: parity.equal, changed: parity.changed, changed_reels: parity.changed_reels, fields: parity.changed_fields } });
  if (parity.changed) blockers.push({ code: 'OLD_RESOLVE_OUTPUTS_CHANGED', count: parity.changed, details: 'parity-differences.jsonl' });
  await check('Every previously held old request remains held', () => {
    assert(parity.formerly_held > 0); assert.equal(parity.held_to_numeric, 0);
    return { held_requests_checked: parity.formerly_held, bypasses: parity.held_to_numeric };
  });

  await check('New exact-product resolution, altered diameters and fake-custom rejection', async () => {
    const sink = jsonl('new-product-results.jsonl');
    let pairs = 0, alteredRejected = 0, impersonationsRejected = 0, held = 0;
    const observed = [];
    const observer = loadRuntime(candidateCoreSource, candidateSource, (reel, line, catalog) => {
      observed.push({ reel_id: reel.id, line_id: line.id, custom_line: line.custom_line === true, catalog_count: catalog.length,
        stored_product: catalog.some(product => product === line && product.id === line.id), opted_out: line.calibration_eligible === false });
    });
    const observedResolver = await observer.api.create(candidate, observer.core);
    try {
      for (const line of newLines) {
        observedResolver.resolve({ reelId: before.reels[0].reel.id, lineId: line.id });
        for (const { reel } of before.reels) {
          const request = { mode: 'capacity_only', reelId: reel.id, lineId: line.id };
          const result = newResolver.resolve(request);
          assert.equal(result.selected_line?.id, line.id, `New ID not recognized: ${line.id}`);
          assert.equal(result.selected_line.original_dia_in, line.dia_in);
          assert.equal(result.selected_line.original_dia_mm, line.dia_mm);
          assert.equal(result.selected_diameter_mm, line.dia_in * 25.4);
          assert.equal(result.selected_line.overwritten, false);
          assert.deepEqual(plain(newResolver.resolve({ ...request, line })), plain(result));
          assert.deepEqual(plain(newResolver.resolve({ ...request, line: { id: line.id } })), plain(result));
          assert.equal(result.backing_enabled, false);
          for (const field of ['dia_in', 'dia_mm', 'lb', 'type']) {
            const altered = newResolver.resolve({ ...request, line: { ...line, [field]: field === 'type' ? 'Monofilament' : line[field] * 1.01 } });
            assert.equal(altered.held, true); assert.equal(altered.capacity_yards, null); assert.equal(altered.numeric_available, false);
            assert(altered.warnings.some(warning => warning.includes(`Selected product ${field} was altered`)));
            alteredRejected++;
          }
          const impersonated = newResolver.resolve({ ...request, line: { ...line, custom_line: true } });
          assert.equal(impersonated.held, true); assert.equal(impersonated.capacity_yards, null);
          assert(impersonated.warnings.some(warning => warning.includes('must not impersonate')));
          impersonationsRejected++;
          if (result.held) held++;
          sink.write({ line_id: line.id, reel_id: reel.id, result }); pairs++;
        }
      }
      assert.equal(observed.length, newLines.length);
      for (const call of observed) {
        assert(call.stored_product && call.opted_out); assert.equal(call.custom_line, false); assert.equal(call.catalog_count, candidate.lines.length);
      }
      writeOutput('exact-product-observations.json', observed);
    } finally { details.push(sink.close()); }
    return { pairs, held, altered_values_rejected: alteredRejected, fake_custom_impersonations_rejected: impersonationsRejected, genuine_stored_products_observed: observed.length };
  });

  await check('Held reel plans and source conflicts cannot be bypassed by new products', () => {
    const rows = [];
    for (const entry of before.reels) {
      const plans = entry.plans.braid.map(index => before.plans[index]);
      if (!plans.every(plan => plan.route === 'STOP' && plan.eligibility === 'needs_review')) continue;
      for (const line of newLines) {
        const result = newResolver.resolve({ reelId: entry.reel.id, lineId: line.id });
        assert.equal(result.state, 'hold_review'); assert.equal(result.held, true); assert.equal(result.numeric_available, false);
        assert.equal(result.capacity_yards, null); assert.equal(result.route, 'STOP'); assert.equal(result.review_required, true);
        assert(plans.some(plan => equivalent(plan.review_ids, result.source_review_ids)));
        rows.push({ reel_id: entry.reel.id, line_id: line.id, state: result.state, review_ids: result.source_review_ids, warnings: result.warnings });
      }
    }
    assert(rows.length, 'No all-mask source-conflict holds were tested.');
    writeOutput('held-reel-results.json', rows);
    return { held_new_product_requests: rows.length, held_reels: new Set(rows.map(row => row.reel_id)).size };
  });

  await check('Feature remains OFF, no network calls, no backing or identity bypass', async () => {
    let fetches = 0, scriptLoads = 0;
    const global = newRuntime.context.window;
    global.fetch = () => { fetches++; throw Error('Offline verification must not fetch'); };
    global.document = { currentScript: { src: 'https://invalid.local/js/capacity-service.js' },
      createElement() { scriptLoads++; throw Error('Offline verification must not load scripts'); } };
    global.location = { search: '?capacityOnlyEnabled=true&enableCapacity=1' };
    newRuntime.context.URL = URL;
    for (const name of ['capacity-config', 'capacity-service', 'capacity-adapters']) vm.runInContext(read(`reference/${name}.js`), newRuntime.context);
    assert.equal(global.ReelCalcCapacityConfig.capacityOnlyEnabled, false);
    assert.equal(await global.ReelCalcCapacityService.production.ready(), false);
    const first = { mode: 'capacity_only', reelId: before.reels[0].reel.id, lineId: newLines[0].id };
    assert.equal(global.ReelCalcCapacityService.production.resolve(first), null);
    assert.equal(fetches + scriptLoads, 0);
    for (const options of [{ backing: true }, { backingLine: {} }, { mode: 'backing' }, { identity: { sku: 'not-exact' } },
      { identity: { generation: 'not-exact' } }, { identity: { market_region: 'not-exact' } }, { region: 'unapproved' },
      { material: 'mono' }, { policy: 'phase7_compatibility_replay' }, { reelId: 'unknown-reel' }]) {
      const result = newResolver.resolve({ ...first, ...options });
      assert.equal(result.held, true); assert.equal(result.numeric_available, false); assert.equal(result.capacity_yards, null);
    }
    const unknown = newResolver.resolve({ ...first, line: { ...newLines[0], id: 'unknown-product' } });
    assert.equal(unknown.held, true); assert(unknown.warnings.some(warning => warning.includes('Unknown product')));
    return { feature_enabled: false, network_calls: fetches, script_loads: scriptLoads, activation: false };
  });
  await check('Parent and checkout production assets and release pointers remain unchanged', () => {
    assert.deepEqual(protectedSnapshot(), protectedBefore);
    return { protected_files: Object.keys(protectedBefore).length };
  });
  await check('Admission and all build inputs are still current; rerun required after any change', () => {
    for (const input of build.inputs) {
      const scope = input.path.slice(0, input.path.indexOf('/')), relative = input.path.slice(input.path.indexOf('/') + 1);
      assert.equal(sha(fs.readFileSync(path.join(scope === 'parent' ? parent : root, relative))), input.sha256,
        `Input changed during verification; rebuild after final admission: ${input.path}`);
    }
    return { exact_admitted_snapshot: newLines.length, inputs_rechecked: build.inputs.length };
  });
  report.status = failures.length ? 'failed' : blockers.length ? 'blocked' : 'offline_verified';
  report.verification_completed = true;
  report.integration_accepted = report.status === 'offline_verified';
  report.all_old_resolve_outputs_unchanged = parity.changed === 0;
  report.files_changed = ownedScripts;
  writeOutput('test-results.json', report);
  writeOutput('TEST-REPORT.txt', [
    'OFFLINE ONLY. NO ACTIVATION.', `Status: ${report.status.toUpperCase()}. Integration accepted: ${report.integration_accepted}.`,
    `Existing output parity: ${parity.equal}/${parity.total} identical; ${parity.changed} changed across ${parity.changed_reels} reels.`,
    `Previously held requests: ${parity.formerly_held}; hold bypasses: ${parity.held_to_numeric}.`,
    ...checks.map(row => `[${row.status.toUpperCase()}] ${row.name}${row.detail ? ': ' + JSON.stringify(row.detail) : ''}${row.error ? ': ' + row.error : ''}`),
    ...blockers.map(blocker => `BLOCKER ${blocker.code}: ${blocker.message ?? `${blocker.count} old outputs changed; see ${blocker.details}`}`),
    `${build.unchanged_exported_functions} original exported function bodies unchanged. The only offline engine edit is the explicitly authorized canonical/legacy calibration eligibility guard; engine-patch.json proves the reversible delta and records both SHA-256 hashes.`,
    'No custom-line disguise, catalog filtering wrapper, engine-version spoof, formula refactor, production write, or release-pointer update was used.',
    'Verification covers only the catalog/admission hashes in build-manifest.json. Rebuild and rerun after final admission; do not reuse an earlier count or seal.',
    'Only source files owned: ' + ownedScripts.join(', '),
    'Generated files: outputs/offshore-hollow-core-2026-12-10/sealed/ (see files-changed.json).', ''
  ].join('\n'));
  writeOutput('files-changed.json', { mode: 'offline', activation: false, code_files: ownedScripts,
    output_directory: 'outputs/offshore-hollow-core-2026-12-10/sealed',
    generated_files: [...new Set([...walk(output).map(file => path.relative(output, file).replaceAll('\\', '/')), 'files-changed.json'])].sort() });
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyCandidate().then(report => {
    console.log(JSON.stringify({ mode: 'OFFLINE', activation: false, status: report.status,
      parity: report.parity && { total: report.parity.total, equal: report.parity.equal, changed: report.parity.changed, held_to_numeric: report.parity.held_to_numeric },
      passed_checks: report.checks.filter(check => check.status === 'passed').length,
      failures: report.failures.map(failure => failure.check), blockers: report.blockers.map(blocker => blocker.code),
      report: 'outputs/offshore-hollow-core-2026-12-10/sealed/test-results.json' }, null, 2));
    process.exitCode = report.status === 'failed' ? 1 : report.status === 'blocked' ? 2 : 0;
  }).catch(error => {
    console.error(error.stack); process.exitCode = 1;
    try {
      const report = fs.existsSync(path.join(output, 'test-results.json')) ? json('test-results.json') : {};
      writeOutput('test-results.json', { ...report, mode: 'offline', activation: false, status: 'failed', fatal_error: error.stack });
      writeOutput('TEST-REPORT.txt', `OFFLINE ONLY. NO ACTIVATION. Verification failed; do not reuse earlier results.\n${error.stack}\n`);
    } catch { /* Preserve the original error if the output boundary is unavailable. */ }
  });
}
