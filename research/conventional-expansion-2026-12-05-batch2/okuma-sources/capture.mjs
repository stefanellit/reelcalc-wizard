import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const base = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(base, 'manifest.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath)) : [];
for (const argument of process.argv.slice(2)) {
  const [name, url] = argument.split('|');
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Invalid local evidence name');
  const response = await fetch(url);
  const bytes = Buffer.from(await response.arrayBuffer());
  const ext = (response.headers.get('content-type') || '').includes('pdf') ? 'pdf' : 'html';
  fs.writeFileSync(path.join(base, `${name}.${ext}`), bytes);
  const entry = {name, url, finalUrl: response.url, status: response.status,
    retrievedAt: new Date().toISOString(), dateChecked: '2026-12-05',
    file: `${name}.${ext}`, bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex')};
  if (ext === 'html') {
    const html = bytes.toString('utf8');
    // Isolate the manufacturer's JSON script; parse its contents without rewriting values.
    const script = html.match(/<script\b[^>]*\bdata-pdp-variant-data\b[^>]*>([\s\S]*?)<\/script>/);
    if (script) {
      const product = JSON.parse(script[1]);
      fs.writeFileSync(path.join(base, `${name}.json`), JSON.stringify(product, null, 2) + '\n');
      console.log(name, product.product.title, product.variants.length);
      for (const v of product.variants) console.log(v.sku, JSON.stringify(v.metafields));
    } else console.log(name, response.status, bytes.length, 'no variant JSON');
  }
  const old = manifest.findIndex(x => x.name === name);
  if (old >= 0) manifest[old] = entry; else manifest.push(entry);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
