import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(here, 'downloads.json');
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8').catch(() => '[]'));
let pairs = process.argv.slice(2);
if (pairs[0] === '--listed') {
  pairs = [];
  for (const region of ['us', 'gb', 'shop']) {
    const data = JSON.parse(await fs.readFile(path.join(here, region + '-list.extracted.json'), 'utf8'));
    for (const link of data.links) {
      if (!/tld|tyrnos|tiagra|talica|torium|speedmaster|tekota|charter/i.test(link.text)) continue;
      if (region === 'shop' ? !link.href.startsWith('/products/') : !/reels\/(conventional|multiplier)\//.test(link.href)) continue;
      const name = link.text.replace(/^Reel /, '').replace(/ VIEW PRODUCT$/, '').replace(/ \d+\.\d+.*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const url = 'https://' + (region === 'shop' ? 'fishshop.shimano.com' : 'fish.shimano.com') + link.href;
      pairs.push(`${region}-${name}.html=${url}`);
      if (region === 'shop') pairs.push(`${region}-${name}.json=${url}.js`);
    }
  }
}
for (const pair of pairs) {
  const [name, url] = pair.split('=');
  if (!/^[a-z0-9_-]+\.(html|json)$/.test(name)) throw new Error('Unsafe filename');
  if (!['fish.shimano.com', 'fishshop.shimano.com'].includes(new URL(url).hostname)) throw new Error('Non-primary host');
  if (manifest.some(r => r.file === name && r.url === url)) continue;
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok) { console.log(name, response.status); continue; }
  await fs.writeFile(path.join(here, name), bytes);
  const receipt = { file: name, url, final_url: response.url, status: response.status, content_type: response.headers.get('content-type'), bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), retrieved_at: new Date().toISOString(), date_checked: '2026-12-05' };
  const previous = manifest.findIndex(r => r.file === name);
  if (previous >= 0) manifest[previous] = receipt; else manifest.push(receipt);
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(name, response.status, bytes.length);
}
