param(
  [Parameter(Mandatory = $true)][string]$ReelCsv,
  [Parameter(Mandatory = $true)][string]$LineCsv
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$original = Join-Path $root 'outputs/next-batch-2026-12-10/originals'
$oldReelPages = (Get-Content -LiteralPath (Join-Path $original 'data/reel-pages.json') -Raw | ConvertFrom-Json).pages
$oldLinePages = (Get-Content -LiteralPath (Join-Path $original 'data/line-page-imports.json') -Raw | ConvertFrom-Json).pages
$headers = @('Product ID [Non Editable]', 'Variant ID [Non Editable]', 'Product Type [Non Editable]', 'Product Page', 'Product URL', 'Title', 'Description', 'SKU', 'GTIN', 'MPN', 'Option Name 1', 'Option Value 1', 'Option Name 2', 'Option Value 2', 'Option Name 3', 'Option Value 3', 'Price', 'Sale Price', 'On Sale', 'Stock', 'Categories', 'Tags', 'Weight', 'Length', 'Width', 'Height', 'Visible', 'Hosted Image URLs')
$results = @()
foreach ($batch in @(@{file=$ReelCsv; count=30; collection='reel-pages'}, @{file=$LineCsv; count=23; collection='lines'})) {
  $file = (Resolve-Path -LiteralPath $batch.file).Path
  $rows = @(Import-Csv -LiteralPath $file -Encoding utf8)
  if ($rows.Count -ne $batch.count) { throw "Wrong import count in $file : $($rows.Count)" }
  if (($rows[0].PSObject.Properties.Name -join '|') -cne ($headers -join '|')) { throw "Unexpected Squarespace CSV headers: $file" }
  foreach ($key in @('SKU','Product URL','Title')) {
    if (@($rows | Group-Object -Property $key | Where-Object Count -gt 1).Count) { throw "Duplicate $key in $file" }
  }
  foreach ($row in $rows) {
    if ($row.'Product ID [Non Editable]' -or $row.'Variant ID [Non Editable]') { throw "New-product import contains an existing ID: $($row.Title)" }
    if ($row.'Product Type [Non Editable]' -cne 'SERVICE' -or $row.'Product Page' -cne $batch.collection) { throw "Wrong product type/collection: $($row.Title)" }
    if ($row.Visible -cne 'No' -or $row.Price -cne '0' -or $row.Stock -cne 'Unlimited' -or $row.'On Sale' -cne 'No') { throw "Unsafe new guide defaults: $($row.Title)" }
    if ($row.'Product URL' -notmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$') { throw "Invalid slug: $($row.'Product URL')" }
    if (-not $row.Title -or -not $row.SKU -or $row.Description.Length -lt 3000) { throw "Incomplete content: $($row.Title)" }
    if ($row.Description -match '<(?:script|input|select|button|iframe|style)\b') { throw "Interactive markup cannot be imported: $($row.Title)" }
    if ($row.Description -match '(?i)\b(?:add to cart|in stock|sold out|out of stock)\b') { throw "Commerce wording in guide: $($row.Title)" }
    if ($row.'Hosted Image URLs' -notmatch '^https://stefanellit\.github\.io/reelcalc-wizard/assets/') { throw "Unexpected image host: $($row.Title)" }
    if ($batch.collection -eq 'reel-pages') {
      if ($oldReelPages.path -contains ('/reel-pages/p/' + $row.'Product URL')) { throw "Existing reel page duplicated: $($row.Title)" }
    } elseif ($oldLinePages.PSObject.Properties.Name -contains $row.'Product URL') { throw "Existing line page duplicated: $($row.Title)" }
  }
  $results += @{file=$file; count=$rows.Count; collection=$batch.collection; sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLower(); hidden=$true; blankProductIds=$true; duplicates=0; titles=@($rows.Title)}
}
$report = @{date='2026-12-10'; passed=$true; batches=$results}
$report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $root 'outputs/next-batch-2026-12-10/csv-checks.json') -Encoding utf8
$report | ConvertTo-Json -Depth 6
