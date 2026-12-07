import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { newContext, wizardFrame, startServer } from './verify-conventional-batch2-browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const live = process.argv.includes('--live');
const mode = live ? 'live' : 'local';
const out = path.join(root, 'outputs/conventional-capacity-safeguards-2026-12-06');
const registry = json('data/reel-pages.json');
const reels = json('data/conventional-guide-reels.json');
const lines = json('data/lines.json');
const sandbox = vm.createContext({ window: {}, console });
vm.runInContext(read('js/calculator-core.js'), sandbox);
const core = sandbox.window.ReelCalcCore;
const selected = [
  ['shimano-tiagra-80wa-ti80wa', 100, true],
  ['shimano-tiagra-130a-ti130a', 150, true],
  ['shimano-charter-special-2000ld-tr2000ld', 40, true],
  ['penn-international-visw-50-int50visw', 100, true],
  ['penn-international-visw-80-int80visw', 100, true],
  ['penn-international-visx-50-int50visx', 100, true],
  ['penn-fathom-ii-level-wind-15-right-fthii15lw', 30, false],
  ['penn-fathom-ii-star-drag-8xn-right-black-gold-fthii8xnsd', 30, false]
].map(([id, strength, held]) => {
  const reel = reels.find(row => row.id === id);
  const line = lines.find(row => row.id === 'powerpro-spectra-braid-' + strength);
  const page = registry.pages.find(row => row.reelId === id);
  assert(reel && line && page, id);
  return { reel, line, page, held, capacity: core.calculateFullSpoolCapacity(reel, line, { lineCatalog: lines }) };
});
const backing = lines.find(row => row.id === 'maxima-ultragreen-monofilament-80');
const control = reels.find(row => row.id === 'shimano-tiagra-50wa-ti50wa');
const token = 'conventional-safeguards-20261206';
const report = { mode, date: '2026-12-06', checks: [], assets: [], errors: [], adsAndAnalyticsBlocked: true,
  noRetailerNavigation: true, physicalIPhoneSafariTested: false };
const { chromium } = await import(pathToFileURL('C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs').href);
const { server, base } = await startServer({ registry, entries: selected });
const site = live ? 'https://www.reelcalc.com' : base;
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
fs.mkdirSync(path.join(out, 'screenshots'), { recursive: true });

async function noOverflow(surface) {
  assert(await surface.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow');
}
async function selectPageLine(page, mount, role, line) {
  const choice = await page.evaluate(line => {
    const selector = window.ReelCalcLineSelector;
    const item = selector.prepareLines([line])[0];
    return { key: selector.productKey(item), material: item.material };
  }, line);
  await mount.locator('[data-action="material"][data-line-role="' + role + '"][data-material="' + choice.material + '"]').click();
  await mount.locator('[data-role="' + role + '-product"]').selectOption(choice.key);
  await mount.locator('[data-role="' + role + '-strength"]').selectOption(line.id);
}
function close(actual, expected, label, tolerance = 1e-6) {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, label + ': ' + actual + ' != ' + expected);
}
async function warningCheck(container, entry) {
  const warning = container.locator('[data-conventional-shopping-hold]');
  assert.equal(await warning.count() > 0, entry.held, entry.reel.id);
  if (entry.held) {
    const risk = core.assessConventionalShoppingRisk(entry.reel, entry.line);
    assert((await warning.first().innerText()).includes(risk.referenceMessage));
    assert.equal(await warning.first().locator('a').getAttribute('href'), risk.sourceUrl);
  }
}

