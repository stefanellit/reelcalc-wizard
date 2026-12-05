import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const reels = JSON.parse(await fs.readFile(path.join(here, '../shimano.json'), 'utf8'));
await fs.mkdir(path.join(here,'images'), {recursive:true});
const browser = await chromium.launch({headless:true, executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const results = [];
try {
  const page = await browser.newPage();
  for (const url of new Set(reels.map(r=>r.image_url))) {
    assert(['cdn.shopify.com','dassets2.shimano.com','fishshop.shimano.com'].includes(new URL(url).hostname));
    const response = await fetch(url, {signal:AbortSignal.timeout(60000)});
    assert.equal(response.status,200,url);
    const type = response.headers.get('content-type');
    assert(type.startsWith('image/'),url);
    const bytes = Buffer.from(await response.arrayBuffer());
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    const dimensions = await page.evaluate(async ({base64,type}) => {
      const image = new Image(); image.src = `data:${type};base64,${base64}`;
      await image.decode(); return {width:image.naturalWidth,height:image.naturalHeight};
    }, {base64:bytes.toString('base64'),type});
    assert(dimensions.width > 100 && dimensions.height > 100);
    const file = `images/${hash.slice(0,16)}.${type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'}`;
    await fs.writeFile(path.join(here,file),bytes);
    results.push({url,final_url:response.url,status:response.status,content_type:type,byte_length:bytes.length,sha256:hash,dimensions,local_file:file,skus:reels.filter(r=>r.image_url===url).map(r=>r.sku),dateChecked:'2026-12-05',verification:'HTTP 200 and browser image decode'});
  }
} finally {await browser.close();}
await fs.writeFile(path.join(here,'images-verified.json'),JSON.stringify(results,null,2)+'\n');
console.log(JSON.stringify({images:results.length,records:reels.length,all_decoded:true}));
