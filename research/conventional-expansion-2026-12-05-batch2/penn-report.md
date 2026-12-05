# PENN Conventional Expansion, Batch 2

Checked: **2026-12-05**. Research-only delivery. No publishing, calculator edits, catalog edits, or parent-builder execution performed.

## Result

- **109 admitted exact-SKU records**, across **22 families**.
- **70 records have explicit exact-SKU manufacturer mono diameter evidence**. Of these, **20 also have braid diameter evidence**. There are **270 admitted diameter/length rows** in total.
- **102 records have published mono lb/yd options**; **7 use explicit mono m/mm anchors only**, with empty pound-test options rather than invented equivalents.
- **24 left-hand records**. Every hand variant is linked to its own manufacturer SKU and published specifications.
- **20 existing PENN SKUs excluded** after checking both catalogs and the prior research batch.
- **35 candidate records held separately** for suspect capacities, unresolved identities, or ambiguous table headings. Held rows are not in `penn.json`.
- **108 raw manufacturer page/data archives**, plus one archived exact-SKU product photograph. Fetch manifest includes URLs, final URLs, status, timestamps, byte counts, and SHA-256 hashes.
- All 109 introductions identify the exact model and include at least one actual published numeric capacity, net-weight, or retrieve detail. Practical guidance remains separate, original, and model-specific.

The count is exact SKUs, not 109 distinct mechanical designs. It includes separately documented hand, counter, spool, generation and finish choices. Twenty-six records have an explicit Gold/Silver finish label; those are verified manufacturer variants, not invented additional spool configurations.

## Family Counts

| Family | New records |
| --- | ---: |
| Fathom II Level Wind | 11 |
| Fathom II Lever Drag 2-Speed | 7 |
| Fathom II Lever Drag | 5 |
| Fathom II Star Drag Casting Special | 1 |
| Fathom II Star Drag | 3 |
| Fathom Lever Drag 2-Speed, earlier generation | 3 |
| General Purpose Level Wind | 4 |
| International VI, single-speed | 4 |
| International VIS | 4 |
| International VISW | 4 |
| International VISX | 6 |
| Rival II Level Wind | 12 |
| Rival Level Wind | 3 |
| Special Senator | 3 |
| Squall II Level Wind | 5 |
| Squall II Lever Drag | 4 |
| Squall II Star Drag | 5 |
| Squall Lever Drag 2-Speed | 2 |
| Torque Lever Drag 2-Speed | 7 |
| US Senator | 3 |
| Warfare II Level Wind | 12 |
| Warfare II Star Drag | 1 |
| **Total** | **109** |

## Evidence Method

First inspected `data/conventional-guide-reels.json` (41 records), `data/reels.json` (1726 records), and `research/conventional-expansion-2026-12-04/penn.json` (20 records), plus the archived prior PENN source structure and existing extraction implementation. Existing utilities were read only. New collection, assembly, editorial, and test files are confined to `penn-sources/`.