try {
  if (live) for (const file of ['index.html', 'js/wizard.js', 'js/calculator-core.js', 'js/reel-page-calculator.js',
    'js/squarespace-reel-page-loader.js', 'js/wizard-embed-loader.js', 'examples/reel-comparison.html', 'examples/reel-comparison.js', 'examples/reel-comparison-loader.js',
    'js/recommendation-engine.js', 'js/affiliate-links.js', 'js/analytics.js', 'data/conventional-guide-reels.json', 'data/lines.json']) {
    const response = await fetch('https://stefanellit.github.io/reelcalc-wizard/' + file, { cache: 'no-cache' });
    assert.equal(response.status, 200, file);
    assert.equal((await response.text()).replace(/\r\n/g, '\n'), read(file).replace(/\r\n/g, '\n'), 'Deployed asset differs: ' + file);
    report.assets.push(file);
  }
  for (const width of [1440, 390]) {
    const { context, errors, responses } = await newContext(browser, { registry, entries: live ? [] : selected }, base, width, live);
    if (!live) await context.route(base + '/reel-comparison?**', route => route.fulfill({ status: 200, contentType: 'text/html',
      body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div data-reelcalc-comparison></div><script src="/examples/reel-comparison-loader.js?v=layout-flex-3"></script></body></html>' }));
    try {
      for (const entry of process.argv.includes('--comparison-only') ? [] : selected) {
        const { reel, line, held, capacity } = entry;
        const page = await context.newPage();
        try {
          const frame = await wizardFrame(page, site + '/reelcalc-wizard?' + new URLSearchParams({ reel: reel.id, line: line.id }));
          const actual = await frame.evaluate(() => ({ reel: getActiveReel().id, line: getActiveMainLine().id,
            capacity: calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine()) }));
          assert.equal(actual.reel, reel.id);
          assert.equal(actual.line, line.id);
          close(actual.capacity, capacity, 'Wizard capacity');
          await warningCheck(frame.locator('#capacityResult'), entry);
          const offers = await frame.locator('[data-line-affiliate-link]').evaluateAll(nodes => nodes.map(node => ({ href: node.href, yards: node.dataset.spoolYards })));
          assert.equal(offers.length, held ? 0 : 1);
          if (!held) assert(new URL(offers[0].href).searchParams.has('tag'));
          await noOverflow(frame); await noOverflow(page);
          assert((await frame.locator('script[src*="wizard.js"]').getAttribute('src')).includes(token));
          const navigation = await frame.locator('.site-footer .quick-links a, .brand-link').evaluateAll(nodes => nodes.map(node => node.target));
          assert.deepEqual(navigation, ['_top', '_top', '_top', '_top']);
          await frame.locator('#capacityResult').screenshot({ path: path.join(out, 'screenshots/' + mode + '-wizard-' + reel.id + '-' + width + '.png') });
          for (const units of ['metric', 'standard']) {
            await frame.locator('[data-unit="' + units + '"]').press('Enter');
            close(await frame.evaluate(() => calculateFullSpoolCapacity(getActiveReel(), getActiveMainLine())), capacity, 'Wizard unit roundtrip');
          }
          await frame.locator('[data-backing="yes"]').press('Enter');
          await frame.locator('#backingBrand').selectOption(backing.brand);
          await frame.locator('#backingModel').selectOption(backing.model);
          await frame.locator('#backingLb').selectOption(String(backing.lb));
          const desired = Math.floor(capacity * 0.5);
          await frame.locator('#mainLineYards').fill(String(desired));
          await frame.locator('#mainLineYards').dispatchEvent('change');
          const actualBacking = await frame.evaluate(() => calculateActualLineCalibratedBacking(getActiveReel(), getActiveMainLine(), state.desiredMainYards, getBackingLine(), state.lines).backingYards);
          close(actualBacking, core.calculateActualLineCalibratedBacking(reel, line, desired, backing, lines).backingYards, 'Wizard backing');
          await warningCheck(frame.locator('#backingResult'), entry);
          if (held) assert.equal(await frame.locator('[data-line-affiliate-link]').count(), 0);
          await frame.locator('#lineLb').selectOption('80');
          assert.equal(await frame.locator('[data-conventional-shopping-hold]').count(), 0, 'Stale warning after a different line');
          report.checks.push({ surface: 'embedded_wizard', width, reel: reel.id, line: line.id, held, capacity, backing: actualBacking, offers, frame: frame.url() });
          console.log(mode + ' Wizard ' + width + ' ' + reel.id + ' passed');
        } finally { await page.close(); }

        const guide = await context.newPage();
        try {
          assert.equal((await guide.goto(site + entry.page.path, { waitUntil: 'domcontentloaded' })).status(), 200);
          const mount = guide.locator('[data-reelcalc-calculator]:visible');
          await guide.locator('[data-reelcalc-ready="true"]:visible').waitFor();
          await mount.locator('[data-action="mode"][data-mode="capacity"]').click();
          await selectPageLine(guide, mount, 'main', line);
          await mount.locator('[data-action="calculate"]').click();
          close(await guide.evaluate(() => window.batch2Calculations.at(-1)?.mainLineYards), capacity, 'Reel page capacity', 0.051);
          const output = mount.locator('[data-role="output"]');
          await warningCheck(output, entry);
          assert.equal(await output.locator('[data-affiliate-role]').count(), held ? 0 : 1);
          await output.screenshot({ path: path.join(out, 'screenshots/' + mode + '-page-' + reel.id + '-' + width + '.png') });
          await mount.locator('[data-action="mode"][data-mode="backing"]').click();
          await selectPageLine(guide, mount, 'backing', backing);
          const desired = Math.floor(capacity * 0.5);
          await mount.locator('[data-role="main-yards"]').fill(String(desired));
          await mount.locator('[data-action="calculate"]').click();
          const result = await guide.evaluate(() => window.batch2Calculations.at(-1));
          close(result.backingYards, core.calculateActualLineCalibratedBacking(reel, line, desired, backing, lines).backingYards, 'Reel page backing', 0.051);
          await warningCheck(output, entry);
          if (held) assert.equal(await output.locator('[data-affiliate-role]').count(), 0, 'Both line shopping cards must be paused');
          await noOverflow(guide);
          const sources = await guide.locator('script[src]').evaluateAll(nodes => nodes.map(node => node.src));
          if (live) assert(sources.some(src => src.includes('reel-page-calculator.js?v=' + token)));
          assert(sources.some(src => src.includes('calculator-core.js?v=' + token)));
          await selectPageLine(guide, mount, 'main', lines.find(row => row.id === 'powerpro-spectra-braid-80'));
          assert.equal(await output.locator('[data-conventional-shopping-hold]').count(), 0);
          report.checks.push({ surface: 'reel_page', width, reel: reel.id, line: line.id, held, capacity, backing: result.backingYards });
          console.log(mode + ' Page ' + width + ' ' + reel.id + ' passed');
        } finally { await guide.close(); }
      }
      for (const entry of selected) {
        const page = await context.newPage();
        try {
          const query = new URLSearchParams({ reel1: entry.reel.id, reel2: control.id, mainLine: entry.line.id, backingLine: backing.id, backing: 'off' });
          assert.equal((await page.goto(site + '/reel-comparison?' + query, { waitUntil: 'domcontentloaded' })).status(), 200);
          let surface = page;
          if (live) {
            await page.waitForFunction(() => document.querySelector('#line-fit-comparison') || Array.from(document.querySelectorAll('iframe')).some(frame => frame.src.includes('reel-comparison')));
            if (!await page.locator('#line-fit-comparison').count()) {
              const iframe = page.locator('iframe[src*="reel-comparison"]');
              surface = await (await iframe.elementHandle()).contentFrame();
            }
          }
          try { await surface.locator('#line-fit-comparison .rc-fit-primary').first().waitFor(); }
          catch (error) {
            fs.writeFileSync(path.join(out, mode + '-comparison-failure.txt'), (await surface.locator('body').innerText()) + '\n' + JSON.stringify(errors));
            throw error;
          }
          const output = surface.locator('#line-fit-comparison');
          await warningCheck(output, entry);
          close(Number.parseFloat((await output.locator('.rc-fit-primary').first().innerText()).replace(/,/g, '')), Math.round(entry.capacity), 'Comparison displayed capacity', 0);
          await noOverflow(page); await noOverflow(surface);
          assert((await surface.locator('script[src*="reel-comparison.js"]').getAttribute('src')).includes(token));
          await output.screenshot({ path: path.join(out, 'screenshots/' + mode + '-comparison-' + entry.reel.id + '-' + width + '.png') });
          await surface.locator('[data-backing-mode="on"]').click();
          await surface.locator('#main-line-yards').fill(String(Math.floor(entry.capacity * 0.5)));
          await surface.locator('#main-line-yards').dispatchEvent('input');
          await warningCheck(output, entry);
          report.checks.push({ surface: 'comparison', width, reel: entry.reel.id, line: entry.line.id, held: entry.held, frame: surface.url() });
          console.log(mode + ' Comparison ' + width + ' ' + entry.reel.id + ' passed');
        } finally { await page.close(); }
      }
      report.errors.push(...errors);
      report.loadedVersions = [...new Set([...(report.loadedVersions || []), ...responses.filter(url => /wizard\.js|calculator-core\.js|reel-page-calculator\.js|reel-comparison\.js/.test(url))])];
      assert.deepEqual(errors, [], 'Browser errors');
    } finally { await context.close(); }
  }
  report.passed = true;
} catch (error) { report.error = error.stack; throw error; }
finally {
  fs.writeFileSync(path.join(out, mode + '-browser-verification.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
console.log('PASS: ' + report.checks.length + ' ' + mode + ' desktop/mobile surface checks.');
