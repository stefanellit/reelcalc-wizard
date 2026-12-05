# Daiwa Conventional Batch 2

Checked 2026-12-05. Research only; no production files, catalogs, formulas, publishing, or import operations were changed or run.

## Result

- `daiwa.json` is a JSON array of **62 new exact-SKU records** across 12 model families.
- All 62 have manufacturer-published mono pound-test capacities and published J-Braid capacities: **162 mono ratings, 124 braid ratings**.
- **Zero verified diameter anchors admitted.** Six exact-SKU regional mm/m rows are held separately because their line material is unspecified.
- Six two-speed models have explicitly published high/low retrieve. All six keep `line_retrieve_in: null`; no retrieve was calculated from gearing.
- Thirteen manufacturer family photographs were fetched successfully and preserved locally. Every record labels its image `representative_family`, including cases where a file name happens to name a size.

| Family | Records |
| --- | ---: |
| Saltiga LD | 13 |
| Saltiga Star Drag | 9 |
| Saltist SD | 6 |
| Saltist LW | 4 |
| Saltist Levelwind Line Counter | 4 |
| Seagate Star Drag | 5 |
| Seagate Levelwind | 2 |
| Sealine SLW Levelwind | 1 |
| Sealine SL-3B | 7 |
| Accudepth LC | 8 |
| Prorex LWLC | 2 |
| Great Lakes LC | 1 |

## Duplicate Check

Inspected both requested files before collecting candidates: `data/conventional-guide-reels.json` (41) and `data/reels.json` (1726). HEAD was `2df16ba00bac0837cbd02c8dcdd9cac5d9f7d193`. Existing unrelated worktree modifications were left alone.

Final checks compare IDs and normalized Daiwa SKU/manufacturer-SKU identities against both catalogs, and check unique brand/model/size combinations within the batch. **No duplicate exact SKUs, IDs, or brand/model/size combinations.** `SAGLD80-2SPD` is excluded because it already exists. `baseline-check.json` preserves input counts, hashes, and the Daiwa identity inventory.

The earlier research's Saltiga audit, Shimano Torium record layout, image-verification utility, and conventional builder were inspected. The production builder was not run. No assumed diameter or spool-space field was generated; the parent retains ownership of that normalization.

## Exact-SKU Intro Check

All 62 introductions include the exact SKU at the first reel mention, such as `Saltiga LD10H (SAGLD10H)`. Each has separately authored practical guidance. The text does not claim personal testing. Family applications remain broad unless the manufacturer explicitly identifies an application, such as Prorex muskie trolling or the Saltiga tournament-sailfish variants.

## Primary Evidence

