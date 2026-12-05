import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const records = JSON.parse(fs.readFileSync(path.join(dir, '../okuma.json')));
const results = [];
for (const url of new Set(records.map(r => r.image_url))) {
  const response = await fetch(url, {method:'HEAD', signal:AbortSignal.timeout(30000)});
  const entry = {url, final_url:response.url, status:response.status, content_type:response.headers.get('content-type'), content_length:response.headers.get('content-length'), dateChecked:'2026-12-05', scope:'Representative family image; HTTP and MIME check, not an exact-SKU visual identification'};
  results.push(entry);
  console.log(entry.status, entry.content_type, records.find(r=>r.image_url===url).model);
}
fs.writeFileSync(path.join(dir, 'image-checks.json'), JSON.stringify(results,null,2)+'\n');
if (results.some(r => r.status !== 200 || !r.content_type?.startsWith('image/'))) process.exitCode = 1;
