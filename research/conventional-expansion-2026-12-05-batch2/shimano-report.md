# Shimano Conventional Reel Research

Checked: 2026-12-05. Research only. No production/catalog/formula edits or publishing were performed by this assignment.

## Delivered

`shimano.json` is a JSON array of **47 new exact-SKU records**: 45 US specification-chart records and 2 UK meter-counter Tekotas. All have mono capacity, cited manufacturer evidence, original introductions containing the exact SKU and one useful published numeric specification, distinct practical guidance, and a manufacturer image with declared scope.

| Family | New records |
| --- | ---: |
| TLD II A | 4 |
| Tyrnos II | 2 |
| Tiagra | 6 |
| Original Talica, single- and two-speed | 7 |
| Talica II A | 3 |
| Talica BFC | 1 |
| Torium A | 8 |
| Tekota A, including two UK meter-counter SKUs | 15 |
| Charter Special | 1 |
| Total | 47 |

No new single-speed TLD remains after duplicate exclusion. Neither remaining Speedmaster II was admitted because its published braid capacity conflicts across official US sources. This batch is new to ReelCalc, not a claim that all models are newly launched or in stock.

## Catalog Checks

Both requested catalogs were inspected before research: `data/conventional-guide-reels.json` (41 records) and `data/reels.json` (1,726). Exact normalized brand/SKU and manufacturer_sku comparisons were repeated during generation. No admitted SKU duplicates either catalog or another admitted record. Input hashes are preserved in `shimano-sources/validation.json`.

Excluded 16 existing Shimano conventional SKUs: TLD15, TLD20, TLD25, SPM8II, SPM10II, SPM12II, SPM16II, TOR14HGA, TOR16HGA, TOR20HGA, TAC12IIA, TAC16IIA, TAC20IIA, TI30A, TI50WA, TI80WA. No matching assigned-family SKU was found in the 1,726-record general catalog. Other-brand records were not modified.

The previous batch's manufacturer records, image verification utility, and build normalization rules were inspected. The old production builder was not run. Its estimated-diameter and spool-space normalization was deliberately not reproduced in this research array.

## Primary Evidence

Raw official HTML, official shop product JSON, DOM-parsed tables, and download receipts with SHA-256 hashes are retained in `shimano-sources/`. US technical charts supply explicitly labeled pounds/yards, ounces, drag pounds and inches per turn. Shop rows corroborate capacities, retrieve hand and actual reel weight; Shopify variant shipping weights are never used.

