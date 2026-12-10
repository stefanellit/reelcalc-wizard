import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {newContext,wizardFrame,startServer} from '../verify-conventional-batch2-browser.mjs';
import {root,output,directory,json,write,loadCore} from './common.mjs';

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs').href);
const registry=json('data/reel-pages.json'), lines=json('data/lines.json');
const added=lines.filter(row=>row.construction==='hollow-core');
const reel=json('data/conventional-guide-reels.json').find(row=>row.id==='shimano-tiagra-130a-ti130a');
const reelPage=registry.pages.find(row=>row.reelId===reel.id);
const entry={reel,page:reelPage}, batch={registry,entries:[entry]};
const backing=lines.find(row=>row.id==='maxima-ultragreen-monofilament-80');
const core=loadCore().ReelCalcCore;
const live=process.argv.includes('--live');
const {server,base}=await startServer(batch);
const site=live?'https://www.reelcalc.com':base;
const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const report={date:'2026-12-10',localOnly:!live,checks:[],errors:[],loadedVersions:[],noRetailerNavigation:true,analyticsBlocked:true,physicalIPhoneSafariTested:false};
const screenshotDirectory=path.join(root,output,'screenshots');
fs.mkdirSync(screenshotDirectory,{recursive:true});
function close(actual,expected,tolerance=1e-6){assert(Number.isFinite(actual)&&Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);}
async function layout(page,name){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow: '+name);
  await page.screenshot({path:path.join(screenshotDirectory,(live?'live-':'')+name+'.png'),fullPage:true});
}
async function pageLine(page,mount,role,line){
  await mount.locator(`[data-action="material"][data-line-role="${role}"][data-material="${line.type}"]`).click();
  await mount.locator(`[data-role="${role}-product"]`).selectOption([line.type,line.brand,line.model].join('|'));
  await mount.locator(`[data-role="${role}-strength"]`).selectOption(line.id);
}
try{
  for(const width of [1440,390]){
    const {context,errors,responses}=await newContext(browser,live?{registry,entries:[]}:batch,base,width,live);
    if(!live) await context.route(base+'/reel-comparison?**',route=>route.fulfill({status:200,contentType:'text/html',
      body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div data-reelcalc-comparison></div><script src="/examples/reel-comparison-loader.js"></script></body></html>'}));
    try{
      const page=await context.newPage();
      const frame=await wizardFrame(page,site+'/reelcalc-wizard?'+new URLSearchParams({reel:reel.id,line:added[0].id}));
      for(const line of added){
        await frame.locator('#lineBrand').selectOption(line.brand);
        await frame.locator('#lineModel').selectOption(line.model);
        await frame.locator('#lineLb').selectOption(String(line.lb));
        const capacity=core.calculateFullSpoolCapacity(reel,line,{lineCatalog:lines});
        assert.equal(await frame.evaluate(()=>getActiveMainLine().id),line.id);
        close(await frame.evaluate(()=>calculateFullSpoolCapacity(getActiveReel(),getActiveMainLine())),capacity);
        assert.match(await frame.locator('#capacityResult').innerText(),/estimate/i);
        for(const unit of ['metric','standard']){
          await frame.locator(`[data-unit="${unit}"]`).press('Enter');
          close(await frame.evaluate(()=>getActiveMainLine().dia_in),line.dia_in);
          close(await frame.evaluate(()=>calculateFullSpoolCapacity(getActiveReel(),getActiveMainLine())),capacity);
        }
        const offers=await frame.locator('[data-line-affiliate-link]').evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,yards:Number(node.dataset.spoolYards),href:node.href})));
        assert.equal(offers.length,0,'No automatic bulk purchase suggestion');
        assert.equal(await frame.locator('[data-hollow-core-warning="main"]').innerText(),core.hollowCoreWarning(line));
        assert.doesNotMatch(await frame.locator('#lineSummary').innerText(),/Braid Braid/);
        report.checks.push({surface:'embedded_wizard',width,line:line.id,capacity,offers});
      }
      assert.deepEqual(await frame.locator('.site-footer .quick-links a, .brand-link').evaluateAll(nodes=>nodes.map(node=>node.target)),['_top','_top','_top','_top']);
      await frame.locator('[data-backing="yes"]').press('Enter');
      await frame.locator('#backingBrand').selectOption(backing.brand);
      await frame.locator('#backingModel').selectOption(backing.model);
      await frame.locator('#backingLb').selectOption(String(backing.lb));
      await frame.locator('#mainLineYards').fill('200');
      await frame.locator('#mainLineYards').dispatchEvent('change');
      close(await frame.evaluate(()=>calculateActualLineCalibratedBacking(getActiveReel(),getActiveMainLine(),state.desiredMainYards,getBackingLine(),state.lines).backingYards),
        core.calculateActualLineCalibratedBacking(reel,added.at(-1),200,backing,lines).backingYards);
      await frame.locator('#backingResult').scrollIntoViewIfNeeded();
      await layout(page,'embedded-wizard-'+width);
      assert(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await frame.locator('#lineBrand').selectOption(backing.brand);
      await frame.locator('#lineModel').selectOption(backing.model);
      await frame.locator('#lineLb').selectOption(String(backing.lb));
      await frame.locator('#backingBrand').selectOption(added[0].brand);
      await frame.locator('#backingModel').selectOption(added[0].model);
      await frame.locator('#backingLb').selectOption(String(added[0].lb));
      await frame.locator('#mainLineYards').fill('200');
      await frame.locator('#mainLineYards').dispatchEvent('change');
      assert.equal(await frame.locator('[data-hollow-core-warning="main"]').count(),0);
      assert.equal(await frame.locator('[data-hollow-core-warning="backing"]').innerText(),core.hollowCoreWarning(added[0]));
      close(await frame.evaluate(()=>calculateActualLineCalibratedBacking(getActiveReel(),getActiveMainLine(),state.desiredMainYards,getBackingLine(),state.lines).backingYards),
        core.calculateActualLineCalibratedBacking(reel,backing,200,added[0],lines).backingYards);
      report.checks.push({surface:'wizard_mono_topshot_hollow_backing',width});
      await layout(page,'wizard-topshot-'+width);
      await page.close();

      const guide=await context.newPage();
      await guide.goto(site+reelPage.path);
      await guide.locator('[data-reelcalc-ready="true"]:visible').waitFor();
      const mount=guide.locator('[data-reelcalc-calculator]:visible');
      await mount.locator('[data-action="mode"][data-mode="capacity"]').click();
      for(const line of added){
        await pageLine(guide,mount,'main',line);
        await mount.locator('[data-action="calculate"]').click();
        const actual=await guide.evaluate(()=>window.batch2Calculations.at(-1));
        const capacity=core.calculateFullSpoolCapacity(reel,line,{lineCatalog:lines});
        close(actual.mainLineYards,capacity,0.051);
        const out=mount.locator('[data-role="output"]');
        assert.match(await out.innerText(),/estimate/i);
        assert.equal(await mount.locator('[data-hollow-core-warning="main"]').innerText(),core.hollowCoreWarning(line));
        const links=await out.locator('[data-affiliate-role="main"]').evaluateAll(nodes=>nodes.map(node=>node.href));
        assert.equal(links.length,0,'No automatic bulk purchase suggestion');
        report.checks.push({surface:'reel_page',width,line:line.id,capacity});
      }
      await mount.locator('[data-role="output"]').scrollIntoViewIfNeeded();
      await layout(guide,'reel-page-'+width);
      await mount.locator('[data-action="mode"][data-mode="backing"]').click();
      await pageLine(guide,mount,'main',backing);
      await pageLine(guide,mount,'backing',added[0]);
      assert.equal(await mount.locator('[data-hollow-core-warning="backing"]').innerText(),core.hollowCoreWarning(added[0]));
      report.checks.push({surface:'reel_page_mono_topshot_hollow_backing',width});
      await guide.close();

      const comparisonLines=[...new Map(added.map(line=>[line.brand+'|'+line.model,line])).values()];
      for(const line of comparisonLines){
        const comparison=await context.newPage();
        await comparison.goto(site+'/reel-comparison?'+new URLSearchParams({reel1:reel.id,reel2:'shimano-tiagra-50wa-ti50wa',mainLine:line.id,backing:'off'}));
        let surface=comparison;
        if(live){
          await comparison.waitForFunction(()=>document.querySelector('#line-fit-comparison')||Array.from(document.querySelectorAll('iframe')).some(frame=>frame.src.includes('reel-comparison')));
          if(!await comparison.locator('#line-fit-comparison').count()) surface=await (await comparison.locator('iframe[src*="reel-comparison"]').elementHandle()).contentFrame();
        }
        const result=surface.locator('#line-fit-comparison .rc-fit-primary').first();
        await result.waitFor();
        const capacity=core.calculateFullSpoolCapacity(reel,line,{lineCatalog:lines});
        close(Number.parseFloat((await result.innerText()).replace(/,/g,'')),Math.round(capacity),0.01);
        assert.equal(await surface.locator('[data-hollow-core-warning="main"]').innerText(),core.hollowCoreWarning(line));
        await surface.locator('#line-fit-comparison').scrollIntoViewIfNeeded();
        assert(await surface.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await layout(comparison,`comparison-${line.lb}-${width}`);
        report.checks.push({surface:'comparison',width,line:line.id,capacity});
        await comparison.close();
      }
      const database=await context.newPage();
      await database.goto(live?site+'/line-database':base+'/examples/line-database.html');
      let databaseSurface=database;
      if(live){
        await database.waitForFunction(()=>document.querySelector('#lineSearch')||Array.from(document.querySelectorAll('iframe')).some(frame=>frame.src.includes('line-database')));
        if(!await database.locator('#lineSearch').count()) databaseSurface=await (await database.locator('iframe[src*="line-database"]').elementHandle()).contentFrame();
      }
      await databaseSurface.locator('#lineSearch').waitFor();
      await databaseSurface.locator('#lineSearch').fill('hollow core');
      await databaseSurface.waitForFunction(count=>document.querySelectorAll('#reelcalc-line-database tr.rcdb-data-row').length===count,added.length);
      assert.match(await databaseSurface.locator('#reelcalc-line-database').innerText(),/C16 Super Braid/);
      assert.match(await databaseSurface.locator('#reelcalc-line-database').innerText(),/White; hollow-core/);
      await layout(database,'line-database-'+width);
      report.checks.push({surface:'line_database',width,search:'hollow core',matches:added.length});
      await database.close();
      assert.deepEqual(errors,[],'Browser errors');
      console.log('PASS desktop/mobile width '+width);
    } finally {report.errors.push(...errors);report.loadedVersions.push(...responses);await context.close();}
  }
  report.passed=true;
}catch(error){report.error=error.stack;throw error;}
finally{report.loadedVersions=[...new Set(report.loadedVersions)];write(output+'/'+(live?'live-':'')+'browser-results.json',report);await browser.close();await new Promise(resolve=>server.close(resolve));}
console.log('PASS '+report.checks.length+' '+(live?'live':'local')+' browser checks.');
