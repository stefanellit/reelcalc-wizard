import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { normalizeAffiliateRegistry, resolvePreferredReelOffer } from "../reel-pages/affiliates.mjs";

const json = name => JSON.parse(fs.readFileSync(new URL(name, import.meta.url), "utf8"));
const first = json("scope.json"), second = json("batch2/scope.json");
for (const [kind, size] of [["reels", 150], ["lines", 25]]) {
  assert.equal(first[kind].length, size);
  assert.equal(second[kind].length, size);
  assert.equal(new Set([...first[kind], ...second[kind]]).size, 2 * size, "Repeated " + kind);
}
const scope = process.argv.includes("--first") ? first : second;
const approved = json(scope === first ? "matches.json" : "batch2/matches.json");
const catalog = json("../../data/lines.json");
const registryUrl = new URL("../../data/reel-affiliates.json", import.meta.url);
const data = json(registryUrl);
const reels = [...json("../../data/reels.json"), ...json("../../data/conventional-guide-reels.json")];
const apply = process.argv.includes("--apply");
const report = process.argv.indexOf("--report");
assert.equal(new Set(scope.reels).size, 150);
assert.equal(new Set(scope.lines).size, 25);
assert.equal(data.retailers.amazon.affiliateTag, "reelcalc-20");
const amazon = asin => "https://www.amazon.com/dp/" + asin;
const family = line => line.brand + " " + line.model;
const seen = new Set();
const checkId = asin => {
  assert.match(asin, /^B[A-Z0-9]{9}$/);
  assert(!seen.has(asin), "Repeated child ASIN " + asin);
  seen.add(asin);
};
const sources = row => [...new Set([amazon(row.asin), ...(row.sources || [])])].join(" | ");
const reelRows = [], packageRows = [], familyRows = [];
const targetReels = new Set();
for (const sku of scope.reels) {
  const matches = reels.filter(r => r.sku === sku && data.reels[r.id]);
  assert.equal(matches.length, 1, sku);
  const [reel] = matches;
  targetReels.add(reel.id);
  const entry = approved.reels[sku];
  const { amazon: retailer } = data.reels[reel.id].offers;
  if (entry) {
    checkId(entry.asin);
    assert.equal(parseFloat(reel.gear_ratio), entry.ratio, sku);
    const offer = { url: amazon(entry.asin) + "?tag=" + data.retailers.amazon.affiliateTag,
      matchType: "exact", verifiedExact: true, productId: entry.asin };
    if (apply && retailer.reel.matchType === "search") retailer.reel = offer;
    assert.deepEqual(retailer.reel, offer, sku);
  } else assert.equal(retailer.reel.matchType, "search", sku);
  const resolved = resolvePreferredReelOffer(data, reel.id);
  assert.equal(resolved.url, retailer.reel.url);
  assert.equal(new URL(resolved.url).searchParams.get("tag"), "reelcalc-20");
  reelRows.push([reel.brand, reel.model, sku, reel.id, reel.gear_ratio, entry ? "Direct" : "Search",
    entry?.asin || "", entry?.note || approved.holds[sku] || "No verified US child for this SKU",
    entry ? sources(entry) : ""]);
}
assert.equal(reelRows.filter(row => row[5] === "Direct").length, Object.keys(approved.reels).length);
const targetPackages = new Set();
for (const name of scope.lines) {
  const lines = catalog.filter(l => family(l) === name && l.role !== "leader");
  assert(lines.length, name);
  const entries = approved.lines.filter(e => e.family === name);
  const covered = new Set();
  for (const e of entries) {
    checkId(e.asin);
    const variants = lines.filter(l => l.lb === e.lb);
    assert.equal(variants.length, 1, JSON.stringify(e));
    const [line] = variants;
    assert(line.spool_sizes_yd?.includes(e.yards), line.id + " " + e.yards);
    assert(e.color && e.yards > 0 && e.lb > 0);
    if (name === "P-Line CXX X-Tra Strong") {
      assert.equal(e.color, "Moss Green");
      assert.equal(e.mpn, "CXXFG-" + line.lb);
      assert(line.source_scope_label.includes(e.mpn + " " + e.color));
    }
    if (scope === second) {
      assert(e.mpn, "Missing package part number " + e.asin);
      if (line.retail_packages?.length) {
        const valid = line.retail_packages.some(p => p.yards === e.yards &&
          (!p.color || p.color.toLowerCase() === e.color.toLowerCase()) &&
          [p.sku, p.manufacturer_model].includes(e.mpn));
        assert(valid, "Unverified package: " + JSON.stringify(e));
      }
      if (line.source_skus?.length) assert(line.source_skus.includes(e.mpn), e.mpn);
      if (line.package_sku) assert.equal(e.mpn, line.package_sku);
    }
    if (name === "Daiwa J-Braid X8") {
      assert.equal(e.color, "Dark Green");
      assert(line.retail_packages.some(p => p.meters === 300 && p.yards === e.yards));
    }
    if (name === "PowerPro Super8Slick V2") assert.equal(e.color, "Onyx");
    if (name === "KastKing SuperPower Braid") {
      assert.equal(e.color, "Gray");
      assert(line.source_evidence.sourceUrls.includes(amazon(e.asin) + "/"));
      assert(line.source_note.includes(`Matched ASIN ${e.asin}: ${e.lb} lb / Gray / 4X / ${e.yards} yd`));
    }
    const packageKey = line.id + ":" + e.yards;
    assert(!covered.has(packageKey), packageKey);
    covered.add(packageKey);
    targetPackages.add(packageKey);
    const meters = line.retail_packages?.find(pack => pack.yards === e.yards)?.meters || 0;
    const record = { lineId: line.id, brand: line.brand, model: line.model, lb: line.lb, yards: e.yards,
      type: line.type, scope: line.source_scope_label || "", meters,
      color: e.color, variant: name === "KastKing SuperPower Braid" ? "Gray 4X" : e.color,
      productId: e.asin, verifiedExact: true };
    if (apply) {
      data.lines[line.id] ??= { offers: { amazon: { packages: {} } } };
      const packages = data.lines[line.id].offers.amazon.packages;
      packages[e.yards] ??= record;
    }
    assert.deepEqual(data.lines[line.id].offers.amazon.packages[e.yards], record, line.id);
    packageRows.push([name, line.id, e.lb, e.yards, e.color, e.mpn || "", e.asin, e.note || "US single-spool child variant", sources(e)]);
  }
  familyRows.push([name, lines.length, new Set(entries.map(e => e.lb)).size, covered.size,
    entries.length ? "Direct for listed packages only" : "Search",
    entries.map(e => e.lb + " lb / " + e.yards + " yd").join("; "),
    approved.holds[name] || "Search for every unverified combination"]);
}
assert.equal(packageRows.length, approved.lines.length);
for (const [id, mapping] of Object.entries(data.reels)) {
  if (!targetReels.has(id)) assert(!seen.has(mapping.offers.amazon?.reel?.productId), id);
}
for (const [id, mapping] of Object.entries(data.lines)) {
  for (const [yards, pack] of Object.entries(mapping.offers.amazon.packages)) {
    if (!targetPackages.has(id + ":" + yards)) assert(!seen.has(pack.productId), id);
  }
}
assert.deepEqual(normalizeAffiliateRegistry(data), data);
const stats = { reelSKUs: targetReels.size, directReels: Object.keys(approved.reels).length,
  retainedReelSearches: reelRows.filter(r => r[5] === "Search").length,
  lineFamilies: familyRows.length, strengthRows: familyRows.reduce((a,r) => a + r[1], 0),
  matchedFamilies: familyRows.filter(r => r[3]).length,
  matchedStrengths: familyRows.reduce((a,r) => a + r[2], 0), directPackages: packageRows.length };
if (apply) fs.writeFileSync(registryUrl, JSON.stringify(data, null, 2) + "\n");
if (report !== -1) {
  const out = path.resolve(process.argv[report + 1]);
  fs.mkdirSync(out, { recursive: true });
  function csv(file, headings, rows) {
    const quote = v => '"' + String(v).replaceAll('"', '""') + '"';
    fs.writeFileSync(path.join(out, file), [headings,...rows].map(row => row.map(quote).join(",")).join("\r\n") + "\r\n");
  }
  csv("reels.csv", ["Brand","Series","SKU","ReelCalc ID","Gear ratio","Link","US ASIN","Basis or hold","Research URLs"],reelRows);
  csv("line-families.csv", ["Line","Strengths reviewed","Strengths matched","Packages matched","Link","Direct for","Limitations"],familyRows);
  csv("line-packages.csv", ["Line","ReelCalc ID","lb","Catalog yd","Color","MPN","US ASIN","Basis","Research URLs"],packageRows);
}
console.log(stats);
