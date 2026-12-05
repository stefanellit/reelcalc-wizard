import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { root, reportDirectory, manifestPath, json, read, repoPath, loadBatch, loadCore, options, normalizedText } from './test-conventional-batch2.mjs';

const runtime = process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const blockedHost = /(?:google-analytics|analytics\.google|googletagmanager|doubleclick|googlesyndication|googleadservices|adservice|mediavine|grow\.me|scorecardresearch|quantserve|facebook|connect\.facebook|hotjar|clarity\.ms|segment\.(?:io|com)|amazon-adsystem)/i;
const blockedPath = /\/(?:collect|g\/collect|analytics|telemetry|beacon|tracking|api\/1\/(?:track|performance|commerce\/analytics))(?:[/?]|$)/i;
const previewPath = entry => `/generated${entry.page.path}-preview.html`;
export const snapshot = async (page, fileName, fullPage = true) => {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${page.url()}: horizontal overflow`);
  let destination;
  if (fileName) {
    assert.match(fileName, /^[a-z0-9-]+\.png$/i, 'Screenshot must have a simple PNG filename');
    destination = repoPath(`${reportDirectory}/screenshots/${fileName}`);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
  }
  assert((await page.screenshot({ fullPage, animations: 'disabled', ...(destination ? { path: destination } : {}) })).byteLength > 10000, `${page.url()}: empty screenshot`);
  return destination;
};

export async function startServer(batch) {
  const aliases = new Map((batch.entries || []).map(entry => [entry.page.path, previewPath(entry)]));
  const server = http.createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Robots-Tag', 'noindex');
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
    try {
      const url = new URL(request.url, 'http://localhost');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/reelcalc-wizard') {
        response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local embedded Wizard verification</title></head><body style="margin:0"><div id="reelcalc-wizard-embed"></div><script src="/js/wizard-embed-loader.js" data-wizard-url="/index.html"></script></body></html>');
        return;
      }
      if (pathname === '/qa/home') {
        response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Local navigation target</title><h1>Local navigation target</h1>');
        return;
      }
      if (pathname === '/favicon.ico') { response.writeHead(204).end(); return; }
      if (pathname === '/') pathname = '/index.html';
      if (pathname === '/reel-comparison') pathname = '/examples/reel-comparison.html';
      if (pathname === '/review') pathname = `/${reportDirectory}/review.html`;
      pathname = aliases.get(pathname) || pathname;
      const file = repoPath('.' + pathname);
      // Resolve symlinks as well as dot segments before serving anything.
      const real = fs.realpathSync(file), relative = path.relative(root, real);
      if (relative.startsWith('..') || path.isAbsolute(relative)) { response.writeHead(403).end(); return; }
      const bytes = fs.readFileSync(real);
      response.writeHead(200, { 'Content-Type': mime[path.extname(real)] || 'application/octet-stream' });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch (error) { response.writeHead(error.code === 'ENOENT' ? 404 : 400).end('Local preview file unavailable'); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

function sampleFamilies(batch) {
  const families = new Map();
  for (const entry of batch.entries) {
    const family = entry.page.family || `${entry.reel.brand}|${entry.reel.model}`;
    if (!families.has(family) || entry.reel.manufacturer_capacity_ratings?.length > families.get(family).reel.manufacturer_capacity_ratings?.length) families.set(family, entry);
  }
  return [...families.values()];
}

export async function newContext(browser, batch, base, width, live = false) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 1000 },
    isMobile: width < 600, hasTouch: width < 600, serviceWorkers: 'block' });
  context.setDefaultTimeout(20000);
  context.setDefaultNavigationTimeout(45000);
  const errors = [], blocked = [], responses = [];
  const assetBase = new URL(batch.registry.assetBaseUrl.replace(/\/$/, '') + '/');
  const site = new URL(batch.registry.siteBaseUrl);
  const unpublished = new Set(batch.entries.map(entry => entry.page.path));
  context.on('page', page => {
    page.on('pageerror', error => {
      if (!live || (error.stack || '').includes(assetBase.origin + assetBase.pathname)) errors.push(error.message);
    });
    page.on('response', response => {
      const url = new URL(response.url());
      if ((url.origin === base || response.url().startsWith(assetBase.href)) && response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
      if (live && response.url().startsWith(assetBase.href)) responses.push(response.url());
    });
    page.on('console', message => {
      if (message.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT|ERR_FAILED|Failed to load resource/.test(message.text()) &&
        (!live || message.location().url?.startsWith(assetBase.href))) errors.push(`console: ${message.text()}`);
    });
    page.on('requestfailed', request => {
      const url = new URL(request.url());
      if (request.failure()?.errorText === 'net::ERR_ABORTED') return;
      if (url.origin === base || request.url().startsWith(assetBase.href)) errors.push(`${request.failure()?.errorText}: ${request.url()}`);
    });
  });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (!['GET', 'HEAD'].includes(request.method()) || blockedHost.test(url.hostname) || blockedPath.test(url.pathname)) {
      blocked.push({ method: request.method(), url: request.url() });
      return route.abort('blockedbyclient');
    }
    // A live-assets run never visits or claims an unpublished Squarespace product page.
    if (live && url.origin === site.origin && unpublished.has(url.pathname)) return route.abort('blockedbyclient');
    if (live || url.origin === base) return route.continue();
    if (url.origin === assetBase.origin && url.pathname.startsWith(assetBase.pathname)) {
      const local = base + '/' + url.pathname.slice(assetBase.pathname.length) + url.search;
      const response = await context.request.get(local);
      try { return await route.fulfill({ response }); }
      finally { await response.dispose(); }
    }
    if (request.isNavigationRequest() && url.origin === site.origin) {
      const destination = ['/', '/home'].includes(url.pathname) ? '/qa/home' : url.pathname;
      return route.fulfill({ status: 302, headers: { location: base + destination + url.search } });
    }
    blocked.push({ method: request.method(), url: request.url() });
    return route.abort('blockedbyclient');
  });
  await context.addInitScript(() => {
    window.batch2Calculations = [];
    document.addEventListener('reelcalc:calculation-completed', event => window.batch2Calculations.push(event.detail));
    window.gtag = () => {};
  });
  return { context, errors, blocked, responses };
}

function lineSamples(batch) {
  const core = loadCore();
  const choose = (type, strength) => {
    const lines = batch.lines.filter(line => line.type === type && core.isLineReady(line)).sort((a, b) => Math.abs(a.lb - strength) - Math.abs(b.lb - strength) || a.id.localeCompare(b.id));
    assert(lines.length, `No ready ${type} line`);
    return lines[0];
  };
  return { mono: choose('Monofilament', 30), braid: choose('Braid', 80) };
}

async function pageLine(page, mount, role, line, lines) {
  const selection = await page.evaluate(({ line, lines }) => {
    const selector = window.ReelCalcLineSelector;
    const prepared = selector.prepareLines(lines).find(item => item.id === line.id);
    return { key: selector.productKey(prepared), material: prepared.material };
  }, { line, lines });
  await mount.locator(`[data-action="material"][data-line-role="${role}"][data-material="${selection.material}"]`).click();
  await mount.locator(`[data-role="${role}-product"]`).selectOption(selection.key);
  await mount.locator(`[data-role="${role}-strength"]`).selectOption(line.id);
}

export async function checkPage(page, entry, batch, base, interactive) {
  const { reel } = entry;
  assert.equal((await page.goto(base + previewPath(entry), { waitUntil: 'domcontentloaded' })).status(), 200);
  const mount = page.locator('[data-reelcalc-calculator]');
  await page.locator('[data-reelcalc-ready="true"]').waitFor();
  assert.equal(await mount.count(), 1);
  assert.equal(await mount.getAttribute('data-reel-id'), reel.id);
  assert((await page.locator('h1').innerText()).includes(entry.check.name));
  assert((await page.title()).toLowerCase().includes(reel.brand.toLowerCase()));
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), batch.registry.siteBaseUrl + entry.page.path);
  await page.locator('.reelcalc-product-image').evaluate(async image => { await image.decode(); if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error('Blank product image'); });
  assert.equal(await mount.locator('[data-action="recommended"]').count(), 0);
  assert.equal(await mount.locator('[data-role="main-strength"]').inputValue(), '');
  assert.equal(await mount.locator('[data-role="backing-strength"]').inputValue(), '');
  await page.locator('[data-affiliate-kind="reel"] .reelcalc-affiliate-link').first().waitFor();
  const affiliate = page.locator('[data-affiliate-kind="reel"]');
  const offers = await affiliate.locator('a.reelcalc-affiliate-link').evaluateAll(links => links.map(link => ({ href: link.href, text: link.textContent, rel: link.rel, target: link.target })));
  assert(offers.length);
  for (const offer of offers) {
    const url = new URL(offer.href);
    assert.equal(url.searchParams.get('tag'), batch.affiliates.retailers.amazon.affiliateTag);
    assert.match(offer.rel, /sponsored/);
    assert.equal(offer.target, '_blank');
    if (url.pathname === '/s') { assert.match(offer.text, /Search/i); assert(url.searchParams.get('k').includes(reel.sku)); }
  }
  assert.match(await affiliate.innerText(), /commission|qualifying purchases/i);
  assert.doesNotMatch(await page.locator('body').innerText(), /\b(?:add to cart|in stock|sold out|out of stock)\b/i);
  assert.equal(await page.locator('.sqs-add-to-cart-button, .product-quantity-input, .product-stock').count(), 0);
  if (interactive) {
    const { mono, braid } = lineSamples(batch), core = loadCore();
    await pageLine(page, mount, 'main', mono, batch.lines);
    await mount.locator('[data-action="calculate"]').click();
    let event = await page.evaluate(() => window.batch2Calculations.at(-1));
    const full = core.capacityBasisForActualLine(reel, mono, batch.lines).capacityYards;
    assert.equal(event?.reelId, reel.id);
    assert.equal(event.mode, 'capacity');
    assert(Math.abs(event.mainLineYards - full) <= 0.051, 'Page capacity does not match existing core');
    await mount.locator('[data-action="mode"][data-mode="backing"]').click();
    await pageLine(page, mount, 'backing', braid, batch.lines);
    const desired = Math.max(1, Math.min(100, Math.floor(full * 0.4)));
    await mount.locator('[data-role="main-yards"]').fill(String(desired));
    await mount.locator('[data-action="calculate"]').click();
    event = await page.evaluate(() => window.batch2Calculations.at(-1));
    const expected = core.calculateActualLineCalibratedBacking(reel, mono, desired, braid, batch.lines);
    assert.equal(event.mode, 'backing');
    assert.equal(event.reelId, reel.id);
    assert(Math.abs(event.backingYards - expected.backingYards) <= 0.051, 'Page backing does not match existing core');
    assert.match(await mount.locator('[data-role="output"]').innerText(), /Braid backing/i);
    await snapshot(page);
  }
}

export async function wizardFrame(page, url) {
  assert.equal((await page.goto(url, { waitUntil: 'domcontentloaded' })).status(), 200);
  const iframe = page.locator('#reelcalc-wizard-embed iframe');
  await iframe.waitFor({ state: 'attached' });
  await iframe.scrollIntoViewIfNeeded();
  const frame = await (await iframe.elementHandle()).contentFrame();
  assert(frame, 'Wizard iframe missing');
  await frame.waitForFunction(() => typeof state !== 'undefined' && state.lineSourcesInitialized && state.reels.length && state.lines.length);
  assert.equal(await iframe.count(), 1);
  assert.equal(await frame.locator('iframe').count(), 0);
  return frame;
}

export async function assertPreload(frame, reel) {
  assert.equal(await frame.evaluate(() => state.selectedReel?.id), reel.id);
  assert.equal(await frame.locator('#reelSize').inputValue(), reel.id);
  assert.equal(await frame.evaluate(() => state.reelCategory), 'conventional');
  assert.equal(await frame.evaluate(() => state.path), 'exact');
  assert.equal(await frame.locator('#exactPanel').isVisible(), true);
  assert.equal(await frame.locator('#recommendPanel').isVisible(), false);
}

async function wizardLine(frame, line, backing = false) {
  const prefix = backing ? 'backing' : 'line';
  await frame.locator(`#${prefix}Brand`).selectOption(line.brand);
  await frame.locator(`#${prefix}Model`).selectOption(line.model);
  await frame.locator(`#${prefix}Lb`).selectOption(String(line.lb));
}

