import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_MODULE_ROOT ? path.resolve(process.env.PLAYWRIGHT_MODULE_ROOT, 'runner.cjs') : import.meta.url);
const {chromium} = require('playwright');
const [mode, output] = process.argv.slice(2);
assert(['hosted','imported'].includes(mode) && output, 'Use hosted|imported and a local output directory.');
const root=process.cwd(), read=f=>JSON.parse(fs.readFileSync(f)), research='research/line-pages/2026-11-14';
const products=read('data/line-page-products.json').products;
const ids=[...Object.keys(read(research+'/source-pack.json').products),...read(research+'/expanded-sources.json').families.map(f=>f.slug)];
const results=[];
const server=http.createServer((req,res)=>{
  try {
    const filename=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(!filename.startsWith(root+path.sep)||!fs.statSync(filename).isFile()) throw Error();
    res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png'})[path.extname(filename)]||'application/octet-stream');
    res.end(fs.readFileSync(filename));
  } catch {res.writeHead(404);res.end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try {
  browser=await chromium.launch({channel:'msedge',headless:true});
  for(const id of ids) for(const width of [390,1280]) {
    const p=products[id], page=await browser.newPage({viewport:{width,height:850}}), errors=[];
    page.setDefaultTimeout(8000);
    await page.route(/^https:\/\//,r=>r.abort());
    if (p.presentation==='diameter-reference') await page.route('**/js/affiliate-links.js*', r=>r.abort());
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/previews/line-pages/'+id+'-'+mode+'.html');
    await page.locator('[data-line-page-ready="true"]').waitFor();
    const labs=p.labSamples||[p.labSample].filter(Boolean);
    const check=await page.evaluate(()=>({
      heading:[...document.querySelectorAll('h1')].map(e=>e.textContent),image:document.querySelector('[data-line-page-image]').naturalWidth,
      title:document.title,overflow:document.documentElement.scrollWidth-innerWidth,
      hrefs:[...document.querySelectorAll('#lab-diameter a')].map(a=>a.href),
      schemas:[...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>JSON.parse(s.textContent))
    }));
    assert.deepEqual(check.heading,[p.h1]);assert(check.image>0);assert(check.overflow<=1,id+' overflow: '+check.overflow);
    assert.deepEqual(check.hrefs,labs.map(s=>s.url));if(mode==='imported'){assert.equal(check.title,p.seoTitle);assert(!JSON.stringify(check.schemas).includes('"@type":"Product"'));}
    let sizes,backing=false;
    if(p.presentation==='diameter-reference' && mode==='hosted' && width===390){
      const nojs=await browser.newPage({javaScriptEnabled:false});
      await nojs.goto('http://127.0.0.1:'+server.address().port+'/examples/line-pages/'+id+'.html');
      assert(await nojs.locator('button[type="submit"]').isDisabled());assert.equal(await nojs.locator('noscript a').count(),2);
      await nojs.close();
    }
    if(p.presentation==='diameter-reference'){
      const button=page.locator('[data-reference-form] button[type="submit"]');
      assert(await button.isEnabled(), id+' submit stayed disabled after mount');
      const before=page.url();
      await page.locator('[data-reference-form] input[name="diameter"]').fill('0.2');
      await page.locator('[data-reference-form] input[name="length"]').fill('200');
      await button.click();assert.equal(page.url(),before);assert.match(await page.locator('[data-reference-form] output').textContent(),/Estimated full capacity/);
      const tested=await page.evaluate(p=>{
        const form=document.querySelector('[data-reference-form]'),field=n=>form.elements.namedItem(n),out=form.querySelector('output');
        const get=()=>Number(out.textContent.match(/capacity: ([\d,.]+)/)?.[1]?.replaceAll(',',''));
        const test=(n,u,size,du)=>{const row=p.referenceRows[size],d=row[p.diameterUnit]*(p.diameterUnit===du?1:du==='mm'?25.4:1/25.4);
          field('size').value=size;field('diamUnit').value=du;field('lengthUnit').value=u;field('length').value='200';field('diameter').value=d*n;form.dispatchEvent(new Event('input',{bubbles:true}));return [get(),out.textContent.includes(' '+u+' ')];};
        const results=p.referenceRows.flatMap((r,i)=>[test(1,'yd',i,'in'),test(.5,'m',i,'mm')]);
        field('length').value='';form.dispatchEvent(new Event('input',{bubbles:true}));
        return {results,reset:!out.textContent.includes('Estimated'),wizard:[...document.querySelectorAll('article a')].find(a=>a.href==='https://www.reelcalc.com/reelcalc-wizard')?.href,
          chart:document.querySelectorAll('[data-reference-size]').length};
      },p);
      assert.equal(tested.chart,p.referenceRows.length);assert(tested.wizard&&tested.reset);assert.deepEqual(tested.results,p.referenceRows.flatMap(()=>[[200,true],[50,true]]));sizes=tested.chart;
    }else{
      const chosen=await page.evaluate(()=>window.ReelCalcLinePage.state.productLines.map(r=>({id:r.id,lb:r.lb,inch:r.dia_in,packs:r.spool_sizes_yd})));
      assert.equal(await page.locator('#rcStrength').inputValue(),p.defaultLineId);assert.equal(await page.locator('[data-chart-line]').count(),chosen.length);
      for(const r of chosen){await page.locator('[data-select-line="'+r.id+'"]').dispatchEvent('click');assert.equal(await page.locator('#rcStrength').inputValue(),r.id);assert.deepEqual(await page.locator('#rcSpool option').evaluateAll(o=>o.map(v=>+v.value).filter(v=>v>0)),r.packs);assert.equal(new URL(await page.locator('#rcStrengthWizard').getAttribute('href')).searchParams.get('line'),r.id);}
      const row=chosen.find(r=>r.id===p.defaultLineId);await page.locator('#rcStrength').selectOption(row.id);await page.locator('[data-reel-source=manual]').click();
      await page.locator('#rcManualStrength').fill(String(row.lb));await page.locator('#rcManualCapacity').fill('200');await page.locator('#rcManualDiameter').fill(String(row.inch));await page.locator('#rcManualDiameterUnit').selectOption('in');await page.locator('#rcCalculate').click();
      assert(/200(\.0)?\s*(yd|yard)/i.test(await page.locator('#rcResults').innerText()),id+' full fill');
      await page.locator('#rcBackingModeButton').click();await page.locator('#rcWorkingYards').fill('80');await page.locator('#rcCalculate').click();assert(/80\s*(yd|yard)/i.test(await page.locator('#rcResults').innerText()),id+' backing');
      sizes=chosen.length;backing=true;
    }
    await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(output,id+'-'+mode+'-'+width+'.png')});
    assert.deepEqual(errors,[]);results.push({id,width,surface:mode,selectableSizes:sizes,manualCapacityYd:200,...(backing?{backingWorkingYd:80}:{secondUnitCheckMeters:50}),labLinks:check.hrefs,imageWidth:check.image,overflow:check.overflow,pageErrors:errors});await page.close();console.log(mode,id,width);
  }
  fs.writeFileSync(path.join(output,mode+'-expanded.json'),JSON.stringify(results,null,2)+'\n');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
