# Cold Water Diameter Recheck

Checked 2026-12-05 after the requested review of `330/10 (0.30)`.

- US exact product: https://okumafishingusa.com/products/cold-water
- The saved `cold-water.html` embeds the actual table configuration. Both `config.specColumns` and `config.variantMetafields` label `line_capacity` only `Line Capacity`.
- `cold-water-models-js.html` is the exact manufacturer table-rendering JavaScript asset, despite the capture utility's `.html` extension. Its `renderTable()` uses `createTh(col.label)` unchanged. It does not add lbs/yds/mm or another capacity legend. Expanded details likewise use the supplied labels.
- Therefore the parenthetical `0.30`, `0.32`, etc. remain raw source text, not verified mm anchors. A numeric pattern is not a published unit label.
- The old official PDF at https://www.okumafishing.com/Templates/att/Coldwater-Line-Counter-Reel.pdf is preserved as `cold-water-global-pdf.pdf`. It is a 2018 sheet, not a current-generation source. Its column says `Monofilament line capacity (diameter in mm.)`, but does not state the length unit. Its CW-153D row uses `0.35/220, 0.40/170, 0.45/130`, not the US `330/10 (0.30)` row. It cannot establish the unit of US parentheticals or justify a guessed metric length unit.
- The current global Cold Water A table similarly labels mono capacity `(mm)` without a length unit. It is preserved in `global-cold-water-a.html` and is not used to add diameter anchors.
- A regional Brazilian search result labels its column `(m/mm)` while printing pairs in the opposite apparent order, and contains `CW-203D DLX` rather than the US SKU. It was not admitted or used to resolve the US chart: https://www.okumafishing.com.br/cold-water .

Outcome: **no additional verified diameter anchors**. The batch remains at 2 diameter-supported models and 6 explicit mm/m ratings, all from the exact CV-15DB/CV-15DLB rows of the global Convector B table. The US strength/yard ratings remain separate; none of the parenthetical values is promoted to a guessed diameter.
