# Okuma Conventional Expansion, Batch 2

Research date: **2026-12-05**. Deliverable: **63 new exact-SKU records** in `okuma.json`, a JSON array. No production/catalog/formula edits or publishing were performed by this research task. All task writes are within the assigned `okuma*` paths.

## Admission Summary

| Family | New records | Mono | Braid | Explicit diameter models |
| --- | ---: | ---: | ---: | ---: |
| Cold Water original D/DLX | 7 | 7 | 0 | 0 |
| Cold Water A DA/DLA/DHA | 9 | 9 | 9 | 0 |
| Convector B line counter | 2 | 2 | 2 | 2 |
| Convector B Levelwind | 4 | 4 | 4 | 0 |
| Magda Pro DXT/DLXT | 6 | 6 | 6 | 0 |
| Solterra SLX b | 10 | 10 | 10 | 0 |
| Cavalla | 6 | 6 | 6 | 0 |
| Standard gold Makaira II | 4 | 4 | 4 | 0 |
| Alijos II | 6 | 6 | 6 | 0 |
| Classic CLX / Classic Pro XP | 6 | 6 | 6 | 0 |
| Cortez Black | 3 | 3 | 3 | 0 |
| **Total** | **63** | **63** | **56** | **2** |

There are **189 mono strength/yard ratings**, **108 braid strength/yard ratings**, and **6 explicit manufacturer diameter/metre ratings**. These are source-published references, not measurements of actual usable capacity with a particular line or leader.

Both exclusion catalogs were inspected before selection and rechecked at delivery: `data/conventional-guide-reels.json` (41 records) and `data/reels.json` (1,726 records). No admitted exact SKU occurs in either. Comparison normalizes punctuation/case in brand and SKU. Existing Okuma conventional SKUs `MK-10II`, `MK-16II`, `MK-20II`, `MK-30II` were excluded.

## Builder Requirements

- All 63 `size_label` values now retain the full size suffix, including hand, speed and generation letters: `153D`, `153DLX`, `20IIb`, `5IILX`, etc. Normalized brand + model + size-label identities are unique. The original 63 IDs and SKUs were preserved during this fix.
- All 63 intros identify the exact SKU and include a useful published numeric detail. `editorial_numeric_detail` identifies the field, value, unit and source. Original practical guidance is separate from each intro; no personal testing or unsupported species claims are made.
- All 18 two-speed models have `line_retrieve_in: null`. Fifteen retain separately published high/low pickup; the three Solterra two-speeds leave it null because the reviewed regional tables disagree. No pickup was derived from gear ratio.
- The parent builder remains responsible for assumed line diameters and spool-space normalization. This batch does not calculate either.

## Diameter Recheck

