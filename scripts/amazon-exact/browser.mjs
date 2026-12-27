import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {newContext,startServer} from '../verify-conventional-batch2-browser.mjs';

const {chromium} = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
  : await import('playwright');
const read = name => JSON.parse(fs.readFileSync(new URL('../../data/' + name + '.json',import.meta.url)));
const batch = {registry:read('reel-pages'),entries:[]};
const reel = read('reels').find(r=>r.sku==='BG3500');
const other = read('reels').find(r=>r.sku==='BTLIV2000');
const line = read('lines').find(l=>l.id==='powerpro-spectra-braid-20');
const {server,base} = await startServer(batch);
let browser;
try {
  browser = await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH});
  for(const width of [1440,390]){
    const {context,errors} = await newContext(browser,batch,base,width,false);
    context.setDefaultTimeout(9000);
    try {
      const page = await context.newPage();
      const visit = path => page.goto(base + path,{waitUntil:'domcontentloaded'});
      async function verify(selector,asin,part) {
        const link = page.locator(selector).first();
        await link.waitFor({state:'visible'});
        const a = await link.evaluate(a=>({url:a.href,match:a.dataset.matchType || a.dataset.linkType,
          rel:a.rel, text:a.textContent, overflow:a.scrollWidth - a.clientWidth}));
        const url = new URL(a.url);
        assert.equal(url.hostname,'www.amazon.com');
        assert.deepEqual(url.searchParams.getAll('tag'),['reelcalc-20']);
        assert.equal(url.pathname,asin?'/dp/'+asin:'/s',a.text);
        assert.equal(a.match,asin?'exact':'generic_search');
        assert.match(a.rel,/sponsored/);
        if (part) assert(a.text.includes(part),a.text);
        assert(a.overflow<=2, 'button overflow: '+a.text);
      }
      await visit('/examples/line-pages/powerpro-spectra.html?lb=20&spool=150');
      await verify('#rcSelectedLineCta','B003S0XLWS','20 lb - 150 yd - Moss Green');
      await page.locator('#rcSpool').selectOption('300');
      await verify('#rcSelectedLineCta','B003CUNZTS','20 lb - 300 yd - Moss Green');
      await page.locator('#rcSpool').selectOption('1500');
      await verify('#rcSelectedLineCta',null,'Search Amazon');
      await visit('/index.html?reel='+reel.id);
      await verify('[data-reel-affiliate-link]','B01JH8FHQM');
      await visit('/index.html?reel=shimano-tiagra-80wa-ti80wa&line='+line.id+'&mainYards=150');
      await page.locator('[data-backing="yes"]').click();
      await page.locator('#mainLineYards').fill('150');
      await page.locator('#mainLineYards').dispatchEvent('input');
      await verify('[data-line-affiliate-link]','B003S0XLWS','20 lb - 150 yd');
      await visit('/examples/reel-comparison.html?reel1='+reel.id+'&reel2='+other.id);
      await verify('[data-comparison-action="amazon"][data-reel-id="'+reel.id+'"]','B01JH8FHQM');
      await verify('[data-comparison-action="amazon"][data-reel-id="'+other.id+'"]','B0D19J34GP');
      await context.route(base+'/qa/exact',route=>route.fulfill({contentType:'text/html',body:
        '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<div data-reelcalc-calculator data-reel-id="'+reel.id+'"></div><script src="/js/reel-page-calculator.js"></script>'}));
      await visit('/qa/exact');
      await page.locator('[data-reelcalc-ready="true"]').waitFor();
      await page.locator('[data-action="mode"][data-mode="backing"]').click();
      const key = await page.evaluate(line=>window.ReelCalcLineSelector.productKey(window.ReelCalcLineSelector.prepareLines([line])[0]),line);
      await page.locator('[data-action="material"][data-line-role="main"][data-material="Braid"]').click();
      await page.locator('[data-role="main-product"]').selectOption(key);
      await page.locator('[data-role="main-strength"]').selectOption(line.id);
      await page.locator('[data-action="material"][data-line-role="backing"][data-material="Monofilament"]').click();
      await page.locator('[data-role="backing-product"]').selectOption("Monofilament|Berkley|Trilene XL");
      await page.locator('[data-role="backing-strength"]').selectOption("berkley-trilene-xl-monofilament-12");
      await page.locator('[data-role="main-yards"]').fill('150');
      await page.locator('[data-action="calculate"]').click();
      assert.deepEqual(await page.locator('[data-reelcalc-calculator] .error').allTextContents(),[]);
      await verify('a[data-affiliate-role="main"]','B003S0XLWS','20 lb - 150 yd');
      assert.deepEqual(errors,[]);
      console.log('PASS',width,'px: line-page package switch + fallback, wizard reel + line, comparison pair, reel guide.');
    } catch(error) { console.error(errors); throw error; }
    finally { await context.close(); }
  }
} finally {
  await browser?.close();
  server.close();
}
