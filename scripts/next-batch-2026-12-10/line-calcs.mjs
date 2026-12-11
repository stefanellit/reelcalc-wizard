import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {root,json,loadCore} from '../offshore-hollow-core/common.mjs';
import {startServer,newContext} from '../verify-conventional-batch2-browser.mjs';

const out='outputs/next-batch-2026-12-10';
const families=json('research/next-batch-2026-12-10/lines-catalog-manifest.json').families;
const products=json('data/line-page-products.json').products;
const lines=json('data/lines.json');
const reels=[...json('data/reels.json'),...json('data/conventional-guide-reels.json')];
const batch={registry:json('data/reel-pages.json'),entries:[]};
const {ReelCalcCore:core}=loadCore();
const {server,base}=await startServer(batch);
const {chromium}=await import(pathToFileURL('C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'));
const report={date:'2026-12-10',passed:false,runs:[]};
let browser;
try {
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  for(const width of [1440,390]) {
    const {context,errors}=await newContext(browser,batch,base,width);
    const page=await context.newPage();
    for(const family of families) {
      const product=products[family.page_id];
      const reel=reels.find(r=>r.id===product.exampleSetups[0]?.reelId) || reels.find(r=>r.id==='penn-international-visx-50-int50visx');
      assert(reel,family.page_id);
      await page.goto(`${base}/previews/line-pages/${family.page_id}-hosted.html`);
      await page.locator('[data-line-page-ready="true"]').waitFor();
      const category=/conventional|trolling/i.test(reel.reel_type)?'conventional':/baitcast|casting/i.test(reel.reel_type)?'baitcasting':'spinning';
      await page.locator(`[data-reel-type="${category}"]`).click();
      await page.locator('#rcReelBrand').selectOption(reel.brand);
      await page.locator('#rcReelModel').selectOption(reel.model);
      await page.locator('#rcReelSize').selectOption(reel.id);
      let capacities=0;
      for(const id of family.line_ids) {
        const line=lines.find(r=>r.id===id);
        await page.locator('#rcStrength').selectOption(id);
        assert((await page.locator('#rcStrength option:checked').innerText()).startsWith(line.lb+' lb'));
        const available=await page.locator('#rcSpool option').evaluateAll(nodes=>nodes.map(n=>n.value).filter(v=>Number(v)>0));
        assert(available.length,id+' package required for setup');
        await page.locator('#rcSpool').selectOption(available[0]);
        await page.locator('#rcCalculate').click();
        const result=await page.evaluate(()=>window.ReelCalcLinePage.state.lastResult);
        assert(result?.ok,id+': '+JSON.stringify(result));
        assert.equal(result.line.id,id);
        assert.equal(result.reel.id,reel.id);
        assert.equal(result.fullCapacity,core.calculateFullSpoolCapacity(reel,line,{lineCatalog:lines}));
        assert(await page.locator('#rcResults').isVisible());
        capacities++;
      }
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.screenshot({path:path.join(root,out,'screenshots',`line-result-${family.page_id}-${width}.png`),fullPage:true});
      report.runs.push({width,id:family.page_id,reel:reel.id,capacities,passed:true});
    }
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('Passed actual line-page calculations: '+width+'px');
  }
  report.passed=true;
}catch(error){report.failure={message:error.message,stack:error.stack};throw error;}
finally{
  fs.writeFileSync(path.join(root,out,'line-calcs-results.json'),JSON.stringify(report,null,2)+'\n');
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