The [Daiwa US conventional collection](https://daiwa.us/collections/saltwater-conventional-reels) and [line-counter collection](https://daiwa.us/collections/line-counter-reels) provided the product identities, exact selector variants, family descriptions, and photographs. Product HTML snapshots are retained, as are the two raw collection JSON responses.

Each saved product page declares `window.DAIWA_SHEETS_PROXY` and requests the [manufacturer's live REELS specification table](https://daiwa-us-sheets-proxy.devotedigital.workers.dev/sheets/specs?ranges=REELS!A1:Z100000). The full raw response is preserved in `reels-specs.json`. `exact-model-rows.json` and every admitted record preserve the exact array pointer, header list, raw row, and column-to-value mapping. Website table access requires its public Daiwa Origin header; no private account or retailer specifications were used.

[Daiwa's catalog page](https://daiwa.us/pages/catalog) embeds [the daiwaus catalog](https://issuu.com/daiwaus/docs/daiwa-2020-catalog). Despite the old URL slug, its saved publication metadata identifies **DAIWA CATALOG 2026-27**, revision `260721143025`. Public page images were saved and the conventional spreads visually inspected: image 27 = printed pages 52-53, image 28 = pages 54-55, image 29 = pages 56-57. These give the explicit lb-test/yards legends, drag/handle context, and cross-source checks.

Important material distinction: the current catalog calls its non-braid capacity column **J-Fluoro**, whereas the live table explicitly calls the admitted column **MONO CAPACITY**. Catalog J-Fluoro rows are **not relabeled as mono**, and differing fluorocarbon values are not silently merged into mono. The catalog supplies unit conventions and selected noncapacity corroboration, not replacement mono ratings. The live mono and J-Braid rows retain their exact values and order.

## Units and Specifications

- Capacities remain original **lb/yd**. `raw` retains each published slash or hyphen pair; `sourceRaw` also identifies model and column.
- No numerical unit conversions were applied to admitted data. Weight remains **oz**, retrieve **in/turn**, drag **lb**. Gear-ratio strings are formatting-only normalized.
- Saltiga slash-separated drag values are interpreted using the catalog's explicit **Strike/Full** heading and matching single-speed maximum figures; `max_drag_lb` uses full drag, with the raw cell preserved.
- Both Prorex weights come from the exact current catalog row's **Wt. (oz.)** column, not empty live cells or Shopify shipping fields.
- No PE-number conversion, generic diameter lookup, inferred line diameter, calculated spool volume, or ratio-derived retrieve appears in the batch.
- The 62 records are new to the repository, not a claim that every model was newly launched in 2026. Only manufacturer-explicit 2025 Saltist SD and 2026 Great Lakes generation designations are populated.

## Held and Excluded

`held.json` contains 20 current-table entries with their complete source rows: 14 braid-only holds, three capacity-conflict holds, one SKU-mismatch hold, one packaging-suffix exclusion, and one existing-SKU exclusion.

| Exact SKU(s) | Decision |
| --- | --- |
| SAGLD50-2SPD | Hold entire model. Live mono 20/640 conflicts with retained manufacturer legacy row 20/660. Live braid 80/460 also conflicts with current catalog 80/440. |
| SASD15H, SASD15HL | Hold both. Live braid 30/330, 40/220 conflicts with current catalog 30/550, 40/330. The live mono row also repeats the smaller size's capacities; no correction guessed. |
| SL15LC3B / SL15LC3BW | Hold identity pair. Live mono table says SL15LC3B, while selector and current catalog say SL15LC3BW. Catalog's J-Fluoro row does not supply a qualifying mono row for the W SKU. |
| SAGLD35JH, SAGLD55JP | Braid-only; no qualifying mono or material-identified diameter anchor. |
| SAGSD10, SAGSD10L, SAGSD15, SAGSD15L | Braid-only; not confused with older SASD star-drag models. |
| SAG300, SAG300H, SAG300L, SAG300HL | Braid-only. |
| SAGSD35, SAGSD35L | Braid-only. |
| SLTSD15J, SLTSD35J | Braid-only; standard SLTSD mono values not transferred. |
| GL40LC-CP | Packaging-suffix row absent from selector; not used to pad the reel count. |
| SAGLD80-2SPD | Existing catalog SKU; excluded. |

Older Saltist two-speed lever-drag (`STTLD20/30/35/40/50-2SPD`), SALTIST15H-50H star-drag, Saltist HA levelwind, Sealine-X SHA, Accudepth Plus B, and Sealine SG-3B rows remain in the raw manufacturer table. Their table-linked US product pages returned 404 during this pass, so no complete new records were admitted from those orphaned family rows. No legacy capacity was substituted into a current renamed SKU. Additional 2027 rows in the raw table are outside the verified public product set and were not admitted.

Lexa LC low-profile reels, spinning reels, and power-assist/electric reels are excluded by scope. The existing Millionaire/Ryoga records were part of the duplicate inventory, not recycled as new conventional records.

## Diameter Check

The [Scandinavian Saltist page](https://www.daiwa.com/scandinavia/product/odieq7l) explicitly pairs STTLW20LCH/30LCH/40LCH/50LCH with 0.35 mm/384 m, 0.40 mm/445 m, 0.50 mm/365 m, and 0.55 mm/320 m. The [Scandinavian Sealine page](https://www.daiwa.com/scandinavia/product/6dpp8cz) pairs SL40LC3B and SL40LC3BL with 0.45 mm/300 m. Both use only **L/C** as the capacity heading, without identifying mono or braid. Raw HTML and `diameter-holds.json` preserve this evidence. None is marked `verified_exact_sku_manufacturer_diameter` or placed in an admitted record.

## Remaining Gaps

- Weight null: SAGLD60H (live 34.5 oz versus catalog 34.6 oz), plus all four Saltist LCH models (live/catalog disagreement).
- Max drag null: all four Saltist LCH models; live exact-model cells are blank.
- Single-speed retrieve null: STTLW20LCH, STTLW30LCH, STTLW40LCH (live versus catalog disagreement). The six two-speed scalar retrieve fields are also null by design, with separately verified high/low rates.
- Bearings null: four Saltist HB models and SLW50H because manufacturer row/prose formulations conflict.
- Drag system null: GL40LC; no mechanism was inferred from a photograph.
- Retrieve hand null: 54 models. Eight have exact textual evidence (SASD10H/10HL plus six catalog-labeled left-hand Sealine/Accudepth models). Unknown hand is not filled from suffix convention or family photos.
- Levelwind omitted where not independently established in cited text. A missing boolean is not a claim that the reel has no levelwind.
- ACDP40LCBL's unusual 42.9 in/turn is explicitly published in both the live table and catalog and is retained, not replaced with its sibling's pickup.
- SASD40A and SASD50A are supported by exact live-table and current catalog rows despite absence from the selector. The HA versions remain distinct records.

## Files and Validation

- `daiwa.json`: final 62-record array.
- `daiwa-report.md`: this report.
- `daiwa-sources/manifest.json`: URL, retrieval time, content type, and SHA-256 for raw page/table/catalog captures.
- `daiwa-sources/reels-specs.json`, collection JSON, and product HTML: original manufacturer evidence.
- `daiwa-sources/catalog-page-27.jpg` through `catalog-page-29.jpg`: inspected catalog table spreads; other captured pages retained as research context.
- `daiwa-sources/exact-model-rows.json`, `held.json`, `diameter-holds.json`: traceable row extraction and holds.
- `daiwa-sources/baseline-check.json`, `validation.json`, `image-validation.json`: counts, identity checks, null inventory, and 13 successful manufacturer image receipts.
- `daiwa-sources/images/`: downloaded representative photographs, not published assets.
- `daiwa-sources/collect.mjs`, `build.mjs`, `editorial.mjs`, `verify.mjs`: reproducible research-only collection, extraction, writing, and validation. Every manual code edit used `apply_patch`; JSON and raw captures are tool-generated evidence outputs.

Final validator passed: required keys, exact SKU in every intro, source-row SKU matching, capacity values/order/raw pairs, dated lb/yd publication rows, new SKU/ID checks against both catalogs, brand/model/size uniqueness, scalar-null two-speed policy, directly published high/low retrieve, local evidence presence, and representative image labeling. All 13 unique family images returned HTTP 200 with image content types and nonempty bodies. No import, production build, commit, or publication was performed.

## Intro Specification Check

The current 62-record JSON and its `editorial.mjs` source now include one useful exact published numeric detail in each introduction: **41 mono capacities, six reel weights, and 15 single-speed retrieve rates**. Exact SKUs and existing feature context are retained. All original guidance is unchanged. A before/after comparison confirmed that `editorial_intro` is the only changed field in every JSON record; no specification, capacity, image, evidence, identity, or null-policy field changed.

`daiwa-sources/verify-intros.mjs` checks the stated figure against both the record and its exact raw manufacturer row, including the published weight suffix in `14.3oz`. It then calls `generateReelPage` in memory using temporary page registrations and retailer-search fixtures. **All 62 full page validations passed**, including `Specification fallback remains model-specific` in `verified-specifications` mode. `daiwa-sources/intro-validation.json` preserves the per-SKU details and validation receipts. No generated HTML, production registration, affiliate file, calculator input, or catalog was written by this check.

The original duplicate baseline was rechecked directly from commit `2df16ba`: 41 conventional records and 1,726 general records, with **zero Daiwa SKU/ID collisions** for this batch. The separate current-worktree `verify.mjs` check now stops at its new-SKU assertion because all 62 records are already present in the main builder's working catalogs. That integration state does not change the original exclusion result; the working catalogs were not edited by this intro revision.

## Final Angler Guidance

The final copy pass replaced internal research commentary in `editorial_guidance` for ACDP15LCBW, SLW50H, SASD40A, STTLW20LCH, STTLW30LCH, STTLW40LCH, SAGLD60H, and GL40LC. SL40LC3B received the same correction because its guidance discussed an unclassified regional diameter source. The nine revised passages now address intended users, line reserve, handle or gearing choices, and mono/braid/topshot planning using the existing verified context. Valid model comparisons remain.

The 62-record JSON parses successfully, and all introductions and guidance match `daiwa-sources/editorial.mjs`. Per-record SHA-256 comparisons of every field except `editorial_guidance` confirm that intros, numeric data, source notes, evidence, and all other fields are unchanged. Only the nine intended guidance values changed. No production build, page generation, browser action, or catalog edit was performed for this final copy pass. The research JSON is final.