Only [CV-15DB and CV-15DLB](https://www.okumafishing.com/en/product/Convector-B-Line-Counter-Reel.html) qualify: their exact manufacturer rows explicitly label `mm/M` and publish **0.35/220, 0.40/170, 0.45/130**. These are retained in metres, separate from the US pound-test/yard rows. No PE-number or pound-test-to-diameter conversion was made. Only these six ratings carry `verified_exact_sku_manufacturer_diameter`.

The requested [Cold Water US chart](https://okumafishingusa.com/products/cold-water) recheck did **not** establish that its parenthetical `0.30`, etc. may be admitted as mm anchors. The actual embedded chart configuration labels the column only `Line Capacity`; the saved table-rendering code uses that label unchanged and adds no unit legend. The [old official Cold Water sheet](https://www.okumafishing.com/Templates/att/Coldwater-Line-Counter-Reel.pdf) labels diameters in mm but leaves the capacity length unit unstated and gives a distinct set of international pairs. The current global Cold Water A, Cavalla and Solterra tables likewise omit capacity length units. Their apparent metric lengths were not guessed or grafted onto US strength ratings.

Detailed evidence: `okuma-sources/diameter-recheck.md`, `cold-water.html`, `cold-water-models-js.html`, and `cold-water-global-pdf.pdf`. The `.html` extension on saved JavaScript is a capture-utility naming choice, not altered content.

## Primary Sources and Regions

US-market records use exact SKU rows in the product pages' `script[data-pdp-variant-data]` JSON, which drives the manufacturer's displayed Models/Specs table. The source is **reel `weight_oz`**, never a Shopify shipping/product weight field. Full raw HTML, unmodified extracted JSON, source URLs and evidence locators are retained.

| Family | US manufacturer page |
| --- | --- |
| Cold Water | https://okumafishingusa.com/products/cold-water |
| Cold Water A | https://okumafishingusa.com/products/cold-water-a-line-counters |
| Convector B | https://okumafishingusa.com/products/convector-b-line-counter-reels |
| Convector Levelwind | https://okumafishingusa.com/products/convector-levelwind-reels |
| Magda | https://okumafishingusa.com/products/magda-pro-dxt-linecounter |
| Solterra | https://okumafishingusa.com/products/solterra-slx-b |
| Cavalla | https://okumafishingusa.com/products/cavalla-lever-drag-reels |
| Makaira | https://okumafishingusa.com/products/makaira |
| Makaira SEa, held | https://okumafishingusa.com/products/makaira-sea |
| Alijos | https://okumafishingusa.com/products/alijos-2-speed-lever-drag-reels |
| Cold Water Wire A, held | https://okumafishingusa.com/products/cold-water-a-wire-line |
| Classic | https://okumafishingusa.com/products/classic-clx-and-classic-pro-xp |
| Cortez | https://okumafishingusa.com/products/cortez-black |

The US [2026-27 catalog page](https://okumafishingusa.com/pages/2026-2027-okuma-catalog) embeds the [manufacturer's FlipHTML5 catalog](https://fliphtml5.com/zjkii/2026-2027-OK-Catalog_Web/). Saved page/config HTML documents that chain. Direct text download returned 403, but browser-search extraction returned the catalog text; its returned excerpts are preserved in `catalog-web-28-33.txt`, `catalog-web-39-42.txt`, and `catalog-web-44-49.txt`, including source line numbers. These files contain wider excerpts than their short filenames suggest; use the printed page/row locator in each record.

Catalog rows supply Magda and Classic braid capacities absent from the shop cells. The exact CVL-45B catalog row resolves the shop's stray `)` in `580/20)` without changing the numbers. Catalog Alijos strike/full columns explicitly establish full-drag maxima. Case-only catalog differences such as `La`/`LA` and footnote stars are preserved in evidence but do not create new SKUs.

International pages are retained separately and identified per record when used for conflict checks. Apart from the two explicitly labeled Convector diameter rows, they do not supply capacity anchors:

- https://www.okumafishing.com/en/product/Convector-B-Line-Counter-Reel.html
- https://www.okumafishing.com/en/product/New-Coldwater-Line-Counter-Reel.html
- https://www.okumafishing.com/en/product/Solterra-b-Lever-Drag-Reel.html
- https://www.okumafishing.com/en/product/Cavalla%2BLever%2BDrag%2BReel.html
- https://www.okumafishing.com/en/product/magdapro-line-counter.html

## Units and Images

US shop/catalog capacity pairs are recorded in their source order as **yards/pound-test**, matching the US manufacturer's published convention and its explicitly written `yds ... lbs` Makaira braid cells. The global Convector table separately labels the reverse strength-first format `LBS/YDS`; its exact 15-size values corroborate the US interpretation. Unitless US table headings are not claimed to verify the parenthetical diameters.

**No numeric unit conversions were made in admitted records.** All `unit_conversions` arrays are empty. Removing formatting commas from `1,000-yds`, trimming spaces, splitting a published pair, or stripping an explicit `oz` suffix is parsing, not a conversion. Metric diameter anchors stay in `m`; no feet, PE numbers or shipping weights were converted into capacity/specifications. Weight/pickup disagreements across regions remain null rather than importing converted alternatives.

Every image URL comes from the corresponding official product page's `og:image`. All images are labeled `representative_family`, including combined-family pages such as Classic CLX/XP and Convector. None is represented as an exact-size, exact-hand photograph. `image-checks.json` records HTTP/MIME availability checks; it is not a visual exact-SKU certification.

## Held Exact SKUs

**23 downloaded US shop variants are held out of `okuma.json`.** Full original specification cells are retained in `okuma-sources/held.json`.

| SKUs | Reason |
| --- | --- |
| CV-20DB, CV-20DLB, CV-30DB, CV-30DLB, CV-30DHB, CV-45DB, CV-45DHB | Global exact-SKU rows repeat the 15-size LBS/YDS and mm/M figures across all larger sizes. US page/catalog give size-specific capacities. Seven unresolved source conflicts; no override selected. |
| CAV-12NII | US mono `350/20,250/25,200/30` versus global diameter row `0.42/300,0.48/200,0.55/150` without a length-unit label. Region/unit reconciliation unresolved. |
| CWL-55HA | US `440/40 (0.60)` versus global `0.60/440` without a length unit. Identical length numbers under apparent different conventions were not treated as equivalent. |
| SLX-50Lb | Published copper plus braid setup (`600 ft.` copper / `1,000 ft. 50-lbs Braid`) is not an independent full-spool braid capacity. |
| AJ-12S SE, AJ-16S SE | Exact US shop mono/braid capacities conflict with the 2026-27 US catalog's SE rows. No neighboring II specification substituted. |
| MK-15TIISEa-GOLD | SEa-GOLD variant embedded in standard Makaira page; generation and braid/topshot scope not reconciled. Not treated as standard gold II. |
| MK-10IISEa, MK-15TIISEa, MK-16IISEa, MK-20IISEA, MK-30IISEA, MK-50IISEA, MK-50WIISEA, MK-80IISEA, MK-80WIISEA, MK-130IISEA | The current catalog explicitly pairs hollow-core braid lengths with separate mono topshots, whereas shop braid cells omit that scope. The flat independent-capacity schema cannot silently represent backing-under-topshot as a full braid spool. MK-10 additionally conflicts numerically: shop 350 yd/50 lb versus catalog 300/50 plus a 100 yd/40 lb topshot. |

## Exclusions and Gaps

- **4 exact duplicates:** MK-10II, MK-16II, MK-20II, MK-30II already exist. They are not new records.
- **2 cosmetic variants:** CW-203D-LE and CW-203DLX-LE are manufacturer-described pink editions. Standard functional counterparts were admitted; cosmetics were not used to pad the count.
- **Andros remains unadmitted.** The legacy 2018 manufacturer sheets identify mm diameters but do not state the associated length units. Two-speed candidates: A-5NIIa, A-5IIa, A-12NSIIa, A-12IIa, A-12SIIa, A-16IIa. Single-speed candidates: A-5NS, A-5S, A-12S. Special-edition candidates: A-12S SE, A-16S SE. These are research candidates, not 11 additional verified records. The first two sheets are locally preserved as `andros-two-pdf.pdf` and `andros-single-pdf.pdf`; exact naming must be rechecked when a fully labeled regional capacity source is obtained. Sources: https://www.okumafishing.com/Templates/att/Andros-2-Speed-Lever-Drag-Reel.pdf ; https://www.okumafishing.com/Templates/att/Andros-Single-Speed-Lever-Drag-Reel.pdf ; https://www.okumafishing.com/Templates/att/Andros-Special-Edition-Lever-Drag-Reel.pdf .
- Global-only Cavalla left/narrow/T-bar and Magda DT/meter-counter variants were not inferred from US counterparts. Their reviewed metric-looking rows lack a capacity length unit. The malformed global Cavalla `CAV-5NIILX-1` identifier was not silently repaired.
- The old US Convector URL redirected to the homepage; it did not establish legacy-generation rows. The US Andros product URL returned 404. SLX-10CSb, found outside the current US shop variant list, was not added without completing a separate exact-market record.
- Low-profile Cold Water 354/454, Cold Water SS and Convector low-profile reels are outside scope. Tenma and Tesoro LDJ braid-only candidates were not admitted without a mono rating or explicit exact-model diameter/length anchor. No spinning or electric reels are included.
- This is a broad verified batch, not a claim to exhaust every historical or regional Okuma conventional variant.

## Null Specification Disclosure

| Field | Nulls / reason |
| --- | --- |
| Weight | 7 Solterra: SLX-20b, SLX-30b, SLX-20IIb, SLX-30IIb, SLX-10Lb, SLX-15Lb, SLX-20Lb. US ounces and global grams materially disagree. |
| Maximum drag | All 10 admitted Solterra: paired US values lack explicit strike/full labels in that table; raw pairs retained. |
| Bearings | All 9 Cold Water A: 2BB+1RB versus 3BB+1RB source disagreement. CAV-5NS-TB: 4BB versus 4HPB designation difference. |
| Retrieve hand | CVL-20B, CVL-30B, CVL-45B, CVL-55B: exact shop field absent; no hand guessed from family photos. |
| Gear ratio | SLX-50WIIb: US 3.1 high gear versus global 3.2; two-speed identity verified. |
| Single-speed pickup | CW-30DA: exact US value has no unit mark. CW-15DLA: US 29.5 in versus global 63 cm. |
| Gear-specific pickup | SLX-20IIb, SLX-30IIb, SLX-50WIIb: regional disagreement; neither ratio-derived nor copied from another SKU. |
| Braid capacity | All 7 original Cold Water D/DLX records: no independent braid rating in the selected exact sources. |
| Levelwind | Omitted where not verified. Solterra L denotes levelwind, not left-hand retrieve; its exact US rows say Right. |

## Files and Validation

- `okuma.json`: final 63-record integration array.
- `okuma-report.md`: this report.
- `okuma-sources/manifest.json`: source URL, final URL, status, bytes, retrieval time, requested check date and SHA-256 for 31 raw downloads, including failed endpoints retained as negative evidence.
- `okuma-sources/*.html`, `*.pdf`, family `*.json`, `*.extracted.json`, and `catalog-web-*.txt`: local raw and extracted evidence.
- `okuma-sources/held.json`: 23 held shop variants and 6 explicit exclusions.
- `okuma-sources/diameter-recheck.md`: requested Cold Water unit audit.
- `okuma-sources/build.mjs`, `extract.py`, `capture.mjs`: reproducible research-only extraction/assembly utilities, following the prior batch's structured extraction approach.
- `okuma-sources/validate.mjs`, `audit.json`, `validation.json`: passing independent data audit, coverage and null lists. Checks include both catalogs, 63 unique normalized path identities, exact SKU/numeric intros, raw source capacities and order, evidence hashes/paths, restricted diameter verification status, and two-speed pickup rules.
- `okuma-sources/check-images.mjs`, `image-checks.json`: representative image URL availability checks.

The production builder, gold-page generator and publication workflows were not run by this task. Numeric intro checks mirror the existing gold-template fallback without editing or invoking its publisher. Other agents' or existing worktree changes were left untouched.
