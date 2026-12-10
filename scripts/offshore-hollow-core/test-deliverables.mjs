import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {root,output,read,json,write} from './common.mjs';

const require = createRequire(new URL('../line-page-publishing/package.json',import.meta.url));
const parse5 = require('parse5');
const document = parse5.parse(read(output+'/report.html'));
const nodes = node => [node,...(node.childNodes||[]).flatMap(nodes)];
let checkedLocalLinks = 0;
for(const node of nodes(document).filter(n=>n.tagName==='a')){
  const href = node.attrs.find(a=>a.name==='href')?.value;
  if(!href || href.startsWith('#')) continue;
  if(/^https?:\/\//.test(href)) {
    const url = new URL(href);
    assert(!url.username&&!url.password);
    continue;
  }
  assert(fs.existsSync(path.resolve(root,output,decodeURIComponent(href.split('#')[0]))),href);
  checkedLocalLinks++;
}
const {base} = json(output+'/preview-server.json');
const response = await fetch(base);
assert(response.ok && response.headers.get('x-robots-tag')==='noindex, nofollow');
const {chromium} = await import(pathToFileURL('C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs').href);
const browser = await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const checks = [];
try{
  for(const width of [1440,390]){
    const page = await browser.newPage({viewport:{width,height:1000}});
    await page.route('**/*',route=>route.request().url().startsWith('file:')||route.request().url().startsWith(base)?route.continue():route.abort());
    await page.goto(pathToFileURL(path.join(root,output,'report.html')).href);
    assert.equal(await page.locator('h1').count(),1);
    assert.equal(await page.locator('#additions tbody tr').count(),63);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:path.join(root,output,`report-${width}.png`)});
    await page.goto(base);
    assert.equal(await page.locator('li a').count(),6);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const targets = await page.locator('li a').evaluateAll(links=>links.map(link=>link.href));
    for(const target of targets) assert((await fetch(target)).ok,target);
    checks.push({width,reportLayout:true,previewIndex:true,guideRoutes:targets.length});
    await page.close();
  }
}finally{await browser.close();}
const result = {passed:true,localOnly:true,checkedLocalLinks,checks};
write(output+'/deliverable-checks.json',result);
console.log(JSON.stringify(result,null,2));
