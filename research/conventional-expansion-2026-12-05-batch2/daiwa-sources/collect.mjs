import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(dir, 'manifest.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath)) : [];
async function capture(url, name) {
  const target = path.join(dir, name);
  if (!target.startsWith(dir + path.sep)) throw new Error('Outside evidence folder');
  if (fs.existsSync(target)) return fs.readFileSync(target, 'utf8');
  const response = await fetch(url, {headers: {Origin: 'https://daiwa.us', Referer: 'https://daiwa.us/'}, signal: AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  const body = /\.(jpg|png|pdf)$/.test(name) ? Buffer.from(await response.arrayBuffer()) : await response.text();
  fs.writeFileSync(target, body);
  manifest.push({url, file: name, dateChecked: '2026-12-05', retrievedAt: new Date().toISOString(), contentType: response.headers.get('content-type'), sha256: crypto.createHash('sha256').update(body).digest('hex')});
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return body;
}

if (process.argv[2] === 'extra') {
  await capture(process.argv[3], process.argv[4]);
} else if (process.argv[2] === 'catalog-images') {
  for (const number of process.argv.slice(3).map(Number)) {
    await capture(`https://image.isu.pub/260721143025-9a9fb235f247c2a6fd4d997578bc20fe/jpg/page_${number}.jpg`, `catalog-page-${number}.jpg`);
  }
} else if (process.argv[2] === 'legacy') {
  await capture('https://daiwa.us/pages/catalog', 'catalog.html');
  for (const handle of ['saltist-2-speed-lever-drag', 'saltist-star-drag-1', 'sealine-x-sha', 'saltist-levelwind', 'accudepth-plus-b', 'sealine-sg-3b', 'saltiga-lever-drag-2-speed']) {
    try {
      await capture(`https://daiwa.us/products/${handle}`, `${handle}.html`);
      await capture(`https://daiwa.us/products/${handle}.js`, `${handle}.json`);
      console.log(`saved ${handle}`);
    } catch (error) {console.log(error.message);}
  }
} else {
  const products = new Map();
  for (const collection of ['saltwater-conventional-reels', 'line-counter-reels']) {
    const data = JSON.parse(await capture(`https://daiwa.us/collections/${collection}/products.json?limit=250`, `${collection}.json`));
    for (const product of data.products) products.set(product.handle, product);
  }
  console.log([...products.values()].map(p => ({handle: p.handle, title: p.title, variants: p.variants.map(v => v.title)})));
  for (const product of products.values()) {
    if (/lexa|electric|seaborg|tanacom/i.test(product.title)) continue;
    await capture(`https://daiwa.us/products/${product.handle}`, `${product.handle}.html`);
  }
  await capture('https://daiwa-us-sheets-proxy.devotedigital.workers.dev/sheets/specs?ranges=REELS!A1:Z100000', 'reels-specs.json');
}
