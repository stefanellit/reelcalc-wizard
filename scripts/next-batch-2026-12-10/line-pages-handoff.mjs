import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const dir = 'research/next-batch-2026-12-10';
const scope = read(`${dir}/line-pages-manifest.json`);
const ids = [...scope.newGuideIds, ...scope.existingGuideUpdates];
const pages = read(`${dir}/line-pages-build-results.json`).pages;
const checks = read(`${dir}/line-pages-check-results.json`);
const products = read('data/line-page-products.json').products;
const hash = file => createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
const targets = ['data/line-page-products.json', 'scripts/next-batch-2026-12-10/line-pages*', 'research/next-batch-2026-12-10/line-pages*',
  ...ids.flatMap(id => [`assets/line-products/${id}`, `research/line-pages/${id}.json`, `components/line-pages/${id}.html`, `examples/line-pages/${id}.html`, `generated/line-pages/${id}-squarespace-snippet.html`, `previews/line-pages/${id}-hosted.html`])];
const status = execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...targets], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const files = status.split('\0').filter(Boolean).map(row => ({ status: row.slice(0, 2), file: row.slice(3) }));
const destination = `${dir}/line-pages-handoff.json`;
const handoff = {
  date: '2026-12-10', owner: 'line-page worker', completeWithinScope: true,
  totals: { newGuides: 23, existingGuideUpgrades: 2, catalogRows: 166, verifiedPackageConfigurations: 935 },
  status: 'Page/content/source work complete. Parent reported all 25 initial desktop checks passing; parent owns final mobile/import browser QA, review-status, release, CSV export and publication.',
  newGuideIds: scope.newGuideIds, existingGuideUpdates: scope.existingGuideUpdates,
  families: ids.map(id => ({ ...pages.find(page => page.id === id), status: 'Static/source checks passed; parent browser integration in progress', productConfig: 'data/line-page-products.json#products.' + id, sourcePackSha256: hash(`research/line-pages/${id}.json`), url: 'https://www.reelcalc.com/lines/p/' + products[id].slug })),
  tests: { script: 'scripts/next-batch-2026-12-10/line-pages-check.mjs', pass: checks.passed, totals: checks.totals, report: `${dir}/line-pages-check-results.json`, browserResultsClaimedByWorker: false },
  preserved: ['Calculator formulas and shared runtime untouched by this worker', 'data/lines.json untouched by this worker', 'All 140 unrelated existing product configs unchanged against HEAD', 'Sufix slug, h1, seoTitle, metaDescription and localImagePath unchanged', 'Release, publishedProducts, guide links, import ledgers and review-status untouched by this worker', 'Affiliate tag and existing disclosures reused; all added retailer links labeled searches', 'Related guide links limited to existing verifiedLive reel pages; no links to the new reel/line drafts'],
  sourceConstraints: [
    'Sunline MODEL FC 10 lb: current chart .0102 in/.260 mm retained; representative package photo .0104 in/.260 mm explicitly disclosed in both chart and source copy. Photo is not used as false corroboration.',
    'Seaguar TactX 10/80 lb, Jerry Brown Standard 40/100 lb, Jerry Brown Hollow 800 lb and other plan holds are excluded.',
    'TUF-Line XP is the approved Green exact-SKU subset, not the complete manufacturer lineup.',
    'VARIVAS Super Trout Advance admits only 100 m Misty Brown; conflicting 150/300 m packages remain outside the chart.',
    'Converted inches/mm and approximate package yards are labeled conversions, not independent manufacturer measurements.',
    'Berkley Premium Hollow is 12- or 16-carrier at family level; no exact count per strength is invented.',
    'Tasline X12 manufacturer warning against spinning use, flatter profile and six-point measurement caveat remain visible.',
    'No independent lab match or real-world filled-spool test is claimed. Manufacturer images are representative, not proof every strength/color/length is offered.'
  ],
  parentIntegrationNotes: [
    'Use scripts/next-batch-2026-12-10/line-pages-build.mjs --ids=<IDs> for changed nativeGuide examples. The generic gold renderer alone does not preserve all printed precision, metric package labels or source-specific sidebars.',
    'The existing publishing/build.mjs --ids=<IDs> can consume these generated examples to update parent-owned launch settings; no all-page rebuild is needed.',
    'research/next-batch-2026-12-10/line-pages-launch-settings.json contains the 25 candidate launch entries, without editing production launch-settings.',
    'Parent is handling shared fractional-strength label/query formatting for Toray 1.25 lb and the conventional-feed test fixture. Numeric specs and offshore defaults must stay unchanged.',
    'All three hollow guides keep defaultSpoolYards null, no automatic bulk quantity recommendation, and the exact required hollow-core warning.',
    'New pages stay out of publishedProducts; only the 23 new guides belong in a Hidden import CSV. The two existing Sufix URLs must not be re-imported.'
  ],
  modifiedFiles: [...files.filter(item => item.file !== destination), { status: '??', file: destination }],
  publication: { committed: false, pushed: false, deployed: false, squarespaceChanged: false, csvExported: false }
};
fs.writeFileSync(path.join(root, destination), JSON.stringify(handoff, null, 2) + '\n');
console.log(JSON.stringify({ handoff: destination, files: handoff.modifiedFiles.length, newGuides: 23, updates: 2, staticPass: checks.passed }));
