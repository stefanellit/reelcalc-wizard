import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root,directory,write,hash} from './common.mjs';

const sources = [
  ['cortland-white.html','https://www.cortlandline.com/products/c-16-super-braid-white'],
  ['cortland-white.json','https://www.cortlandline.com/products/c-16-super-braid-white.json'],
  ['cortland-2025-guide.pdf','https://www.poseidonflyfishing.nl/wp-content/uploads/2025/05/2025_CortlandLineProductGuideFinalVersioncompressed.pdf']
];
const manifest = [];
for (const [name,url] of sources) {
  const file = `${directory}/sources/${name}`;
  if (fs.existsSync(path.join(root,file))) {
    const bytes = fs.readFileSync(path.join(root,file));
    manifest.push({url,file,checkedAt:'2026-12-10',bytes:bytes.length,sha256:hash(bytes),status:'saved'});
    continue;
  }
  const response = await fetch(url,{signal:AbortSignal.timeout(90000)});
  if (!response.ok) {
    manifest.push({url,checkedAt:'2026-12-10',status:response.status,note:'Download unavailable. Never substitute an unverified document.'});
    console.log(name,'unavailable:',response.status);
    continue;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
  fs.writeFileSync(path.join(root,file),bytes);
  manifest.push({url,finalUrl:response.url,file,checkedAt:'2026-12-10',bytes:bytes.length,sha256:hash(bytes),contentType:response.headers.get('content-type')});
  console.log(name,bytes.length,'bytes');
}
write(directory+'/sources/manifest.json',manifest);
