import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, webkit } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const staged = process.argv.includes('--staged');
const safariEngine = process.argv.includes('--webkit');
const mode = (staged ? 'staged' : 'live') + (safariEngine ? '-webkit' : '-chromium');
const release = 'manual-units-20261205';
const out = path.resolve('../../outputs/wizard-unit-preservation-2026-12-05');
fs.mkdirSync(out, { recursive: true });
const results = [];
const report = { mode, passed: false, results };
let activePage, activeFrame;
const browser = await (safariEngine ? webkit.launch({ headless: true }) : chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true }));
try {
  for (const width of (process.argv.includes('--mobile') ? [390] : [1440, 390])) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, isMobile: width === 390, hasTouch: width === 390, serviceWorkers: 'block' });
    const served = new Set();
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (/google-analytics|analytics.google|googletagmanager|doubleclick|googlesyndication|mediavine|grow\.me/.test(url.hostname) || /\/collect(?:\?|$)/.test(url.href)) return route.abort();
      if (staged && url.hostname === 'stefanellit.github.io' && url.pathname.startsWith('/reelcalc-wizard/')) {
        const file = url.pathname.slice('/reelcalc-wizard/'.length) || 'index.html';
        if (['index.html', 'js/wizard.js', 'js/wizard-embed-loader.js'].includes(file)) {
          served.add(file);
          return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'application/javascript' : 'text/html', body: fs.readFileSync(file) });
        }
      }
      return route.continue();
    });
    await context.addInitScript(() => {
      window.unitTestEvents = [];
      document.addEventListener('reelcalc:analytics-event', e => window.unitTestEvents.push(e.detail.name));
    });
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); report.applicationErrors = errors; });
    assert.equal((await page.goto('https://www.reelcalc.com/reelcalc-wizard', { waitUntil: 'domcontentloaded' })).status(), 200);
    const iframe = page.locator('#reelcalc-wizard-embed iframe'); await iframe.waitFor();
    await iframe.scrollIntoViewIfNeeded();
    const frame = await (await iframe.elementHandle()).contentFrame();
    activeFrame = frame;
    await frame.waitForFunction(() => typeof state !== 'undefined' && state.lineSourcesInitialized && state.reels.length > 1000);
    assert.match(frame.url(), new RegExp('v=' + release));
    assert(await frame.evaluate(release => Array.from(document.scripts).some(s => s.src.endsWith('/js/wizard.js?v=' + release)), release));
    await frame.locator('[data-reel-category="conventional"]').press('Enter');
    await frame.locator('[data-unit="metric"]').press('Enter');
    await frame.locator('#manualReelToggle').press('Enter');
    assert.equal(await frame.locator('#manualReelRatingMode').inputValue(), 'diameter');
    await frame.locator('#manualReelYards').fill('400');
    await frame.locator('#manualReelLb').fill('0.900');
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
    const snapshot = () => frame.evaluate(() => ({
      diameter: state.manualReel.rated_line_diameter_in, capacity: state.manualReel.capacity_yards,
      reelLb: state.manualReel.rated_line_lb, lineDiameter: state.manualLine.dia_in, lineLb: state.manualLine.lb,
      backingDiameter: state.manualBacking.dia_in, backingLb: state.manualBacking.lb,
      mainLength: state.desiredMainYards,
      fullCapacityYards: calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()),
      backingYards: calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards, getBackingLine(), state.lines).backingYards
    }));
    const before = await snapshot();
    // Keyboard activation avoids pointer races while the parent resizes the iframe.
    for (let n = 0; n < 5; n++) {
      await frame.locator('[data-unit="standard"]').press('Enter');
      assert.deepEqual(await snapshot(), before, 'Physical values changed entering Standard');
      assert.match(await frame.locator('#manualReelStrengthLabel').innerText(), /diameter in/);
      assert.equal(await frame.locator('#manualReelRatingMode').inputValue(), 'diameter');
      await frame.locator('[data-unit="metric"]').press('Enter');
      assert.deepEqual(await snapshot(), before, 'Physical values changed returning to Metric');
      assert.equal(await frame.locator('#manualReelLb').inputValue(), '0.900');
      assert.equal(await frame.locator('#manualLineDiameter').inputValue(), '0.600');
      assert.equal(await frame.locator('#manualBackingDiameter').inputValue(), '0.210');
    }
    const events = await frame.evaluate(() => window.unitTestEvents);
    assert.equal(events.filter(n => n === 'wizard_viewed').length, 1);
    assert.equal(events.filter(n => n === 'wizard_unit_changed').length, 11);
    await frame.locator('#manualReelPanel').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, `${mode}-${width}-metric.png`) });
    await frame.locator('[data-unit="standard"]').press('Enter');
    await frame.locator('#manualReelPanel').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, `${mode}-${width}-standard.png`) });
    await frame.locator('#manualReelLb').fill('0.040');
    await frame.locator('[data-unit="metric"]').press('Enter');
    assert.equal(await frame.locator('#manualReelLb').inputValue(), '1.016');
    assert.equal((await snapshot()).diameter, 0.04);
    await frame.locator('#manualReelLb').fill('');
    await frame.locator('[data-unit="standard"]').press('Enter');
    assert.equal(await frame.locator('#manualReelLb').inputValue(), '');
    assert.equal(await frame.evaluate(() => state.manualReel), null);
    // An explicit change of rating type must ask for a new value, never invent one.
    await frame.locator('#manualReelRatingMode').selectOption('strength');
    await frame.locator('#manualReelLb').fill('80');
    await frame.locator('#mainLineYards').fill('100');
    await frame.locator('#mainLineYards').dispatchEvent('change');
    const strength = await snapshot();
    await frame.locator('[data-unit="metric"]').press('Enter');
    assert.match(await frame.locator('#manualReelStrengthLabel').innerText(), /kg test/);
    assert.deepEqual(await snapshot(), strength);
    await frame.locator('[data-unit="standard"]').press('Enter');
    assert.deepEqual(await snapshot(), strength);
    assert.equal(await frame.locator('#manualReelLb').inputValue(), '80');
    await frame.locator('#manualReelRatingMode').selectOption('diameter');
    assert.equal(await frame.locator('#manualReelLb').inputValue(), '');
    assert.equal(await frame.evaluate(() => state.manualReel), null);
    // Restoring catalog selections and top-level footer navigation remain intact.
    await frame.locator('#manualReelToggle').press('Enter');
    await frame.locator('#reelBrand').selectOption('Daiwa');
    await frame.locator('#reelModel').selectOption('Saltiga LD');
    await frame.locator('#reelSize').selectOption('daiwa-saltiga-ld-80-2spd-sagld80-2spd');
    await frame.locator('#manualLineToggle').press('Enter');
    await frame.locator('#lineBrand').selectOption('Berkley');
    await frame.locator('#lineModel').selectOption('Trilene Big Game');
    await frame.locator('#lineLb').selectOption('30');
    const catalogBefore = await frame.evaluate(() => calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()));
    const activateUnitPointer = async unit => {
      const button = frame.locator(`[data-unit="${unit}"]`);
      await button.scrollIntoViewIfNeeded();
      // Wait for the outer Squarespace page's smooth scrolling and iframe resize.
      let previous, stable = 0;
      for (let attempt = 0; attempt < 50 && stable < 5; attempt++) {
        const box = await button.boundingBox();
        const position = JSON.stringify(box);
        stable = position === previous ? stable + 1 : 0;
        previous = position;
        await page.waitForTimeout(100);
      }
      assert(stable >= 5, 'Embedded unit button did not settle before pointer activation');
      if (width === 390) await button.tap();
      else await button.click();
    };
    await activateUnitPointer('metric');
    await frame.waitForFunction(() => state.unitSystem === 'metric');
    assert.equal(await frame.evaluate(() => calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine())), catalogBefore);
    await activateUnitPointer('standard');
    await frame.waitForFunction(() => state.unitSystem === 'standard');
    assert.equal(await frame.evaluate(() => calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine())), catalogBefore);
    assert.equal(await frame.locator('.site-footer .quick-links a[target="_top"]').count(), 3);
    assert.equal(await frame.locator('.brand-link').getAttribute('target'), '_top');
    assert.equal(await frame.locator('base').count(), 0);
    assert(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(errors, []);
    if (staged) assert.equal(served.size, 3);
    results.push({ width, before, roundTrip: 'unchanged across 10 switches', editingAndClearing: 'passed',
      strengthRating: 'preserved without diameter conversion', catalogCapacityYards: catalogBefore,
      topLevelNavigation: true, unitEvents: 11, wizardViews: 1, horizontalOverflow: false });
    await context.close();
    console.log(`PASS ${mode} ${width}`);
  }
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  if (activePage && !activePage.isClosed()) await activePage.screenshot({ path: path.join(out, `${mode}-failure.png`) }).catch(() => {});
  if (activeFrame) report.failureState = await activeFrame.evaluate(() => ({
    unit: state.unitSystem, manual: state.useManualReel, category: state.reelCategory,
    toggle: el.manualReelToggle.outerHTML, panel: el.manualReelPanel.outerHTML
  })).catch(() => null);
  throw error;
}
finally {
  await browser.close();
  report.completedAt = new Date().toISOString();
  fs.writeFileSync(path.join(out, `${mode}.json`), JSON.stringify(report, null, 2) + '\n');
}