export async function wizardCapacity(frame, reel, batch) {
  const { mono, braid } = lineSamples(batch), core = loadCore();
  await wizardLine(frame, mono);
  const expected = core.calculateFullSpoolCapacity(reel, mono, { lineCatalog: batch.lines });
  const full = await frame.evaluate(() => calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()));
  assert(Number.isFinite(full) && full > 0);
  assert(Math.abs(full - expected) < Math.max(1, expected) * 1e-9, 'Wizard capacity/core mismatch');
  assert.match(await frame.locator('#capacityResult').innerText(), /\d/);
  await frame.locator('[data-backing="yes"]').press('Enter');
  await wizardLine(frame, braid, true);
  const desired = Math.max(1, Math.min(100, Math.floor(full * 0.4)));
  await frame.locator('#mainLineYards').fill(String(desired));
  await frame.locator('#mainLineYards').dispatchEvent('change');
  const actual = await frame.evaluate(() => calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards, getBackingLine(), state.lines).backingYards);
  const backing = core.calculateActualLineCalibratedBacking(reel, mono, desired, braid, batch.lines).backingYards;
  assert(Number.isFinite(actual) && actual >= 0 && Math.abs(actual - backing) <= Math.max(1, backing) * 1e-9, 'Wizard backing/core mismatch');
  assert.match(await frame.locator('#backingResult').innerText(), /backing estimate|backing needed/i);
}

