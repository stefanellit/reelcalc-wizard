import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeAffiliateRegistry, ensureAmazonReelOffer } from "./affiliates.mjs";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const read = file => fs.readFileSync(path.join(root, file), "utf8");
export const readJson = file => JSON.parse(read(file));

// Synthetic, in-memory fixtures, never catalog research or production records.
export function pageFixtures(assetBaseUrl = "https://fixtures.reelcalc.invalid") {
  const base = {
    brand: "Fixture", model: "Offshore Two Speed", size_label: "80W", size_class: "80",
    reel_type: "saltwater_conventional", capacity_yards: 1500, rated_line_lb: 80,
    rated_line_diameter_in: 0.035, capacity_options: [{ lb: 80, yards: 1500, diameter_in: 0.035 }],
    braid_capacity_note: "80-2500, 130-1800", capacity_status: "ready", data_warnings: [],
    reference_diameter_provenance: "estimated", gear_ratio: "3.9:1 high / 1.7:1 low",
    speed_count: 2, line_retrieve_in: 48.6, retrieve_by_gear: { high: 48.6, low: 21.6 },
    retrieve_by_gear_verification_status: "verified", source_url: "https://fixtures.reelcalc.invalid/specs",
    source_file: "scripts/reel-pages/conventional-fixtures.mjs", weight_oz: 60, max_drag_lb: 59.5,
    bearings: "6", drag_system: "lever", levelwind: false, spool_configuration: "wide",
    applications: ["offshore trolling"], published_capacity_ratings: [
      { material: "mono", strengthLb: 80, length: 1500, unit: "yd" },
      { material: "braid", strengthLb: 80, length: 2500, unit: "yd" },
      { material: "braid", strengthLb: 130, length: 1800, unit: "yd" }
    ]
  };
  const reels = Array.from({ length: 6 }, (_, index) => ({ ...structuredClone(base), id: `fixture-conventional-${index}`, sku: `FIXTURE-${index}` }));
  Object.assign(reels[1], { model: "Freshwater Levelwind", gear_ratio: "4.2:1", speed_count: 1, retrieve_by_gear: {}, applications: ["freshwater trolling"], drag_system: "star", levelwind: true, ipt_verification_status: "verified" });
  Object.assign(reels[2], { model: "Narrow Jigging", gear_ratio: "6.2:1", speed_count: 1, retrieve_by_gear: {}, applications: ["vertical jigging", "bottom fishing"], spool_configuration: "narrow" });
  Object.assign(reels[3], { retrieve_by_gear_verification_status: "unverified" });
  Object.assign(reels[4], { rated_line_diameter_in: null, capacity_status: "needs-data", reference_diameter_provenance: "missing", data_warnings: ["Missing exact reference diameter"] });
  Object.assign(reels[5], { reel_type: "conventional_casting", gear_ratio: "3.9/1.7", retrieve_by_gear: {}, retrieve_by_gear_verification_status: "unverified", speed_count: 2 });
  const registry = {
    siteBaseUrl: "https://reelcalc.com", assetBaseUrl, wizardPath: "/reelcalc-wizard", comparisonPath: "/reel-comparison",
    resources: [{ label: "Line diameter", path: "/line-diameter" }, { label: "Spinning reels", path: "/spinning-reels" }],
    pages: reels.map(reel => ({
      reelId: reel.id, family: reel.model, path: `/${reel.id}`, imageUrl: `${assetBaseUrl}/assets/reel-page-images/04cf73e980982c1e1507.jpg`, imageAlt: "Test fixture image, not product verification"
    }))
  };
  const affiliates = normalizeAffiliateRegistry(readJson("data/reel-affiliates.json"));
  reels.forEach(reel => ensureAmazonReelOffer(affiliates, reel));
  return { reels, registry, affiliates, lines: readJson("data/lines.json"), featureCatalog: {} };
}
