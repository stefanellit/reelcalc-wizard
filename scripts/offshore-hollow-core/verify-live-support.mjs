import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {root,output,read,json,write,loadCore} from './common.mjs';
import {newContext} from '../verify-conventional-batch2-browser.mjs';
import {families} from './page-content.mjs';

const assets='https://stefanellit.github.io/reelcalc-wizard/';
const site='https://www.reelcalc.com';
const lines=json('data/lines.json'), products=json('data/line-page-products.json').products;
const hollow=lines.filter(line=>line.construction==='hollow-core');
const core=loadCore().ReelCalcCore;
const report={date:'2026-12-10',assets:[],checks:[],loadedVersions:[],errors:[],
  adsAndAnalyticsBlocked:true,noRetailerNavigation:true,noSquarespacePagesCreated:true,physicalIPhoneSafariTested:false};
const files=['data/lines.json','data/line-page-products.json','data/line-page-release.json',
  'data/line-page-imports.json','data/line-database-release.json','data/homepage-calculator-release.json',
  'js/calculator-core.js','js/affiliate-links.js','js/wizard.js','js/reel-page-calculator.js',
  'js/line-page-engine.js','js/line-database.js','js/line-database-tools.js',
  'js/squarespace-reel-page-loader.js','js/line-database-loader.js','js/wizard-embed-loader.js',
  'examples/reel-comparison-loader.js','examples/reel-comparison.js','examples/reel-comparison.html','index.html'];
for(const family of families) files.push(`components/line-pages/${family.id}.html`,products[family.id].localImagePath);
for(const file of files){
  const response=await fetch(new URL(file,assets),{cache:'no-cache',signal:AbortSignal.timeout(45000)});
  assert.equal(response.status,200,file);
  const actual=Buffer.from(await response.arrayBuffer()), expected=fs.readFileSync(path.join(root,file));
  if(/\.(?:json|html|js|css)$/.test(file)) assert.equal(actual.toString().replace(/\r\n/g,'\n'),expected.toString().replace(/\r\n/g,'\n'),'Deployed content differs: '+file);
  else assert(actual.equals(expected),'Deployed image differs: '+file);
  report.assets.push({file,status:response.status,bytes:actual.length,cacheControl:response.headers.get('cache-control')});
}
const release=json('data/line-page-release.json');
assert.equal(release.version,28);
assert.equal(release.publishedProducts.length,136);
assert(families.every(family=>!release.publishedProducts.includes(family.id)));
assert.equal(hollow.length,54);
if(!process.argv.includes('--assets-only')){
  const {chromium}=await import(pathToFileURL('C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs').href);
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const tooling=vm.createContext({window:{},URL,URLSearchParams});
  vm.runInContext(read('js/line-database-tools.js'),tooling);
  const line=hollow.find(row=>row.id==='cortland-c16-super-braid-braid-200');
  assert(line);
  const home=tooling.window.ReelCalcLineTools.buildDestination(line,false,'calculator',line,{homepage:site+'/',wizard:site+'/reelcalc-wizard',pe:site+'/pe-line-capacity-calculator'});
  const reel=json('data/conventional-guide-reels.json').find(row=>row.id==='shimano-tiagra-130a-ti130a');
  const mono=lines.find(row=>row.id==='maxima-ultragreen-monofilament-80');
  const screenshots=path.join(root,output,'screenshots');
  fs.mkdirSync(screenshots,{recursive:true});
  try{
    for(const width of [1440,390]){
      const {context,errors,responses}=await newContext(browser,{registry:json('data/reel-pages.json'),entries:[]},'',width,true);
      try{
        const page=await context.newPage();
        assert.equal((await page.goto(home,{waitUntil:'domcontentloaded'})).status(),200);
        await page.locator('.rc-line-loaded [data-hollow-core-warning]').waitFor();
        assert.equal(await page.locator('.rc-line-loaded [data-hollow-core-warning]').innerText(),core.hollowCoreWarning(line));
        assert.equal(Number(await page.locator('#mainDiameter').inputValue()),line.dia_in);
        await page.locator('[data-unit="metric"]').click();
        await page.locator('[data-unit="standard"]').click();
        assert.equal(await page.locator('.rc-line-loaded [data-hollow-core-warning]').count(),1);
        assert((await page.locator('script[src*="calculator-core.js"]').getAttribute('src')).includes('v=6'));
        await page.locator('.rc-line-loaded').scrollIntoViewIfNeeded();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.screenshot({path:path.join(screenshots,`live-homepage-hollow-${width}.png`)});
        await page.locator('#mainDiameter').fill('0.02');
        assert.equal(await page.locator('.rc-line-loaded').count(),0);
        report.checks.push({surface:'homepage_handoff',width,line:line.id,warning:true,unitRoundtrip:true,manualEditClears:true});

        const query=new URLSearchParams({reel:reel.id,line:mono.id,backingLine:line.id,mainYards:'50',mode:'backing'});
        await page.goto(site+'/lines/p/'+products['maxima-ultragreen'].slug+'?'+query,{waitUntil:'domcontentloaded'});
        await page.locator('[data-line-page-ready="true"]').waitFor();
        assert.equal(await page.locator('#rcBackingLb').inputValue(),line.id);
        assert.equal(await page.locator('#rcResults [data-hollow-core-warning="backing"]').innerText(),core.hollowCoreWarning(line));
        const result=await page.evaluate(()=>window.ReelCalcLinePage.state.lastResult);
        assert.equal(result.fullCapacity,core.calculateFullSpoolCapacity(reel,mono,{lineCatalog:lines}));
        assert.equal(result.backingYards,core.calculateActualLineCalibratedBacking(reel,mono,50,line,lines).backingYards);
        assert.equal(await page.locator('#rcBackingAffiliateCta').count(),0);
        assert((await page.locator('script[src*="line-page-engine.js"]').getAttribute('src')).includes('v=28'));
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.locator('#rcResults').scrollIntoViewIfNeeded();
        await page.screenshot({path:path.join(screenshots,`live-existing-line-hollow-backing-${width}.png`)});
        report.checks.push({surface:'existing_line_page',width,main:mono.id,backing:line.id,capacity:result.fullCapacity,backingYards:result.backingYards});

        for(const family of families){
          await page.goto(assets+`previews/line-pages/${family.id}-hosted.html`,{waitUntil:'domcontentloaded'});
          await page.locator('[data-line-page-ready="true"]').waitFor();
          assert.equal(await page.locator('#rcSpool').inputValue(),'');
          assert.equal(await page.locator('#rcSelectedLineCta').count(),0);
          const images=await page.locator('[data-reelcalc-line-page] img').evaluateAll(nodes=>nodes.map(node=>({complete:node.complete,width:node.naturalWidth})));
          assert(images.length&&images.every(image=>image.complete&&image.width>0),family.id+' images');
          assert.equal(await page.locator('#rcSelectedLine [data-hollow-core-warning]').count(),1);
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
          await page.screenshot({path:path.join(screenshots,`live-support-${family.id}-${width}.png`)});
          report.checks.push({surface:'hosted_support_preview_not_a_published_Squarespace_page',width,id:family.id,images:images.length});
        }
        await page.close();
        assert.deepEqual(errors,[]);
      }finally{report.errors.push(...errors);report.loadedVersions.push(...responses);await context.close();}
    }
  }finally{await browser.close();}
}
report.loadedVersions=[...new Set(report.loadedVersions)];
report.passed=true;
write(output+'/live-support-verification.json',report);
console.log(JSON.stringify({passed:true,assets:report.assets.length,browserChecks:report.checks.length,newSquarespacePagesPublished:0},null,2));