export async function manualUnitRoundtrip(frame) {
  await frame.locator('[data-reel-category="conventional"]').press('Enter');
  await frame.locator('[data-unit="metric"]').press('Enter');
  await frame.locator('#manualReelToggle').press('Enter');
  await frame.locator('#manualReelRatingMode').selectOption('diameter');
  for (const [id, value] of [['manualReelYards', '400'], ['manualReelLb', '0.900']]) await frame.locator('#' + id).fill(value);
  await frame.locator('#manualLineToggle').press('Enter');
  await frame.locator('#manualLineType').selectOption('Monofilament');
  await frame.locator('#manualLineLb').fill('30');
  await frame.locator('#manualLineDiameter').fill('0.600');
  await frame.locator('[data-backing="yes"]').press('Enter');
  await frame.locator('#manualBackingToggle').press('Enter');
  await frame.locator('#manualBackingType').selectOption('Braid');
  await frame.locator('#manualBackingLb').fill('50');
  await frame.locator('#manualBackingDiameter').fill('0.210');
  await frame.locator('#mainLineYards').fill('100');
  await frame.locator('#mainLineYards').dispatchEvent('change');
  const physical = () => frame.evaluate(() => ({
    reelDiameter: state.manualReel.rated_line_diameter_in, reelCapacity: state.manualReel.capacity_yards, reelLb: state.manualReel.rated_line_lb,
    lineDiameter: state.manualLine.dia_in, lineLb: state.manualLine.lb, backingDiameter: state.manualBacking.dia_in, backingLb: state.manualBacking.lb,
    mainYards: state.desiredMainYards, full: calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()),
    backing: calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards, getBackingLine(), state.lines).backingYards
  }));
  const before = await physical();
  for (const [name, value] of Object.entries(before)) if (name !== 'reelLb') assert(Number.isFinite(value) && value > 0, `Invalid manual ${name}`);
  for (let round = 0; round < 3; round++) {
    await frame.locator('[data-unit="standard"]').press('Enter');
    assert.deepEqual(await physical(), before, 'Manual physical values changed in Standard');
    await frame.locator('[data-unit="metric"]').press('Enter');
    assert.deepEqual(await physical(), before, 'Manual physical values changed in Metric');
    for (const [id, value] of [['manualReelLb', '0.900'], ['manualLineDiameter', '0.600'], ['manualBackingDiameter', '0.210']]) assert.equal(await frame.locator('#' + id).inputValue(), value);
  }
  await frame.locator('[data-unit="standard"]').press('Enter');
  await frame.locator('#manualReelLb').fill('0.040');
  await frame.locator('[data-unit="metric"]').press('Enter');
  assert.equal(await frame.locator('#manualReelLb').inputValue(), '1.016');
  await frame.locator('#manualReelLb').fill('');
  await frame.locator('[data-unit="standard"]').press('Enter');
  assert.equal(await frame.evaluate(() => state.manualReel), null);
  assert.equal(await frame.locator('#manualReelLb').inputValue(), '');
  await frame.locator('#manualReelRatingMode').selectOption('strength');
  await frame.locator('#manualReelLb').fill('80');
  const strength = await physical();
  await frame.locator('[data-unit="metric"]').press('Enter');
  assert.deepEqual(await physical(), strength);
  await frame.locator('[data-unit="standard"]').press('Enter');
  assert.deepEqual(await physical(), strength);
  assert.equal(await frame.locator('#manualReelLb').inputValue(), '80');
  return { switches: 6, diameterEditing: true, emptyPreserved: true, strengthPreserved: true };
}

