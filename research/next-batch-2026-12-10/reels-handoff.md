# Reel batch handoff - 2026-12-10

## Status

All 30 approved reel guides are built in the isolated worktree. There are 29 new catalog records and one page-only existing KVD shallow-spool 300. Held, deferred and prepared Abu candidates were not added. No commit, push, deployment, Squarespace import or publication was performed by this worker.

The public `data/reel-pages.json` registry is unchanged. New registrations and their authoritative editorial overrides are staged in `reels-pending-pages.json` for the parent to merge only after the guides are imported and approved for publication. The parent owns release/cache versions, capacity evidence integration and final desktop/mobile page QA.

## Deliverables

- Import: `outputs/next-batch-2026-12-10/reels-UPLOAD-30-NEW-REEL-GUIDES-HIDDEN.csv`.
- Full 30-reel manifest: `research/next-batch-2026-12-10/reels-manifest.json`.
- Pending registrations: `research/next-batch-2026-12-10/reels-pending-pages.json`.
- Diameter integration input: `research/next-batch-2026-12-10/reels-diameters.json`.
- Sources: `reels-source-index.json`, `reels-enriched.json` and `reels-sources/` in the research folder.
- Generator checks: `outputs/next-batch-2026-12-10/reels-validation.json`.
- Preservation, calculation and image checks: `outputs/next-batch-2026-12-10/reels-static-checks.json`.
- CSV checks: `outputs/next-batch-2026-12-10/reels-csv-validation.json`.
- Reviewed image contact sheet: `outputs/next-batch-2026-12-10/reels-image-review.png`.
- Generated page previews: manifest `generated.preview` paths, under `generated/reel-pages/p/`.

The CSV has exactly 30 unique new service-product rows and the existing 28-column template. Product and variant IDs are blank, and every row is Hidden (`Visible: No`). It does not update quantities of existing products. Its price/stock fields follow the established free service-guide import template; this is not a public shopping inventory.

## Verification

- All 30 guides passed the current `generateReelPage` validator: 1,290 checks total.
- 189 manufacturer-published capacity rows retain their printed units and source provenance.
- 1,929 capacity checks passed, including identical old/new KVD capacities for all 1,479 usable lines in the catalog at test time.
- 70 nonmatching-diameter checks passed: verified same-material anchors apply to other selected line diameters, not only an exact diameter match.
- All 30 manufacturer product images loaded and were visually reviewed. Representative family/hand imagery is identified in captions.
- Existing unrelated reel records, old diameter evidence, old embed records and affiliate tracking tags were preserved.
- Public reel registry and release versions were not changed by the reel builder.
- CSV text values passed an Artifact Tool CSV round trip, with unique URLs and import SKUs.
- All 30 generated main-line defaults were checked against their estimated full-spool capacities; none exceeded the estimate.

The parent's broader regression result of 2,723,840 unchanged original capacities is separate from these worker checks. Desktop/mobile guide interaction QA remains with the parent; the worker's browser check was the manufacturer-photo contact sheet, not a substitute for that QA.

## Integration notes

### Verified diameter evidence

There are 21 new exact-model mono/nylon mm anchors across seven reels: both 23 Cardiff XR variants, the 25 Soare XR C2500SHG, Speedmaster Surf XT 14000 XTD, Ultegra XR 14000 XSD, Ultegra XSE 14000 and Ultegra XTD 5500. They are added to normal manufacturer capacity evidence and reel records for the parent to include through the normal capacity build/sealing process. Keep the experimental sealed feature OFF.

No verified braid-mm anchor was admitted. JDM PE capacity classes remain PE classes, with the existing fallback behavior; no PE number was promoted to a measured or manufacturer-published diameter. Supplemental UK surf ratings are matched to the exact SKU and labeled by market; UK package/spare-spool contents are not assumed to be the US package.

### Existing KVD shallow-spool 300

Existing ID `lew-s-kvd-elite-spinning-reel-300-shallow-kvd300ssg2-338` is retained, with canonical SKU `KVDSS300G2`.

- `reel_type` changes from blank to `Spinning reel`, supported by the manufacturer product.
- The exact-SKU manufacturer table confirms the existing 8 lb / 120 yd mono capacity. A historical retailer 8 lb / 160 yd conflict remains recorded in the original conflicts and warning history, but is no longer an active unqualified warning.
- Original capacity anchors, 0.011-inch assumed diameter, spool space, capacity options, IDs/aliases, ranges and mechanical specs are unchanged.
- The 0.011-inch value is not marked as verified, and no manufacturer diameter evidence was added for KVD.
- No KVD 200 or ordinary KVD 300 correction was made.

### Saragosa SW BFC A 14000XG

The approved exact-model sources describe the light-line billfish/mono application and do not publish an exact-model braid capacity. The page therefore has a mono-first quick answer instead of the generic best-overall-braid label.

This page-only presentation override is maintained in `scripts/next-batch-2026-12-10/reels-build.mjs` after the authoritative generator call, and documented in the manifest's `presentationNote`. Use the batch builder when regenerating these outputs, or preserve that override in a future scoped editorial integration. Calculator defaults and recommendation scoring are not changed by this presentation override.

### Nonessential missing specifications

Five PENN guides have no confirmed exact-model weight/retrieve speed in the cited manufacturer sources. Those values remain absent and are clearly labeled as not confirmed, rather than copied from another variant. Required capacities, exact model/hand/gear, drag and other available manufacturer specifications are retained.

### Affiliate and links

New reel purchase links are honestly labeled Amazon searches using the existing approved helper and tracking tag. No ASIN, stock claim or verified retailer match was invented. Retailer model/size checks and disclosures are preserved. Related public-page links come only from the existing published registry; new pending guide URLs were not inserted into public directories.

## Files owned by this worker

Changed existing data files:

- `data/reels.json`
- `data/reel-diameter-evidence.json`
- `data/reel-page-embeds.json`
- `data/reel-affiliates.json` (new reel mappings only; preserves concurrent parent line mappings)

Added files:

- `scripts/next-batch-2026-12-10/reels-research.mjs`
- `scripts/next-batch-2026-12-10/reels-enrich.mjs`
- `scripts/next-batch-2026-12-10/reels-editorial.mjs`
- `scripts/next-batch-2026-12-10/reels-build.mjs`
- `scripts/next-batch-2026-12-10/reels-csv.mjs`
- `scripts/next-batch-2026-12-10/reels-check.mjs`
- `research/next-batch-2026-12-10/reels*` evidence, pending registry, manifest and this handoff.
- `outputs/next-batch-2026-12-10/reels*` import and validation artifacts.
- 30 owned manufacturer images in `assets/reel-products/next-batch-2026-12-10/`.
- Exactly 30 new guide sets (Squarespace HTML, preview HTML and validation JSON) enumerated in the manifest under `generated/reel-pages/p/`.

The temporary `scripts/next-batch-2026-12-10/node_modules` junction only supplies the bundled tooling; it is not a deliverable and must not be committed. All other shared-worktree changes belong to the parent or other workers and were not reverted.
