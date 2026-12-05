import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4200';
const url = base + '/examples/reel-comparison.html';
const catalog = read('data/conventional-guide-reels.json');
const registry = read('data/reel-pages.json');
const primary = read('data/reels.json');
const lines = read('data/lines.json');
const saltiga = catalog.find(reel => reel.sku === 'SAGLD80-2SPD');
const bg = 'daiwa-bg-3000-bg3000-185';
const curado = 'shimano-curado-150-m-150-hg-rh-cu150hgm';
const mono = lines.find(line => line.id === 'berkley-trilene-big-game-monofilament-30');
const braid = lines.find(line => line.id === 'powerpro-spectra-braid-80');
assert(saltiga && mono && braid);
const draft = { ...saltiga, id: 'comparison-test-draft', sku: 'TEST-DRAFT-2SPD', model: 'Test two speed',
  reference_diameter_provenance: 'estimated', capacity_status: 'ready', data_warnings: [], line_retrieve_in: 999,
  retrieve_by_gear: { high: 40, low: 20 }, retrieve_by_gear_verification_status: 'verified',
  retrieve_by_gear_source_url: 'https://manufacturer.example/specs', source_url: 'https://manufacturer.example/specs' };
const unverified = { ...draft, id: 'comparison-test-unverified', sku: 'TEST-UNVERIFIED-2SPD', retrieve_by_gear_verification_status: 'unverified' };
const draftPages = [draft, unverified].map(reel => ({ ...registry.pages.find(page => page.reelId === saltiga.id), reelId: reel.id, verifiedLive: false, path: '/not-published-' + reel.id }));
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true });
let scenarios = 0;
const errors = [];

async function context(viewport, fixtures = true) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await ctx.addInitScript(() => { window.comparisonTestEvents = []; window.gtag = (...args) => window.comparisonTestEvents.push(args); });
  if (fixtures) {
    await ctx.route('**/data/conventional-guide-reels.json*', route => route.fulfill({ json: [...catalog, draft, unverified, draft] }));
    await ctx.route('**/data/reel-pages.json*', route => route.fulfill({ json: { ...registry, pages: [...registry.pages, ...draftPages] } }));
  }
  ctx.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  return ctx;
}
async function ready(page, query = '') {
  await page.goto(url + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#reel-a-input') && !document.querySelector('#comparison-status').textContent.includes('Loading verified reel data'));
  assert.doesNotMatch(await page.locator('#comparison-status').textContent(), /could not.*load/i);
}
async function search(page, side, type, query) {
  await page.locator(`#reel-${side}-selector [data-reel-type="${type}"]`).click();
  await page.locator(`#reel-${side}-input`).fill(query);
  await page.waitForFunction(({ side, query }) => document.querySelector(`#reel-${side}-options`).dataset.query === query, { side, query });
}
async function choose(page, side, type, id) {
  await search(page, side, type, id);
  await page.locator(`#reel-${side}-options [data-reel-id="${id}"]`).click();
}
async function checkLayout(page) {
  const layout = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth,
    buttons: [...document.querySelectorAll('[data-reel-type]')].map(button => ({ height: button.getBoundingClientRect().height, width: button.clientWidth, content: button.scrollWidth })) }));
  assert(layout.overflow <= 1, `Page overflows by ${layout.overflow}px`);
  assert(layout.buttons.every(button => button.height >= 40 && button.content <= button.width + 1), 'category controls fit and retain touch targets');
  const screenshot = await page.screenshot({ fullPage: true });
  assert(screenshot.byteLength > 10000, 'rendered comparison screenshot is not empty');
}

