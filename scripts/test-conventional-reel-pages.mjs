import assert from "node:assert/strict";
import vm from "node:vm";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { generateReelPage } from "./generate-reel-page.mjs";
import { normalizeReel } from "./reel-pages/lookup.mjs";
import { buildCalculatorDefaults, buildRecommendationModel, recommendedBackingStrength, buildCapacityRows, relatedPagesFor } from "./reel-pages/recommendations.mjs";
import { buildPageModel } from "./reel-pages/render.mjs";
import { conventionalReferenceReady, isConventional, verifiedRetrieves } from "./reel-pages/conventional.mjs";
import { pageFixtures, root, read, readJson } from "./reel-pages/conventional-fixtures.mjs";

const fixtures = pageFixtures();
for (const raw of fixtures.reels) {
  const result = generateReelPage(raw.id, fixtures);
  assert.equal(result.status, "generated", JSON.stringify(result.validation?.failures || result.problems));
  assert.equal(result.model.page.path, `/${raw.id}`);
  assert.equal(result.model.wizardUrl, `/reelcalc-wizard?reel=${raw.id}`);
  assert.equal(result.model.recommendation.conventional, true);
  assert.equal(result.model.calculatorDefaults.defaultMode, "capacity");
  assert.equal(result.model.calculatorDefaults.mainLineYards, "");
  assert.equal(result.model.calculatorDefaults.backingLb, "");
  assert.match(result.productionBlock, /data-reels-url="https:\/\/fixtures.reelcalc.invalid\/data\/conventional-guide-reels.json"/);
  assert.match(result.productionBlock, /data-reel-category="conventional"/);
  assert.doesNotMatch(result.productionBlock, /^[\t ]+(?=\r?$)/m, "Conventional output must not contain whitespace-only lines");
  assert.doesNotMatch(result.productionBlock, /Best overall range|guided line and backing recommendation|2500 Spinning|light-tackle handling/);
  assert.ok(!result.model.resources.some(row => /spinning/i.test(row.label)));
  assert.equal(result.model.related.length, 5);
  assert.ok(result.model.related.every(row => row.reelId.startsWith("fixture-conventional-")));
  assert.ok(result.model.intro.includes(raw.sku));
  const schema = JSON.parse(result.productionBlock.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema["@graph"][0].url, result.model.suggestedUrl);
  assert.equal(schema["@graph"][1].itemListElement.length, 3);
  assert.match(result.productionBlock, /js\/reel-page-calculator.js\?v=conventional-pages-20261205/);
  assert.equal(result.model.resources[0].path, "/fishing-line-setup-guides");
  if (raw.reference_diameter_provenance === "estimated") assert.match(result.productionBlock, /Where a manufacturer diameter is unavailable, ReelCalc estimates it/);
}
assert.match(generateReelPage(fixtures.reels[1].id, fixtures).model.intro, /freshwater trolling/);
assert.doesNotMatch(generateReelPage(fixtures.reels[1].id, fixtures).model.intro, /tuna|marlin|offshore/);
assert.match(generateReelPage(fixtures.reels[2].id, fixtures).model.intro, /narrow-spool.*vertical jigging/);
assert.equal(conventionalReferenceReady(fixtures.reels[4]), false);
assert.equal(verifiedRetrieves(fixtures.reels[0]).length, 2);
assert.equal(verifiedRetrieves(fixtures.reels[3]).length, 0);
const normalized = normalizeReel(fixtures.reels[0]);
assert.equal(recommendedBackingStrength(normalized, 80), null);
assert.equal(buildCalculatorDefaults(normalized).backingLb, "");
assert.equal(buildRecommendationModel(normalized).conventional, true);
const editorialFixtures = structuredClone(fixtures);
editorialFixtures.reels[0].editorial = { who: "Exact fixture context", setupRows: [{ use: "Reviewed use", setup: "Reviewed exact-model setup" }] };
editorialFixtures.registry.pages[0].editorial = { who: "Page override wins" };
const editorial = generateReelPage(fixtures.reels[0].id, editorialFixtures);
assert.equal(editorial.model.who, "Page override wins");
assert.match(editorial.productionBlock, /Reviewed exact-model setup/);
const anchoredFixtures = structuredClone(fixtures);
anchoredFixtures.reels[0].manufacturer_capacity_ratings = [{
  id: "test-verified-mono-anchor", reel_id: fixtures.reels[0].id, material: "mono", calculation_eligible: true,
  verification_status: "verified_source", normalized: { diameter_mm: 0.8, capacity_meters: 1000 }
}];
const anchored = generateReelPage(fixtures.reels[0].id, anchoredFixtures);
assert.equal(anchored.status, "generated");
assert.match(anchored.model.capacityIntro, /starts with Fixture's published mono diameter and length/);
assert.match(anchored.model.capacityIntro, /Braid keeps the existing pound-test-based estimate/);
assert.equal(anchored.model.recommendation.quickAnswer, "Published capacity: 80 lb monofilament / 1500 yards. Use the calculator for your line's diameter, either as a full spool or over backing. This rating is not a recommended line strength.");
anchoredFixtures.reels[0].manufacturer_capacity_ratings[0].reel_id = "another-reel";
assert.doesNotMatch(generateReelPage(fixtures.reels[0].id, anchoredFixtures).model.capacityIntro, /starts with Fixture's published mono/);
const hyphenated = structuredClone(fixtures);
hyphenated.registry.pages[0].editorial = { intro: "FIXTURE-0 has a published 2500-yard capacity at 80 lb braid." };
assert.equal(generateReelPage(fixtures.reels[0].id, hyphenated).status, "generated");
const standard = readJson("data/reels.json");
const round = standard.find(row => row.baitcaster_class === "round_casting");
assert.ok(round);
assert.equal(isConventional(round), false);

const sandbox = { window: {}, URL, URLSearchParams };
vm.runInNewContext(read("js/calculator-core.js"), sandbox);
vm.runInNewContext(read("js/line-selector.js"), sandbox);
const core = sandbox.window.ReelCalcCore;
const lines = sandbox.window.ReelCalcLineSelector.prepareLines(fixtures.lines);
const braid = lines.find(row => row.type === "Braid" && row.lb === 80);
const mono = lines.find(row => row.type === "Monofilament" && row.lb === 80);
assert.ok(braid && mono);
const reel = fixtures.reels[0];
assert.ok(core.capacityBasisForActualLine(reel, braid, lines).capacityYards > 1000);
assert.ok(core.calculateActualLineCalibratedBacking(reel, braid, 1200, mono, lines).backingYards > 0);
assert.ok(core.calculateActualLineCalibratedBacking(reel, mono, 1200, braid, lines).backingYards > 0);
assert.ok(Math.abs(core.metersToYards(core.yardsToMeters(1500)) - 1500) < 1e-8);
// Compare representative existing pages directly to this isolated copy's base commit.
const gitRead = file => execFileSync("git", ["show", `HEAD:${file}`], { cwd: root, encoding: "utf8", maxBuffer: 30 * 1024 * 1024 });
const originalCoreSandbox = { window: {}, URL, URLSearchParams };
vm.runInNewContext(gitRead("js/calculator-core.js"), originalCoreSandbox);
// Catalog eligibility may change, but none of the existing public calculation functions may.
for (const [name, value] of Object.entries(originalCoreSandbox.window.ReelCalcCore)) {
  if (typeof value === "function") assert.equal(core[name].toString().replace(/\r\n/g, "\n"), value.toString().replace(/\r\n/g, "\n"), `Existing core function changed: ${name}`);
  else assert.deepEqual(JSON.parse(JSON.stringify(core[name])), JSON.parse(JSON.stringify(value)));
}
const baselineImport = async file => {
  const source = gitRead(file).replace(/from "(\.\/[^\"]+)"/g, (_, relative) => `from "${pathToFileURL(path.resolve(root, path.dirname(file), relative)).href}"`);
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
};
const beforeRecommendations = await baselineImport("scripts/reel-pages/recommendations.mjs");
const beforeRender = await baselineImport("scripts/reel-pages/render.mjs");
vm.runInNewContext(gitRead("js/recommendation-engine.js"), sandbox);
const services = { typicalDiameter: sandbox.window.ReelCalcRecommendations.typicalDiameter, calculateMainLineCapacity: core.calculateMainLineCapacity };
const registry = JSON.parse(gitRead("data/reel-pages.json"));
const reelsById = new Map(standard.map(row => [row.id, row]));
const samples = [
  ...registry.pages.filter(page => /spinning/i.test(reelsById.get(page.reelId)?.reel_type)).slice(0, 6),
  ...registry.pages.filter(page => /baitcast/i.test(reelsById.get(page.reelId)?.reel_type)).slice(0, 6)
];
assert.ok(samples.length >= 12);
for (const page of samples) {
  const reel = normalizeReel(reelsById.get(page.reelId));
  const recommendation = buildRecommendationModel(reel);
  assert.deepEqual(recommendation, beforeRecommendations.buildRecommendationModel(reel));
  const calculatorDefaults = buildCalculatorDefaults(reel, recommendation, fixtures.lines, services);
  assert.deepEqual(calculatorDefaults, beforeRecommendations.buildCalculatorDefaults(reel, recommendation, fixtures.lines, services));
  const input = { reel, page, registry, recommendation, calculatorDefaults, capacityRows: buildCapacityRows(reel), related: relatedPagesFor(reel, registry, reelsById) };
  assert.deepEqual(buildPageModel(input), beforeRender.buildPageModel(input), `${reel.id}: existing page model changed`);
}
console.log("PASS: conventional page generation, editorial contract, exact IDs/URLs, categories, intentional defaults, reference disclosures, verified gears, and unchanged-core two-layer calculations.");
console.log(`PASS: ${samples.length} spinning/baitcasting page models, defaults, and editorial recommendations match HEAD; existing calculator functions unchanged.`);
const publishedCatalog = readJson("data/conventional-guide-reels.json");
for (const raw of publishedCatalog) {
  const result = generateReelPage(raw.id);
  assert.equal(result.status, "generated");
  assert.doesNotMatch(result.model.who, /into this record|with this record|when linking|do not (?:merge|import)/i);
  assert.match(result.productionBlock, /More Conventional Reel Guides/);
  if (/^TAC(?:12|16|20)IIA$/.test(raw.sku)) {
    assert.match(result.productionBlock, /en-GB\/product\/reels\/multiplier\/leverdrag\/a075f00003iit9tqae.html/);
    assert.match(result.productionBlock, /Manufacturer diameter-and-length ratings/);
  }
  if (raw.sku === "SAGLD80-2SPD") assert.match(result.model.specsIntro, /58\.4 oz and five CRBB instead of 60 oz and six CRBB/);
}
console.log("PASS: all 41 conventional guides retain angler-facing wording, source citations and the Saltiga disclosure.");
