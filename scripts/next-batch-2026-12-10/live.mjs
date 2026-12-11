import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {root,json,read,loadCore} from '../offshore-hollow-core/common.mjs';
import {newContext,wizardFrame} from '../verify-conventional-batch2-browser.mjs';

const output='outputs/next-batch-2026-12-10';
const commit=process.argv[2];
assert(/^[a-f0-9]{40}$/.test(commit||''),'Pass the published commit SHA');
const registry=json('data/reel-pages.json');
const manifest=json('research/next-batch-2026-12-10/lines-catalog-manifest.json');
const pages=json('research/next-batch-2026-12-10/reels-pending-pages.json').pages;
const reels=[...json('data/reels.json'),...json('data/conventional-guide-reels.json')];
const lines=json('data/lines.json');
const {ReelCalcCore:core}=loadCore();
const report={date:'2026-12-10',commit,passed:false,assets:[],runs:[],nativePagesPublished:false};
const base=registry.assetBaseUrl.replace(/\/$/,'')+'/';
const files=['data/reels.json','data/lines.json','data/reel-page-embeds.json','data/line-page-products.json','data/line-page-imports.json','data/line-page-release.json','data/line-guide-links.json','js/wizard.js','js/affiliate-links.js','js/line-page-engine.js','js/reel-page-calculator.js'];
for(const file of files){
  const response=await fetch(base+file+'?verify='+commit,{cache:'no-store'});
  assert.equal(response.status,200,file);
  const body=await response.text();
  if(file.endsWith('.json'))assert.deepEqual(JSON.parse(body),json(file),file);
  else assert.equal(body.replaceAll('\r\n','\n'),read(file).replaceAll('\r\n','\n'),file);
  report.assets.push({file,status:200,localMatch:true});
}
const batch={registry,entries:pages.map(page=>({page}))};
const {chromium}=await import(pathToFileURL('C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'));
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  for(const width of [1440,390]){
    const {context,errors,responses}=await newContext(browser,batch,'http://127.0.0.1',width,true);
    const page=await context.newPage();
    const sample=pages[1];
    const frame=await wizardFrame(page,'https://www.reelcalc.com/reelcalc-wizard?'+new URLSearchParams({reel:sample.reelId,line:manifest.families[0].line_ids[0]}));
    const actual=await frame.evaluate(()=>({reels:state.reels.map(r=>r.id),lines:state.lines.map(l=>l.id)}));
    for(const guide of pages)assert(actual.reels.includes(guide.reelId),guide.reelId);
    for(const family of manifest.families)for(const id of family.line_ids)assert(actual.lines.includes(id),id);
    for(const guide of pages){
      const reel=reels.find(r=>r.id===guide.reelId);
      await frame.locator(`[data-reel-category="${/baitcast|casting/i.test(reel.reel_type)?'baitcasting':'spinning'}"]`).click();
      await frame.locator('#reelBrand').selectOption(reel.brand);
      await frame.locator('#reelModel').selectOption(reel.model);
      await frame.locator('#reelSize').selectOption(reel.id);
      assert.equal(await frame.evaluate(()=>getActiveReel()?.id),reel.id);
    }
    const reel=reels.find(r=>r.id===pages.at(-1).reelId);
    for(const family of manifest.families){
      const line=lines.find(l=>l.id===family.line_ids[0]);
      await frame.locator('#lineBrand').selectOption(line.brand);
      await frame.locator('#lineModel').selectOption(line.model);
      await frame.locator('#lineLb').selectOption(String(line.lb));
      assert.equal(await frame.locator('#lineLb option:checked').innerText(),line.lb+' lb');
      assert.equal(await frame.evaluate(()=>calculateFullSpoolCapacity(getActiveReel(),getActiveMainLine())),core.calculateFullSpoolCapacity(reel,line,{lineCatalog:lines}));
    }
    const nav=await frame.locator('.site-footer .quick-links a,.brand-link').evaluateAll(nodes=>nodes.map(n=>n.target));
    assert.equal(nav.length,4);assert(nav.every(v=>v==='_top'));
    assert(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:path.join(root,output,'screenshots',`live-wizard-${width}.png`),fullPage:true});
    const updated=[];
    for(const id of ['sufix-revolve','sufix-performance-ice-braid']){
      const entry=Object.values(json('data/line-page-imports.json').pages).find(p=>p.id===id);
      assert.equal((await page.goto(entry.url,{waitUntil:'domcontentloaded'})).status(),200);
      await page.locator('[data-line-page-ready="true"]').waitFor();
      const ids=await page.locator('#rcStrength option').evaluateAll(nodes=>nodes.map(n=>n.value).filter(Boolean));
      const expected=manifest.families.find(f=>f.page_id===id).line_ids;
      assert.deepEqual([...ids].sort(),[...expected].sort());
      assert.equal(await page.locator('.product-price:visible,.product-add-to-cart:visible').count(),0);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      updated.push({id,url:entry.url,strengths:ids.length});
    }
    await page.goto('https://www.reelcalc.com/line-database',{waitUntil:'domcontentloaded'});
    await page.locator('#reelcalc-line-database tr.rcdb-data-row').first().waitFor();
    await page.locator('#lineSearch').fill('Toray Trout Real Fighter Fluoro');
    assert.equal(await page.locator('#reelcalc-line-database tr.rcdb-data-row:visible').count(),5);
    assert(responses.some(u=>u.includes('js/wizard.js?v=next-batch-20261210')),'Live Wizard cache version');
    assert(responses.some(u=>u.includes('data/lines.json?v=next-batch-20261210')),'Live line feed version');
    assert.deepEqual(errors,[]);
    report.runs.push({width,reels:pages.length,lineFamilies:manifest.families.length,updatedGuides:updated,liveDatabaseRows:5,loadedReleaseVersion:json('data/line-page-release.json').version,passed:true});
    await context.close();
    console.log('Live embedded checks passed: '+width+'px');
  }
  report.passed=true;
}catch(error){report.failure={message:error.message,stack:error.stack};throw error;}
finally{
  fs.writeFileSync(path.join(root,output,'live-verification.json'),JSON.stringify(report,null,2)+'\n');
  if(browser)await browser.close();
}
