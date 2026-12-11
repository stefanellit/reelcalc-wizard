import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baseline = process.argv.includes('--baseline');
const cwd = baseline ? path.join(root, 'outputs/next-batch-2026-12-10/baseline-checkout') : root;
const tests = [
  'test-affiliate-links', 'test-braid-capacity-calibration', 'test-single-braid-anchor-capacity',
  'test-manufacturer-diameter-first', 'test-capacity-rating-conflicts', 'test-selected-line-capacity-warnings',
  'test-wizard-navigation', 'test-wizard-manual-units', 'test-wizard-backing-parity',
  'test-homepage-calculator-v2', 'test-homepage-calculator-loader', 'test-homepage-rating-switch',
  'test-reel-page-capacity-integrity', 'test-reel-page-braid-diameter-calibration', 'test-reel-page-faq-context',
  'test-line-page-engine', 'test-line-page-seaguar-specs', 'test-line-page-multifill-remainder',
  'test-line-page-clarity', 'test-line-page-affiliate-scope', 'test-line-database-tools',
  'test-conventional-capacity-safeguards', 'test-conventional-comparison', 'test-conventional-batch2',
  'test-conventional-reel-pages', 'test-shopping-tracking', 'test-line-guide-links',
  'test-line-resolution-scopes', 'test-line-setup-copy'
];
const reportFile = path.join(root, 'outputs/next-batch-2026-12-10', baseline ? 'baseline-suites.json' : 'current-suites.json');
const previous = baseline ? [] : JSON.parse(fs.readFileSync(path.join(root, 'outputs/next-batch-2026-12-10/baseline-suites.json'))).results;
const results = [];
for (const name of tests) {
  const started = Date.now();
  const result = spawnSync(process.execPath, ['scripts/' + name + '.mjs'], {cwd, encoding: 'utf8', timeout: 180000, maxBuffer: 12e6});
  const before = previous.find(row => row.name === name);
  results.push({name, passed: result.status === 0, exitCode: result.status, durationMs: Date.now() - started,
    baselinePassed: before?.passed, classification: !before ? 'baseline' : result.status === 0 ? 'pass' : before.passed ? 'regression' : 'pre-existing failure; compare diagnostics',
    stdout: result.stdout || '', stderr: result.stderr || '', error: result.error?.message || null});
  fs.writeFileSync(reportFile, JSON.stringify({date: '2026-12-10', baseline, results}, null, 2) + '\n');
  console.log((result.status === 0 ? 'PASS ' : 'CHECK ') + name);
}
console.log(JSON.stringify({passed: results.filter(row => row.passed).length, failed: results.filter(row => !row.passed).map(row => ({name: row.name, classification: row.classification}))}));