try {
  const actual = await context({ width: 1440, height: 1000 }, false);
  const actualPage = await actual.newPage();
  const batch = catalog.filter(reel => reel.id !== saltiga.id && registry.pages.some(page => page.reelId === reel.id));
  for (let index = 0; index < batch.length; index += 2) {
    const reelA = batch[index], reelB = batch[index + 1] || saltiga;
    await ready(actualPage, `?reel1=${reelA.id}&reel2=${reelB.id}`);
    assert.equal(await actualPage.locator('#reel-a-exact').inputValue(), reelA.id);
    assert.equal(await actualPage.locator('#reel-b-exact').inputValue(), reelB.id);
    assert.equal(await actualPage.locator('#comparison-results').isVisible(), true);
    assert.equal(await actualPage.locator('#setup-heading').isHidden(), true);
    assert.equal(await actualPage.locator('#main-line-yards').inputValue(), '');
    assert.equal(await actualPage.locator('#reel-a-selector [data-reel-type="conventional"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await actualPage.locator('#reel-b-selector [data-reel-type="conventional"]').getAttribute('aria-pressed'), 'true');
  }
  await actual.close();
  console.log(`Real catalog preload checks passed for ${batch.length} additional conventional records.`);
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 375, height: 812 }, { width: 320, height: 720 }]) {
    const ctx = await context(viewport);
    const page = await ctx.newPage();
    await ready(page);
    assert.equal(await page.locator('[data-reel-type="conventional"]').count(), 2);
    assert.equal(await page.locator('#main-line-yards').inputValue(), '100');
    for (const type of ['spinning', 'baitcasting']) {
      await search(page, 'a', type, saltiga.id);
      assert.equal(await page.locator('#reel-a-options .rc-reel-option').count(), 0);
    }
    await search(page, 'a', 'conventional', bg);
    assert.equal(await page.locator('#reel-a-options .rc-reel-option').count(), 0);
    await search(page, 'a', 'conventional', draft.id);
    assert.equal(await page.locator('#reel-a-options .rc-reel-option').count(), 0, 'drafts are not publicly browsable even on localhost');
    await choose(page, 'a', 'conventional', saltiga.id);
    await choose(page, 'b', 'spinning', bg);
    assert.equal(await page.locator('#main-line-yards').inputValue(), '', 'conventional quantities must be intentional');
    assert.equal(await page.locator('#backing-line-product').inputValue(), '');
    assert.match(await page.locator('#setup-comparison').textContent(), /Conventional recommendations are not available/);
    assert.doesNotMatch(await page.locator('#specification-comparison').textContent(), /0 in\/turn/);
    await checkLayout(page);
    await choose(page, 'a', 'baitcasting', curado);
    assert.equal(await page.locator('#main-line-yards').inputValue(), '100', 'existing-category default is restored');
    assert.doesNotMatch(await page.locator('#setup-comparison').textContent(), /Conventional recommendations are not available/);
    await page.goBack();
    await page.goBack();
    await page.waitForFunction(id => document.querySelector('#reel-a-exact').value === id, saltiga.id);
    assert.equal(await page.locator('#reel-a-exact').inputValue(), saltiga.id);
    assert.equal(await page.locator('#main-line-yards').inputValue(), '');
    await page.goForward();
    await page.goForward();
    await page.waitForFunction(id => document.querySelector('#reel-a-exact').value === id, curado);
    assert.equal(await page.locator('#reel-a-exact').inputValue(), curado);
    await ctx.close();
    scenarios++;
  }

  const ctx = await context({ width: 1440, height: 1000 });
  const page = await ctx.newPage();
  const pair = `?reel1=${draft.id}&reel2=${unverified.id}&mainLine=${mono.id}&backingLine=${braid.id}&backing=on`;
  await ready(page, pair);
  assert.equal(await page.locator('#reel-a-exact').inputValue(), draft.id);
  assert.equal(await page.locator('#main-line-yards').inputValue(), '');
  assert.equal(await page.locator('#line-fit-comparison').textContent(), '');
  assert.equal(await page.locator('#setup-heading').isHidden(), true);
  assert.equal(await page.locator('[data-comparison-action="reel-page"]').count(), 0, 'draft pages must not link to unapproved production URLs');
  await page.locator('#main-line-yards').fill('100');
  assert.match(await page.locator('#line-fit-summary').textContent(), /monofilament topshot/);
  const turnRow = page.locator('#line-fit-comparison .rc-comparison-row').filter({ has: page.locator('.rc-row-label', { hasText: /^Main-line handle turns$/ }) });
  assert.match(await turnRow.locator(':scope > div').nth(1).textContent(), /High gear.*About.*Low gear.*About/s);
  assert.doesNotMatch(await turnRow.locator(':scope > div').nth(2).textContent(), /About .* turns/);
  assert.match(await page.locator('#line-fit-comparison').textContent(), /not manufacturer-verified/);
  await page.locator('#main-line-yards').fill('1200');
  await page.waitForFunction(() => new URL(location.href).searchParams.get('mainYards') === '1200', null, { timeout: 5000 });
  assert.equal(new URL(page.url()).searchParams.get('mainYards'), '1200');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#reel-a-exact')?.value === 'comparison-test-draft');
  assert.equal(await page.locator('#main-line-yards').inputValue(), '1200');
  await page.locator('#main-line-yards').fill('');
  await page.waitForFunction(() => !new URL(location.href).searchParams.has('mainYards'), null, { timeout: 5000 });
  assert.equal(new URL(page.url()).searchParams.has('mainYards'), false);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#reel-a-exact')?.value === 'comparison-test-draft');
  assert.equal(await page.locator('#main-line-yards').inputValue(), '');
  await search(page, 'a', 'conventional', draft.id);
  assert.equal(await page.locator(`#reel-a-options [data-reel-id="${draft.id}"]`).count(), 1, 'duplicate catalog entries appear only once');
  await page.locator(`#reel-a-options [data-reel-id="${draft.id}"]`).click();
  await page.locator('#swap-reels').click();
  assert.equal(new URL(page.url()).searchParams.get('reel2'), draft.id);
  const labSource = page.getByRole('combobox', { name: 'main line diameter source', exact: true });
  assert.equal(await labSource.inputValue(), 'manufacturer');
  await page.locator('[data-backing-mode="off"]').click();
  await labSource.selectOption('line_laboratory');
  const labTest = page.getByRole('combobox', { name: 'main Line Laboratory test', exact: true });
  const labId = await labTest.locator('option').nth(1).getAttribute('value');
  assert(labId?.startsWith('line-laboratory:'));
  await labTest.selectOption(labId);
  assert.equal(new URL(page.url()).searchParams.get('mainLine'), labId);
  assert.match(await page.locator('.rc-line-chooser[data-line-role="main"]').textContent(), /Measured diameter/);
  const wizard = new URL(await page.locator('[data-comparison-action="wizard"]').first().getAttribute('href'));
  assert.equal(wizard.searchParams.get('line'), labId);
  assert.equal(wizard.searchParams.get('lineSource'), 'line_laboratory');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#reel-a-exact')?.value === 'comparison-test-unverified');
  assert.equal(await labSource.inputValue(), 'line_laboratory');
  assert.equal(await labTest.inputValue(), labId);
  await checkLayout(page);
  await ctx.close();
  scenarios++;

  for (const mode of ['404', 'network', 'json', 'shape']) {
    const failure = await context({ width: 1000, height: 800 }, false);
    await failure.route('**/data/conventional-guide-reels.json*', route => mode === 'network' ? route.abort('failed') :
      route.fulfill(mode === '404' ? { status: 404, body: '' } : { contentType: 'application/json', body: mode === 'json' ? '{' : '{}' }));
    const p = await failure.newPage();
    await ready(p, `?reel1=${bg}&reel2=${curado}`);
    assert.equal(await p.locator('#comparison-results').isVisible(), true);
    await search(p, 'a', 'conventional', saltiga.id);
    assert.match(await p.locator('#reel-a-search-help').textContent(), /catalog is unavailable/);
    if (!primary.some(reel => reel.id === saltiga.id)) assert.equal(await p.locator('#reel-a-options .rc-reel-option').count(), 0);
    await failure.close();
    scenarios++;
  }

  assert.deepEqual(errors, []);
  console.log(`Conventional comparison browser checks passed: ${scenarios} local-only scenarios; desktop, 375px and 320px screenshots checked in memory; category/URL/history restoration, explicit amounts, topshots, verified two-speed turns and duplicate/failure handling. Remote-host draft gates are covered without navigation in the unit suite.`);
} catch (error) {
  if (errors.length) console.error('Browser errors:', errors);
  throw error;
} finally {
  await browser.close();
}