Representative primary sources include the [US Torium technical chart](https://fish.shimano.com/en-US/product/reels/conventional/stardrag/a075f00002k1r1aqaa.html), [US Talica technical chart](https://fish.shimano.com/en-US/product/reels/conventional/leverdrag/a071000000ozntfaa3.html), [US Tekota chart](https://fish.shimano.com/en-US/product/reels/conventional/stardrag/a0710000021tuh4aac.html), and [official Shimano shop](https://fishshop.shimano.com/collections/shimano-conventional-reels). Each JSON record includes its own exact source URLs, saved files, original table headers and row values.

Regional UK, Australia, New Zealand and Southeast Asia pages were also checked. Regional short display names, internal item codes and spool dimensions were not treated as proof of a US SKU's line diameter. Product availability was not an admission requirement; exact published identity and usable capacity were.

## Diameter Coverage

**4 of 47 records (8.5%) have explicit exact-SKU mono diameter evidence, comprising 7 anchors.** None has a verified braid diameter anchor.

| Exact SKU | Manufacturer mono diameter / length |
| --- | --- |
| TAC25IIA | 0.57 mm / 500 m; 0.66 mm / 385 m |
| TAC40IIA | 0.70 mm / 420 m; 0.81 mm / 330 m |
| TAC50IIA | 0.81 mm / 400 m; 0.91 mm / 310 m |
| TEK301HGLCA | 0.30 mm / 235 m |

Sources: [UK Talica II A](https://fish.shimano.com/en-GB/product/reels/multiplier/leverdrag/a075f00003iit9tqae.html) and [UK Tekota A](https://fish.shimano.com/en-GB/product/reels/multiplier/stardrag/a0710000021tuh4aac.html). The exact SKU appears in each table, and the column explicitly states NYLON MONO(MM-M). Only these seven ratings receive `verified_exact_sku_manufacturer_diameter`.

TEK301HGLCA also preserves the UK table's three separate native LB-M ratings in `published_capacity_ratings`. They are not converted into US capacity options or paired with US pound-test rows to infer line thickness. The other 43 admitted records remain pound-test-capacity records without invented diameter evidence.

## Held Exact US SKUs

These **8 candidate records are absent from shimano.json**. Full conflicting rows and source hashes are in `shimano-sources/held-excluded.json`.

| SKU | Reason |
| --- | --- |
| TOR20PGA | Technical mono: 20-420, 25-340, 30-280. Shop mono: 16/450, 20/320, 25/260. Unresolved capacity conflict. |
| TOR30PGA | Technical mono: 25-420, 30-350, 40-260; braid: 50-1015, 65-515, 80-415. Shop mono: 16/450, 20/320, 25/260; braid: 50/530, 65/330, 80/250. |
| TYR20II | Technical braid 80-600 versus shop 80/660. |
| SPM20II | Technical braid 100-490 versus shop 100/435. |
| SPM25II | Technical braid 65-900 and 100-620 versus shop 65/1010 and 100/470. |
| TOR1500HGA | Braid capacity only; no mono capacity or explicit line-diameter anchor located. |
| TOR2000PGA | Same admission-policy gap. |
| TOR2000HGA | Same admission-policy gap. |

Conflict sources: [Torium shop](https://fishshop.shimano.com/products/torium), [Tyrnos II shop](https://fishshop.shimano.com/products/tyrnos-ii), [Speedmaster II shop](https://fishshop.shimano.com/products/speedmaster-ii-1), and the corresponding saved US technical charts. The [Torium Jigging Special chart](https://fish.shimano.com/en-US/product/reels/conventional/leverdrag/a07f900004grty9iah.html) publishes braid but no mono capacity.

## Additional Holds

- **TYR16, TYR20, TYR30 single-speed:** the [current Australian Tyrnos table](https://fish.shimano.com/en-AU/product/reels/overhead/a075f00002voqfbqau_1.html) confirms these exact item codes but omits capacity. No record admitted from that table alone.
- **Charter Special 1000LD / possible TR1000LD:** the saved Southeast Asia table gives a short model label, not the full US code, and no mono capacity. No cross-market SKU assumption or legacy-spec merge was made. Source: [regional Charter Special](https://fish.shimano.com/en-SG/product/reels/swoverhead/a075f00003wozngqa2.html).
- **Original Talica 12II, 16II, 20II and 25II regional displays:** Southeast Asia still shows older models, but the saved table lacks usable mono capacity and does not consistently expose the full TAC SKU. They were not turned into speculative new records. Source: [regional original Talica](https://fish.shimano.com/en-SG/product/reels/swoverhead/a071000000ozntfaa3.html).
- **Regional aliases and short labels:** New Zealand TRTYN32/TRTYN52 and Southeast Asia numeric model labels were not added as extra US models or mapped into US specifications without an explicit crosswalk. Spool diameter/width is not line diameter. PE-number ratings were not converted.
- **Legacy Tekota, other discontinued TLD/Torium variants, and other Shimano families:** no extra records were padded from retailer listings or unverified legacy tables. Spinning, low-profile and electric reels were excluded.

These additional leads are separate from the eight exact-US candidate holds; they are not counted as completed new records.

## Admitted Gaps

- **Weight null:** TEK501HGLCA (technical 16.4 oz versus shop 16.2 oz), TOR16PGA (technical/UK 19.4 oz versus shop 19 oz). No averaging or shipping-weight substitution.
- **Gear ratio null:** TR2000LD (technical 4.2 versus shop 4.3:1). Its independently published retrieve remains usable; it was not calculated from ratio.
- **Retrieve hand null:** TAC50II, TEK501HGA, TI16, TOR30HGAL, TOR40HGA, TOR40PGA. Exact-SKU capacities are established, but selected sources do not independently state hand. No inference from suffix or photograph.
- **Two-speed pickup incomplete:** TAC8II and TAC10II have a published high-gear retrieve but a blank low-gear retrieve. Both retain `line_retrieve_in: null`; `retrieve_by_gear` and full-pair verification are omitted. Raw high-gear evidence remains available.
- **No published exact-SKU braid rating:** TAC20BFC, TEK500HGLCMA, TEK600HGLCMA. Their braid arrays are empty, not estimated from neighboring models.
- **Levelwind:** true only for Tekota A and Charter Special using explicit manufacturer prose; otherwise omitted as unverified.
- **Tekota application classification:** manufacturer describes fresh- and saltwater use. Records use saltwater_conventional without asserting saltwater-only suitability. UK LCMA models are distinct meter-counter SKUs; their braid capacities are not copied from US LCA models.

The Charter Special technical braid cell contains malformed punctuation, `40-555, 50-550.65-450`. The official shop explicitly separates 40/555, 50/550, 65/450, so those same numbers are used with both source and unit provenance. This is a separator issue, not a differing capacity. Torium TOR16HGAL and TOR30HGA similarly have a malformed first shop braid separator; unambiguous exact-SKU technical rows are used, and the original shop strings remain in evidence.

## Images And Validation

All **34 unique manufacturer image URLs**, covering all 47 records, returned HTTP 200 and decoded successfully in a browser. Original images, dimensions and hashes are retained under `shimano-sources/images/` and `images-verified.json`. There are 29 exact-SKU image mappings and 18 explicitly labeled representative-family mappings. Representative images never claim the exact size or hand.

The array contains 127 mono lb/yd options, 133 braid lb/yd options, 3 additional native mono lb/m ratings, and 7 native mono mm/m anchors. All 18 two-speed reels have null combined retrieve; 16 have fully sourced high/low pickup pairs. Every introduction contains its exact SKU. Spec tables preserve published order and values; no unit conversions were performed. No pound-test-to-diameter, PE-to-mm, gear-to-pickup or shipping-to-reel-weight conversion was used.

## Files

- `shimano.json`: final 47-record array for the parent builder.
- `shimano-report.md`: this summary, exclusions, holds and gaps.
- `shimano-sources/downloads.json`: raw-page receipt manifest with URL, local filename, date and hash.
- `shimano-sources/*.html`, `shop-*.json`, `*.extracted.json`: primary raw evidence, image mappings and parsed tables.
- `shimano-sources/held-excluded.json`: eight exact-US holds and sixteen catalog exclusions with evidence.
- `shimano-sources/validation.json`, `final-validation.json`: counts, catalog hashes and independent validation results.
- `shimano-sources/images-verified.json`, `images/`: verified manufacturer photos and receipts.
- `shimano-sources/editorial.json`, `intro-facts.json`, `fetch.mjs`, `extract.mjs`, `build.mjs`, `verify-images.mjs`, `validate.mjs`: research-only supporting inputs and reproducibility utilities. The build utility writes only the assigned Shimano research files; it does not integrate or publish.
