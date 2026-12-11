import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const directory = 'research/next-batch-2026-12-10';
const manifest = JSON.parse(fs.readFileSync(path.join(root, directory, 'lines-catalog-manifest.json'), 'utf8'));
const inventoryPath = path.join(root, directory, 'lines-catalog-sources.json');
const inventory = fs.existsSync(inventoryPath) ? JSON.parse(fs.readFileSync(inventoryPath, 'utf8')) : { schema_version: 1, date: '2026-12-10', sources: [] };
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const urls = new Map();
for (const family of manifest.families) for (const url of family.sources) {
  if (/\.(png|jpe?g|webp)(\?|$)/i.test(url)) continue;
  urls.set(url, [...new Set([...(urls.get(url) || []), family.plan_family_id])]);
  if (/\/products\//.test(url) && /(?:berkley-fishing|finsfishing|jblineone|sunlineamerica|seaguar|tasline)\./.test(url) && !url.endsWith('.js')) {
    const endpoint = url.replace(/\?.*$/, '') + '.js';
    urls.set(endpoint, [...new Set([...(urls.get(endpoint) || []), family.plan_family_id])]);
  }
}
const selected = process.argv.slice(2);
for (const [url, family_ids] of urls) {
  if (selected.length && !family_ids.some(id => selected.includes(id))) continue;
  if (inventory.sources.some(s => s.requested_url === url && s.status === 200 && fs.existsSync(path.join(root, s.file)))) continue;
  const record = { requested_url: url, family_ids, checked_at: new Date().toISOString() };
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ReelCalcSourceReview/1.0)', Accept: 'text/html,application/json' } });
    const body = Buffer.from(await response.arrayBuffer());
    Object.assign(record, { status: response.status, final_url: response.url, content_type: response.headers.get('content-type'), bytes: body.length, sha256: hash(body) });
    if (response.ok) {
      const ext = url.endsWith('.js') || record.content_type?.includes('json') ? '.json' : '.html';
      record.file = `${directory}/sources/lines-catalog-${hash(url).slice(0, 16)}${ext}`;
      fs.mkdirSync(path.dirname(path.join(root, record.file)), { recursive: true });
      fs.writeFileSync(path.join(root, record.file), body);
    }
  } catch (error) { record.error = error.message; }
  inventory.sources = inventory.sources.filter(s => s.requested_url !== url);
  inventory.sources.push(record);
  fs.writeFileSync(inventoryPath, JSON.stringify(inventory, null, 2) + '\n');
  console.log(JSON.stringify(record));
}