export async function footerNavigation(page, frame, base, live) {
  const links = await frame.locator('.site-footer .quick-links a, .brand-link').evaluateAll(nodes => nodes.map(node => ({ href: node.href, target: node.target })));
  assert(links.length > 1 && links.every(link => link.target === '_top'), 'Footer/brand navigation must target the top-level page');
  assert.equal(await frame.locator('base').count(), 0);
  assert(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await frame.locator('.site-footer .quick-links a').filter({ hasText: /^Home$/ }).press('Enter');
  await page.waitForURL(url => live ? ['/', '/home'].includes(url.pathname) && url.hostname === 'www.reelcalc.com' : url.href === base + '/qa/home');
  assert.equal(await page.locator('#reelcalc-wizard-embed iframe').count(), 0, 'Footer navigated inside the iframe');
}

async function comparisonChecks(page, batch, base, includeAll = false) {
  const published = batch.catalog.find(reel => batch.registry.pages.some(entry => entry.reelId === reel.id && entry.verifiedLive === true));
  assert(published, 'Comparison requires a baseline public conventional model');
  const ready = async query => {
    assert.equal((await page.goto(base + '/examples/reel-comparison.html' + query, { waitUntil: 'domcontentloaded' })).status(), 200);
    await page.waitForFunction(() => document.querySelector('#reel-a-input') && !document.querySelector('#comparison-status').textContent.includes('Loading verified reel data'));
    assert.doesNotMatch(await page.locator('#comparison-status').innerText(), /could not.*load/i);
  };
  const search = async (type, query) => {
    await page.locator(`#reel-a-selector [data-reel-type="${type}"]`).click();
    await page.locator('#reel-a-input').fill(query);
    await page.waitForFunction(query => document.querySelector('#reel-a-options').dataset.query === query, query);
  };
  await ready('');
  await search('conventional', published.id);
  assert.equal(await page.locator(`#reel-a-options [data-reel-id="${published.id}"]`).count(), 1);
  await page.locator(`#reel-a-options [data-reel-id="${published.id}"]`).click();
  assert.equal(await page.locator('#reel-a-exact').inputValue(), published.id);
  for (const type of ['spinning', 'baitcasting']) {
    await search(type, published.id);
    assert.equal(await page.locator('#reel-a-options .rc-reel-option').count(), 0, 'Category search leaked conventional reels');
  }
  // Drafts are not browsable, but explicit local IDs must remain reviewable.
  await ready('');
  for (const { reel } of sampleFamilies(batch)) {
    await search('conventional', reel.id);
    assert.equal(await page.locator(`#reel-a-options [data-reel-id="${reel.id}"]`).count(), 0, 'Hidden guide became publicly browsable');
  }
  const targets = includeAll ? batch.entries : sampleFamilies(batch);
  const secondPublished = batch.catalog.find(reel => reel.id !== published.id && batch.registry.pages.some(entry => entry.reelId === reel.id && entry.verifiedLive === true));
  assert(secondPublished, 'Comparison requires two distinct baseline public models');
  const reels = targets.length ? targets.map(entry => entry.reel) : [published, secondPublished];
  for (let index = 0; index < reels.length; index += 2) {
    const first = reels[index], second = reels[index + 1] || published;
    await ready('?' + new URLSearchParams({ reel1: first.id, reel2: second.id }));
    for (const [side, reel] of [['a', first], ['b', second]]) {
      assert.equal(await page.locator(`#reel-${side}-exact`).inputValue(), reel.id);
      assert.equal(await page.locator(`#reel-${side}-selector [data-reel-type="conventional"]`).getAttribute('aria-pressed'), 'true');
    }
    assert.equal(await page.locator('#comparison-results').isVisible(), true);
    assert.equal(await page.locator('#setup-heading').isHidden(), true);
    assert.equal(await page.locator('#main-line-yards').inputValue(), '');
    const guideLinks = await page.locator('[data-comparison-action="reel-page"]').evaluateAll(links => links.map(link => new URL(link.href).pathname));
    for (const entry of batch.entries) assert(!guideLinks.includes(entry.page.path), 'Comparison advertises an unpublished guide');
  }
  await page.locator('#swap-reels').click();
  const beforeReload = await page.locator('#reel-b-exact').inputValue();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(id => document.querySelector('#reel-b-exact')?.value === id, beforeReload);
  await snapshot(page);
  return { publicSelector: true, categoryIsolation: true, hiddenFamilies: sampleFamilies(batch).length, explicitPreloads: reels.length, swapAndReload: true };
}

async function verifyHostedAssets(context, batch, requested = [], includeBatchAssets = true) {
  const base = batch.registry.assetBaseUrl.replace(/\/$/, '') + '/';
  const urls = new Set((includeBatchAssets ? ['index.html', 'wizard.css', 'js/wizard.js', 'js/wizard-embed-loader.js', 'js/squarespace-reel-page-loader.js',
    'js/calculator-core.js', 'js/reel-page-calculator.js', 'js/reel-page-runtime.js', 'css/reel-page.css',
    'data/conventional-guide-reels.json', 'data/reel-pages.json', 'data/reel-page-embeds.json', 'data/reel-affiliates.json'] : [])
    .map(file => new URL(file, base).href));
  if (includeBatchAssets) for (const entry of batch.entries) urls.add(entry.page.imageUrl);
  for (const url of requested) urls.add(url);
  for (const url of urls) {
    assert(url.startsWith(base), `Expected hosted local asset: ${url}`);
    const localFile = decodeURIComponent(new URL(url).pathname.slice(new URL(base).pathname.length)) || 'index.html';
    const local = fs.readFileSync(repoPath(localFile));
    const response = await context.request.get(url, { timeout: 45000 });
    try {
      assert.equal(response.status(), 200, `Hosted asset unavailable: ${url}`);
      const remote = await response.body();
      if (localFile.endsWith('.json')) assert.deepEqual(JSON.parse(remote.toString()), JSON.parse(local.toString()), `Hosted data differs: ${url}`);
      else if (/\.(?:js|css|html)$/.test(localFile)) assert.equal(normalizedText(remote.toString()), normalizedText(local.toString()), `Hosted asset differs: ${url}`);
      else assert(remote.equals(local), `Hosted image differs: ${url}`);
    } finally { await response.dispose(); }
  }
  return { comparedUrls: urls.size, comparison: 'local bytes (JSON structures and text line endings normalized)' };
}

export async function runBrowser(args) {
  args = { ...args, liveAssets: Boolean(args.liveAssets || args.liveOnly) };
  assert(!(args.comparisonOnly && args.liveAssets), '--comparison-only cannot be combined with live checks');
  const batch = args.comparisonOnly ? { entries: [], catalog: json('data/conventional-guide-reels.json'), registry: json('data/reel-pages.json') } : await loadBatch(args);
  const { chromium } = await import(pathToFileURL(runtime).href);
  const { server, base } = args.liveOnly ? { server: null, base: 'http://127.0.0.1' } : await startServer(batch);
  const report = { mode: args.comparisonOnly ? 'comparison-only' : args.liveOnly ? 'live-assets-and-embedded-wizard-only' : 'local-batch-previews', manifestPath: args.comparisonOnly ? null : manifestPath,
    publicPagesVerifiedLive: false, productionChanged: false, votesSubmitted: false, screenshots: [], results: [] };
  let browser;
  const run = async (name, work) => {
    try { const detail = await work(); report.results.push({ name, status: 'passed', detail }); console.log(`PASS ${name}`); }
    catch (error) { report.results.push({ name, status: 'failed', error: error.stack || error.message }); console.error(`FAIL ${name}: ${error.message}`); }
  };
  try {
    const executablePath = process.env.BROWSER_PATH || process.env.BROWSER_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
    browser = await chromium.launch({ headless: true, ...(fs.existsSync(executablePath) ? { executablePath } : {}) });
    for (const width of args.liveOnly ? [] : [1440, 390]) {
      if (!args.comparisonOnly) await run(`Local candidate pages ${width}px`, async () => {
        const { context, errors } = await newContext(browser, batch, base, width);
        try {
          const page = await context.newPage(), samples = sampleFamilies(batch), sampleIds = new Set(samples.map(entry => entry.reel.id));
          const brandSamples = new Map();
          for (const entry of samples) if (!brandSamples.has(entry.reel.brand)) brandSamples.set(entry.reel.brand, entry.reel.id);
          const targets = width === 1440 ? batch.entries : samples;
          let completedPreviews = 0;
          console.log(`CHECK local previews ${width}px: ${targets.length} pages`);
          for (const entry of targets) {
            await checkPage(page, entry, batch, base, sampleIds.has(entry.reel.id));
            if (brandSamples.get(entry.reel.brand) === entry.reel.id) {
              const brandSlug = entry.reel.brand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
              const file = await snapshot(page, `page-${brandSlug}-${width}.png`);
              report.screenshots.push({ kind: 'candidate-page', brand: entry.reel.brand, reelId: entry.reel.id, width, path: file });
            }
            completedPreviews++;
            if (completedPreviews % 25 === 0) console.log(`PROGRESS local previews ${width}px: ${completedPreviews}/${targets.length}`);
          }
          assert.deepEqual(errors, []);
          return { previews: targets.length, interactiveFamilies: samples.length, imagesDecoded: targets.length, savedBrandScreenshots: brandSamples.size, otherScreenshots: 'in-memory', errors: 0 };
        } finally { await context.close(); }
      });
      if (!args.comparisonOnly) await run(`Embedded local Wizard ${width}px`, async () => {
        const { context, errors } = await newContext(browser, batch, base, width);
        try {
          const page = await context.newPage(), targets = width === 1440 ? batch.entries : sampleFamilies(batch);
          let completedPreloads = 0;
          console.log(`CHECK local Wizard ${width}px: ${targets.length * 2} ID/SKU preloads`);
          for (const entry of targets) {
            for (const token of [entry.reel.id, entry.reel.sku]) {
              const frame = await wizardFrame(page, base + '/reelcalc-wizard?' + new URLSearchParams({ reel: token }));
              await assertPreload(frame, entry.reel);
              if (token === entry.reel.id) {
                await wizardCapacity(frame, entry.reel, batch);
                if (entry === targets[0]) {
                  await frame.locator('#backingResult').scrollIntoViewIfNeeded();
                  const file = await snapshot(page, `wizard-${width}.png`, false);
                  report.screenshots.push({ kind: 'local-embedded-wizard', reelId: entry.reel.id, width, path: file });
                }
              }
              completedPreloads++;
              if (completedPreloads % 50 === 0) console.log(`PROGRESS local Wizard ${width}px: ${completedPreloads}/${targets.length * 2} preloads`);
            }
          }
          const entry = targets[0];
          await checkPage(page, entry, batch, base, false);
          const wizardLink = page.locator('a[href*="reelcalc-wizard?"]').first();
          assert.equal(await wizardLink.getAttribute('target'), null, 'Wizard CTA should navigate the current preview');
          await wizardLink.click();
          await page.waitForURL(url => url.pathname === '/reelcalc-wizard');
          const frame = await (await page.locator('#reelcalc-wizard-embed iframe').elementHandle()).contentFrame();
          await frame.waitForFunction(() => typeof state !== 'undefined' && state.lineSourcesInitialized);
          await assertPreload(frame, entry.reel);
          const units = await manualUnitRoundtrip(frame);
          await snapshot(page);
          await footerNavigation(page, frame, base, false);
          assert.deepEqual(errors, []);
          return { exactIdAndSkuPreloads: targets.length * 2, capacityAndBacking: targets.length, units, previewToWizard: true, topLevelFooter: true };
        } finally { await context.close(); }
      });
      await run(`Current comparison selectors/catalog ${width}px`, async () => {
        const { context, errors } = await newContext(browser, batch, base, width);
        try {
          const detail = await comparisonChecks(await context.newPage(), batch, base, width === 1440);
          assert.deepEqual(errors, []);
          return detail;
        } finally { await context.close(); }
      });
    }
    if (args.liveAssets && !args.comparisonOnly) for (const width of [1440, 390]) await run(`Public embedded Wizard ${width}px and hosted assets (not product-page publication)`, async () => {
      const { context, errors, responses } = await newContext(browser, batch, base, width, true);
      try {
        const assets = width === 1440 ? await verifyHostedAssets(context, batch) : null;
        const page = await context.newPage();
        const targets = width === 1440 ? batch.entries : sampleFamilies(batch);
        const first = targets[0];
        let completedSelections = 0;
        console.log(`CHECK live Wizard ${width}px: ${targets.length} ${width === 1440 ? 'new-model' : 'family-sample'} selections`);
        const frame = await wizardFrame(page, batch.registry.siteBaseUrl + '/reelcalc-wizard?' + new URLSearchParams({ reel: first.reel.id }));
        await assertPreload(frame, first.reel);
        const actualCatalog = await frame.evaluate(() => state.reels.filter(reel => reelCategoryFor(reel) === 'conventional'));
        assert.deepEqual(actualCatalog, batch.catalog, 'Public embedded Wizard loaded stale/different conventional data');
        for (const { reel } of targets) {
          await frame.locator('#reelBrand').selectOption(reel.brand);
          await frame.locator('#reelModel').selectOption(reel.model);
          await frame.locator('#reelSize').selectOption(reel.id);
          await assertPreload(frame, reel);
          await wizardCapacity(frame, reel, batch);
          completedSelections++;
          if (completedSelections % 50 === 0) console.log(`PROGRESS live Wizard ${width}px: ${completedSelections}/${targets.length} selections`);
        }
        await frame.locator('#backingResult').scrollIntoViewIfNeeded();
        const file = await snapshot(page, `wizard-live-${width}.png`, false);
        report.screenshots.push({ kind: 'public-embedded-wizard', reelId: targets.at(-1).reel.id, width, path: file });
        const units = await manualUnitRoundtrip(frame);
        assert(responses.length, 'No hosted Wizard asset responses observed');
        const loadedAssets = await verifyHostedAssets(context, batch, responses, false);
        await footerNavigation(page, frame, base, true);
        assert.deepEqual(errors, []);
        return { width, allBatchAssets: assets, loadedAssets, catalogEquality: true, catalogRecords: batch.catalog.length,
          selectionCoverage: width === 1440 ? 'all new models' : 'one model per family', publicWizardSelections: targets.length,
          manualUnits: units, topLevelFooter: true, publicProductPagesChecked: 0 };
      } finally { await context.close(); }
    });
    report.failed = report.results.filter(result => result.status === 'failed').length;
    report.passed = report.results.length - report.failed;
    report.liveAssets = args.liveAssets ? 'requested; see separate result' : 'not checked';
    return report;
  } finally {
    try { if (browser) await browser.close(); }
    finally { if (server) { server.closeAllConnections(); await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); } }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const raw = process.argv.slice(2), comparisonOnly = raw.includes('--comparison-only'), liveOnly = raw.includes('--live-only');
    const args = { ...options(raw.filter(arg => !['--comparison-only', '--live-only'].includes(arg)), true), comparisonOnly, liveOnly };
    args.liveAssets ||= liveOnly;
    assert(!(comparisonOnly && args.liveAssets), '--comparison-only is local and cannot be combined with --live-assets or --live-only');
    if (args.help) console.log(`Usage: node scripts/verify-conventional-batch2-browser.mjs [--wait-manifest=SECONDS] [--live-assets | --live-only]\n       node scripts/verify-conventional-batch2-browser.mjs --comparison-only\n--live-only implies --live-assets and skips all local previews, local Wizard and comparison checks. Live Wizard checks all new models at 1440px and one per family at 390px, with catalog equality, manual units and top-level footer navigation at both widths.\nLocal mode uses a port-0 server and candidate-generated previews. Saves one page per brand and one Wizard per width in ${reportDirectory}/screenshots; live Wizard screenshots use a separate wizard-live prefix.\nSaved absolute paths and reel IDs appear in the JSON report. Missing manifest exits 2. Live checks do not claim hidden Squarespace pages are published.`);
    else {
      const report = await runBrowser(args);
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = report.failed ? 1 : 0;
    }
  } catch (error) { console.error(error.stack || error.message); process.exitCode = error.exitCode || 1; }
}
