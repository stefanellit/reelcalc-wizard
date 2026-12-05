import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4200';
const out = path.resolve('outputs/conventional-expansion-2026-12-04');
const catalog = JSON.parse(fs.readFileSync('data/conventional-guide-reels.json','utf8'));
const registry = JSON.parse(fs.readFileSync('data/reel-pages.json','utf8'));
const entries = registry.pages.filter(p=>catalog.some(r=>r.id===p.reelId));
const lines = JSON.parse(fs.readFileSync('data/lines.json','utf8'));
const reports = [];
const browser = await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
try {
  for (const [name,width,height] of [['desktop',1440,1000],['mobile',390,844]]) {
    const context = await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600});
    await context.addInitScript(()=>{
      window.testEvents=[]; window.gtag=(...args)=>window.testEvents.push(args);
      window.testCalculations=[];
      document.addEventListener('reelcalc:calculation-completed',e=>window.testCalculations.push(e.detail));
    });
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    for (const entry of entries) {
      const reel=catalog.find(r=>r.id===entry.reelId);
      await page.goto(base+entry.path,{waitUntil:'domcontentloaded'});
      const mount=page.locator('[data-reelcalc-calculator]');
      await page.locator('[data-reelcalc-ready="true"]').waitFor();
      await page.locator('.reelcalc-product-image').evaluate(img=>img.decode());
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://www.reelcalc.com'+entry.path);
      assert.match(await page.locator('h1').innerText(),new RegExp(reel.brand,'i'));
      assert.equal(await mount.getAttribute('data-reel-id'),reel.id);
      assert.equal(await mount.locator('[data-action="recommended"]').count(),0);
      assert.equal(await mount.locator('[data-role="main-strength"]').inputValue(),'');
      assert.equal(await mount.locator('[data-role="backing-strength"]').inputValue(),'');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,entry.path+' overflow '+name);
      const preloads=await page.locator('a[href*="reelcalc-wizard?"]').evaluateAll(a=>a.map(x=>new URL(x.href).searchParams.get('reel')));
      assert(preloads.length>=1 && preloads.every(id=>id===reel.id));
      const affiliate=await page.locator('a[href*="amazon.com/"]').evaluateAll(a=>a.map(x=>({href:x.href,text:x.textContent,rel:x.rel})));
      assert(affiliate.length,'Missing reel affiliate');
      for (const offer of affiliate) {
        assert.equal(new URL(offer.href).searchParams.get('tag'),'reelcalc-20');
        if (new URL(offer.href).pathname==='/s') assert.match(offer.text,/search/i);
      }
      const schema=await page.locator('script[type="application/ld+json"]').allTextContents();
      assert(schema.length);
      for(const value of schema) assert(JSON.parse(value));
      const choose=async(role,material,lb)=>{
        await mount.locator(`[data-action="material"][data-line-role="${role}"][data-material="${material}"]`).click();
        const selected=await page.evaluate(({material,lb})=>fetch('/data/lines.json').then(r=>r.json()).then(raw=>{
          const selector=window.ReelCalcLineSelector;
          const line=selector.prepareLines(raw).find(x=>x.material===material && x.lb===lb);
          return {id:line.id,key:selector.productKey(line)};
        }),{material,lb});
        await mount.locator(`[data-role="${role}-product"]`).selectOption(selected.key);
        await mount.locator(`[data-role="${role}-strength"]`).selectOption(selected.id);
        return selected.id;
      };
      const mainId=await choose('main','Braid',80);
      await mount.locator('[data-action="calculate"]').click();
      assert.match(await mount.locator('[data-role="output"]').innerText(),/\d/);
      const last=await page.evaluate(()=>window.testCalculations.at(-1));
      assert(last && last.reelId===reel.id, 'No completed calculation '+reel.sku);
      const sample=['TI80WA','TOR14HGA','TAC12IIA','FTHII25NLD2'].includes(reel.sku);
      if(sample){
        await mount.locator('[data-action="mode"][data-mode="backing"]').click();
        await choose('main','Monofilament',30);
        await choose('backing','Braid',80);
        await mount.locator('[data-role="main-yards"]').fill('100');
        await mount.locator('[data-action="calculate"]').click();
        assert.match(await mount.locator('[data-role="output"]').innerText(),/Braid backing/i);
        if(reel.manufacturer_capacity_ratings?.length){
          const output=await mount.locator('[data-role="output"]').innerText();
          assert.match(output,/diameter/i);
        }
        await page.evaluate(()=>scrollTo(0,0));
        await page.screenshot({path:path.join(out,`page-${reel.sku.toLowerCase()}-${name}.png`),fullPage:true});
        await page.screenshot({path:path.join(out,`page-${reel.sku.toLowerCase()}-${name}-top.png`)});
      }
      reports.push({page:entry.path,viewport:name,sku:reel.sku,status:'passed',image:true,calculator:true,mainId});
    }
    await page.goto(base+'/conventional-reels',{waitUntil:'networkidle'});
    assert.equal(await page.locator('[data-search]').count(),entries.length);
    await page.locator('#reel-search').fill('tiagra 80');
    assert.equal(await page.locator('[data-search]:visible').count(),1);
    await page.locator('#reel-search').fill('not a real reel');
    assert.equal(await page.locator('[data-search]:visible').count(),0);
    await page.locator('#reel-search').fill('');
    assert.equal(await page.locator('[data-search]:visible').count(),entries.length);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await page.screenshot({path:path.join(out,'hub-'+name+'.png'),fullPage:true});
    assert.deepEqual(errors,[]);
    reports.push({page:'/conventional-reels',viewport:name,status:'passed',search:true});
    await context.close();
  }
} finally {await browser.close();}
fs.writeFileSync(path.join(out,'batch-browser-results.json'),JSON.stringify({reports,productionChecked:false},null,2)+'\n');
console.log(JSON.stringify({passed:reports.length,errors:0,productionChanged:false}));