Primary sources were [PENN US conventional reels](https://www.pennfishing.com/collections/conventional-reels), [PENN EU boat/offshore reels](https://www.pennfishing.eu/collections/boat-offshore-reels), and [PENN Australia overhead reels](https://pennfishing.com.au/overhead-reels/), followed by the individual linked product pages. No retailer specifications were admitted.

US/EU HTML is parsed with the existing local `parse5` library. `ProductVariantsMetafields` is joined to the official product `.js` response by **exact variant ID**, preserving the numeric manufacturer SKU, alphanumeric model code, handle side, raw size, original variant title and capacities. Australian rows retain their exact column headings and row cells. Regional joins require the **same numeric SKU and explicit matching model code**; shared size names alone are insufficient.

Every accepted capacity tuple is reproduced in `published_capacity_ratings` with its actual material, original unit, source URL, raw text, and `dateChecked: 2026-12-05`. Only rows explicitly publishing diameter plus length for the exact SKU receive `verified_exact_sku_manufacturer_diameter`. Pound-test ratings are never given that status. Published source ordering is retained; matching duplicate metric tuples from a second source are not repeated, but that source remains archived in `source_evidence`.

The record's `source_evidence.raw_sources` points to the local HTML, official product JSON where applicable, extracted table, variant ID, and exact source fields. The display size label adds verified variant distinctions to avoid page-name collisions; `source_evidence.raw_size_label` preserves PENN's unmodified size label.

All display photographs are conservatively labeled **representative family photos**. Some are manufacturer-linked exact-variant photos, but no broader exact-photo claim is made. Size, hand, finish and counter appearance may differ, as explicitly stated in every image alt text. The exact-SKU photo used for the one admitted two-speed retrieve pair has its own narrower evidence declaration.

## Exclusions

These 20 exact SKUs were already present and were not delivered again:

`FTHII15LD2`, `FTHII25NLD2`, `FTHII30LD2`, `FTHII40NLD2`, `FTHII12SD`, `FTHII25NSD`, `INT50VISW`, `INT80VISW`, `INT16VISX`, `INT50VISX`, `115L2`, `112H2`, `113H2`, `114H2`, `SQLII20LW`, `SQLII30LW`, `SQLII50LW`, `SQLII12SD`, `SQLII15SD`, `SQLII30SD`.

`penn-sources/excluded.json` records their existing IDs and catalog locations. No spinning, low-profile baitcasting, electric, combo, rod or accessory records are admitted. Collection-navigation pages initially exposed Authority, Surfblaster and gift-card links; their archived responses are incidental discovery evidence only and are excluded by product type. Electric and low-profile links were skipped.

## Held Capacity Cases

Full raw conflicting rows, numeric SKUs, source URLs and archive paths are in `penn-sources/held.json`. No suspected value below was silently repaired.

| Held model(s) | Reason |
| --- | --- |
| FTHII30SD / 1505236 | AU braid `626/0.41 521/0.39 453/0.49` m/mm gives less line at the thinner 0.39 mm diameter than at 0.41 mm. Whole SKU held. |
| FTHII40SD / 1505238 | AU braid `741/0.41 617/0.39 530/0.49` has the same internal reversal. Whole SKU held. |
| INT12VISX / 1370775; INT12VISXS / 1419187 | AU/EU mono `130/0.20 110/0.23 80/0.25` m/mm does not reconcile with the published `1510/10 1030/12 880/15` yd/lb. Braid metric and imperial columns also disagree. |
| INT70VIS / 1370783; INT70VISS / 1419235 | Published braid `630/200` yd/lb conflicts with the corresponding `1250/0.72` m/mm row, including both columns on the same AU source row. No correction to an assumed yardage. |
| SQLII30LD / 1594614 | AU braid `580/0.41 480/0.39 415/0.49` has a diameter/length reversal. Optional drag also conflicts, but the capacity issue is the reason for holding the reel. |
| SQLII40LD / 1594616 | AU braid `705/0.41 585/0.39 505/0.49` has a diameter/length reversal. |
| SQL30VSW / 1292937 | AU braid `1824/0.41 1518/0.39 1312/0.49` has a diameter/length reversal. |
| TRQ25NLD2 / 1206028; TRQ25NLD2S / 1501852 | The AU row pairs `245/30` yd/lb with `255/0.54` m/mm, a material length discrepancy rather than ordinary rounding. |
| TRQ60LD2 / 1501855; TRQ60LD2S / 1501856 | Braid `995/95 860/80 735/100` is suspect and non-monotonic by strength. The printed `95` is not assumed to mean `65`. |
| FTHII10XNLD / 1563376 | EU-only mono `320/0.25 300/0.29 205/0.35` has an anomalous first anchor. The AU source confirms SKU/braid but not that mono diameter. No archived US mono row for this SKU was available in the fetched current page. |
| FTHII15XNLDJG / 1655794; FTHII25NLDJG / 1650949; FTHII25NLDHSJG / 1651348 | New AU jigging-family cells reverse the printed m/mm and mono yd/lb headings. Gearing/model distinctions also need confirmation. Pair order was not silently swapped. |

These holds are conservative research decisions, not a claim that the physical reels have defective spools. Different line products can vary, but internally inconsistent published anchors should not quietly become calculation-eligible data.

## Held Identity Cases

- **FTHII10XNLD2 / 1563174:** US gives `FTHII10XNLD2`; AU gives `FTHII10XLND2` for the same numeric SKU. Exact code discrepancy retained, not automatically corrected.
- **TRQ30LD2 / 1206069:** US gives `TRQ30LD2`; AU gives `TRQ30LD2G`. No undocumented alias is introduced.
- **Twelve EU Fathom II two-speed variants:** manufacturer numeric SKUs `1645064`, `1645065`, `1645066`, `1645067`, `1645068`, `1645189`, `1645190`, `1645191`, `1645192`, `1645193`, `1645194`, `1645195` have blank `Model #` fields and differ from the US numeric SKUs. They were neither created as extra models nor used to attach metric anchors to existing US models by size/hand alone.
- **EU Fathom II single-speed 10 left / 1596326; Mag4 515 / 1524490; Mag4 525 / 1524491; Retaliate 10 left / 1621343:** numeric SKU, size and capacity evidence are archived, but `Model #` is blank. Exact alphanumeric identity or distinction remains unresolved; no code was invented.

Together, the capacity and identity sections account for **35 held candidates**.

## Existing-Record Findings

**No existing record was edited.** The additional source check exposed two issues relevant to a future, separately authorized audit:

- Existing **FTHII25NSD / 1505234:** EU/AU mono `255/0.54` m/mm does not reconcile with its `255/30` yd/lb row. AU braid `649/0.36 453/0.41 375/0.39` also reverses the final diameter/length relationship. This batch neither adds those anchors to the existing reel nor changes it.
- Existing **SQLII30LW / 1545928:** the current US braid table and AU braid table disagree. The US archive shows `685/50 570/65 495/80`, while AU shows `1020/30 710/50 590/65`. This observation was not used to modify the existing reel or copied onto another SKU.

FTHII15SD passed the admitted-row checks and remains included. FTHII30SD and FTHII40SD are absent from the delivered array.

## Optional-Spec Gaps

- **Weight:** 12 Warfare II levelwind records use an explicit **Net Weight** variant option in ounces. The other **97** keep `weight_oz: null`. Shopify `variant.weight` is not treated as reel weight. Regional weight fields whose relationship to packaging was not independently established were also left unused.
- **Maximum drag:** **3 nulls**: FTHII60NLDHS has no checked exact-variant value; FTHII40NLDHS has US 40 lb versus AU 14 lb; SQLII25NLD has US/EU approximately 30 lb versus AU 20 lb. These useful capacity-verified records remain admitted.
- **Gear ratio:** **3 nulls**: TRQ30LD2S, TRQ40NLD2S and WARII20LW have regional disagreements. Speed count remains independently established by their family/variant configuration.
- **Bearings:** FTHII15SDCS and WARII30SD remain null where the extracted exact-model comparison table did not verify a count.
- **Retrieve:** 9 single-speed records have explicitly unit-labeled manufacturer retrieve values. Of 33 two-speed records, only **FTHII15XNLD2** has a complete admitted high/low pair: **38/19 inches**, visually transcribed from PENN's exact-SKU product photograph. The photo is archived at `penn-sources/1563176.jpg`; current and prior official product JSON link the same image URL to numeric SKU 1563176. All two-speed `line_retrieve_in` fields remain null. Other two-speed fields were not inferred from gear ratio or from an AU unlabeled recovery pair.
- **Levelwind:** true only for explicitly named levelwind families. Unknown/unchecked absence is omitted, not guessed. Special Senator LW codes are not misclassified as levelwind merely because the letters appear in the SKU.

These gaps are disclosed in each record's notes. They do not populate `data_warnings`, which the supplied parent builder uses as an admission-blocking list; genuinely held records are kept outside the array instead.

## Units and Normalization

- Capacity data are not converted: published yards remain `yd`, meters remain `m`, explicit millimeter diameters remain `diameterMm`, and original pair text remains `sourceRaw`/`raw`.
- Seven EU-only records convert published maximum drag in kilograms to pounds using **1 lb = 0.45359237 kg**, rounded to four decimals. Each includes the original text, conversion factor, source URL and rounding rule in `source_evidence.unit_conversions`. This is only a unit conversion, not an independently tested drag value.
- The `0.9144 m/yd` relation was used for research consistency screening, never to replace the publisher's capacity rows.
- No estimated diameters, bare PE-number conversions, spool-space values, line-strength-to-diameter mappings, or derived two-speed retrieve values are supplied.
- The seven diameter-only records have empty `capacity_options`; their explicit mono diameter anchors satisfy the parent's documented alternate admission route.

## Validation

`node research/conventional-expansion-2026-12-05-batch2/penn-sources/test.mjs` passes all checks:

1. Complete JSON array structure and required keys.
2. Unique IDs, normalized SKU keys and variant display names, including checks against both catalogs and prior PENN research.
3. No held SKU or excluded reel category admitted.
4. All 108 raw archives match their recorded SHA-256 and all cited local evidence paths exist.
5. Every admitted capacity tuple occurs verbatim in an exact-SKU source field with matching material, unit and values.
6. No admitted diameter/length reversal within a cited source and material.
7. Optional unknowns remain null; no synthetic spool-space or diameter fields; two-speed combined retrieve always null.
8. All 109 intros include the exact SKU plus a verified published numeric detail. Original practical guidance is separate.
9. Manufacturer image/source URLs and explicit representative-family labels are present.

The initial catalogs contained 41 conventional and 1726 main records. Tests are read-only with respect to those files. The supplied production builder was inspected for compatibility but not run, because it writes outside the authorized scope.

Final copy review revised only the `editorial_guidance` values for FTHII40NLDHS, FTHII60NLDHS, SQLII25NLD, TRQ40NLD2S and WARII20LW to emphasize angler use and line planning. A before/after comparison verified that every other field, introduction, note and record remained identical. Numeric guidance claims were checked against the existing verified fields, and `editorial.mjs` was kept in sync. The updated output hash and copy-review checks are in `test-results.json`. No production build or browser work was performed.

## Exact Files

All files created by this work are below:

`C:/Users/Tyler/Documents/reelcalc WIZARD/tmp/conventional-wizard-release-2026-12-05/research/conventional-expansion-2026-12-05-batch2/`

- `penn.json`: final **JSON ARRAY**, 109 complete admitted records.
- `penn-report.md`: this report.
- `penn-sources/manifest.json`: fetched primary-source archive inventory and hashes.
- `penn-sources/held.json`: 35 held candidates with full raw evidence and reasons.
- `penn-sources/excluded.json`: 20 existing exact-SKU exclusions and catalog locations.
- `penn-sources/validation.json`: counts, family totals, optional gaps, and declared unit conversions.
- `penn-sources/test-results.json`: passed checks and final `penn.json` SHA-256.
- `penn-sources/collect.mjs`: scoped manufacturer-page collector.
- `penn-sources/research.mjs`: exact-SKU joins, exclusions and hold decisions.
- `penn-sources/editorial.mjs`: original model-specific copy.
- `penn-sources/build.mjs`: deterministic research-only assembly; writes only `penn.json` and files inside `penn-sources/`.
- `penn-sources/test.mjs`: read-only source/data assertions, with its result file inside the same evidence folder.
- `penn-sources/us-*.html`, `us-*.json`, `eu-*.html`, `eu-*.json`, `au-*.html`, `au-*.extracted.json`: raw and structured primary evidence; the manifest gives exact individual filenames.
- `penn-sources/1563176.jpg`: visually verified exact-SKU retrieve photograph copied from the prior read-only evidence archive; matching official image URL retained in the record.

No production catalogs, calculator code, existing research, or publishing configuration were modified by this work.
