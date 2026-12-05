import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {generateReelPage} from '../../../scripts/generate-reel-page.mjs';
import {normalizeAffiliateRegistry, ensureAmazonReelOffer} from '../../../scripts/reel-pages/affiliates.mjs';
import {editorial} from './editorial.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const records = read(path.join(here, '../daiwa.json'));
const sourceRows = read(path.join(here, 'reels-specs.json')).valueRanges[0].values;
const registry = read(path.join(root, 'data/reel-pages.json'));
const affiliates = normalizeAffiliateRegistry({});
const receipts = [];

// Page inputs exist only in memory; this does not run the publishing CLI.
const reels = records.map(r => ({...r, editorial: {
  intro: r.editorial_intro,
  who: r.editorial_guidance,
  introDetailMode: 'verified-specifications',
  introEvidenceSource: r.source_url
}}));
registry.pages = records.map(r => ({
  reelId: r.id,
  path: '/reel-pages/p/' + r.id,
  family: r.model,
  imageUrl: r.image_url,
  imageAlt: r.image_alt
}));
for (const r of reels) ensureAmazonReelOffer(affiliates, r);

for (const r of records) {
  const intro = r.editorial_intro;
  const sourceRow = sourceRows[Number(r.source_evidence.json_pointer.split('/').at(-1))];
  assert.equal(sourceRow[1], r.sku);
  assert(intro.includes(r.sku), r.sku + ': exact SKU missing');
  assert.equal(intro.replace(` (${r.sku})`, ''), editorial[r.sku][0]);
  assert.equal(r.editorial_guidance, editorial[r.sku][1]);
  const facts = [];
  for (const match of intro.matchAll(/\b(\d+(?:\.\d+)?) yards (?:of|at) (\d+(?:\.\d+)?) lb\b/g)) {
    const [, length, strength] = match;
    const row = r.published_capacity_ratings.find(c => c.material === 'mono' &&
      c.unit === 'yd' && c.length === Number(length) && c.strengthLb === Number(strength));
    assert(row, r.sku + ': intro capacity does not match a published mono row');
    assert(sourceRow[10].split(',').some(pair => {
      const [lb, yards] = pair.trim().split(/[/-]/).map(Number);
      return lb === Number(strength) && yards === Number(length);
    }), r.sku + ': intro capacity absent from raw manufacturer row');
    facts.push({kind: 'mono_capacity', text: match[0], sourceColumn: 'MONO CAPACITY', sourceRaw: sourceRow[10]});
  }
  for (const match of intro.matchAll(/\b(\d+(?:\.\d+)?) ounces\b/g)) {
    assert.equal(Number(match[1]), r.weight_oz, r.sku + ': intro weight mismatch');
    assert(/^\d+(?:\.\d+)?(?:oz)?$/.test(sourceRow[9]), r.sku + ': unexpected weight unit');
    assert.equal(Number(match[1]), Number(sourceRow[9].replace(/oz$/, '')), r.sku + ': raw manufacturer weight mismatch');
    facts.push({kind: 'weight', text: match[0], sourceColumn: 'WEIGHT (OZ)', sourceRaw: sourceRow[9]});
  }
  for (const match of intro.matchAll(/\b(\d+(?:\.\d+)?) inches (?:of pickup )?per turn\b/g)) {
    assert.equal(r.speed_count, 1, r.sku + ': unspecified gear in intro');
    assert.equal(Number(match[1]), r.line_retrieve_in, r.sku + ': intro retrieve mismatch');
    assert.equal(Number(match[1]), Number(sourceRow[7]), r.sku + ': raw manufacturer retrieve mismatch');
    facts.push({kind: 'retrieve', text: match[0], sourceColumn: 'LINE PER CRANK (IN)', sourceRaw: sourceRow[7]});
  }
  assert.equal(facts.length, 1, r.sku + ': expected one useful published detail');

  const result = generateReelPage(r.id, {reels, registry, affiliates});
  assert.equal(result.model?.intro, intro, r.sku + ': generator did not use the research intro');
  const gate = result.validation?.checks.find(c => c.name === 'Specification fallback remains model-specific');
  assert.equal(gate?.passed, true, r.sku + ': specification fallback gate failed');
  assert.equal(result.status, 'generated', r.sku + ': ' + JSON.stringify(result.problems || result.validation?.failures));
  receipts.push({
    sku: r.sku,
    facts,
    sourceUrl: r.source_url,
    sourceFile: r.source_file,
    jsonPointer: r.source_evidence.json_pointer,
    exactSkuPresent: true,
    sourceEditorialMatches: true,
    numericSpecGate: 'PASSED',
    pageValidation: result.validation.status,
    checks: result.validation.checks.length
  });
}
const report = {
  dateChecked: '2026-12-05',
  records: records.length,
  status: 'PASSED',
  detailCounts: Object.fromEntries(['mono_capacity', 'weight', 'retrieve'].map(kind =>
    [kind, receipts.filter(r => r.facts[0].kind === kind).length])),
  validationMode: 'generateReelPage in memory with temporary page registrations and retailer-search fixtures; no production write or assumed diameter',
  receipts
};
fs.writeFileSync(path.join(here, 'intro-validation.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({...report, receipts: undefined}, null, 2));
