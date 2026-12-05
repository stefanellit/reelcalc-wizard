import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from '../../../scripts/line-page-publishing/node_modules/parse5/dist/index.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const manifestFile = path.join(dir, 'manifest.json');
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {};
const attr = (n, key) => n.attrs?.find(a => a.name === key)?.value;
const text = n => n.nodeName === '#text' ? n.value : (n.childNodes || []).map(text).join(' ');
function walk(n, predicate, result = []) {
  if (predicate(n)) result.push(n);
  for (const child of n.childNodes || []) walk(child, predicate, result);
  return result;
}
function write(name, data) { fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2) + '\n'); }
async function cache(url, name) {
  if (manifest[url]?.ok) return fs.readFileSync(path.join(dir, manifest[url].file), 'utf8');
  const response = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'Mozilla/5.0' } });
  const body = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(path.join(dir, name), body);
  manifest[url] = { file: name, ok: response.ok, status: response.status, finalUrl: response.url,
    dateChecked: '2026-12-05', fetchedAt: new Date().toISOString(), bytes: body.length,
    sha256: crypto.createHash('sha256').update(body).digest('hex') };
  write('manifest.json', manifest);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return body.toString('utf8');
}
function extract(html) {
  const doc = parse(html);
  const scripts = walk(doc, n => n.tagName === 'script');
  const result = {};
  for (const [id, key] of [['ProductVariantsMetafields', 'variants'], ['ProductJSON', 'product']]) {
    const node = scripts.find(n => attr(n, 'id') === id);
    if (node) result[key] = JSON.parse(text(node));
  }
  result.tables = walk(doc, n => n.tagName === 'table').map(t => walk(t, n => n.tagName === 'tr').map(row =>
    (row.childNodes || []).filter(n => ['th', 'td'].includes(n.tagName)).map(n => text(n).replace(/\s+/g, ' ').trim())));
  result.links = [...new Set(walk(doc, n => n.tagName === 'a').map(n => attr(n, 'href')).filter(Boolean))];
  return result;
}

if (process.argv.includes('--au')) {
  const url = 'https://pennfishing.com.au/overhead-reels/';
  const catalog = extract(await cache(url, 'au-overhead-reels.html'));
  const urls = [...new Set([...catalog.links.filter(l => l.includes('/product/')),
    'https://pennfishing.com.au/penn-fathom-ii/',
    'https://pennfishing.com.au/product/penn-international-vis/',
    'https://pennfishing.com.au/product/penn-international-visx/',
    'https://pennfishing.com.au/product/penn-fathom-ii-lever-drag/'])];
  for (const url of urls) {
    const handle = new URL(url).pathname.split('/').filter(Boolean).at(-1);
    if (/electric|low-profile|combo|rod|cover|kit/.test(handle)) continue;
    try {
      const e = extract(await cache(url, `au-${handle}.html`));
      write(`au-${handle}.extracted.json`, { url, market: 'au', handle, ...e });
      console.log(handle, e.tables.length, 'tables');
    } catch (error) { console.error(error.message); }
  }
  process.exit(0);
}

for (const market of ['us', 'eu']) {
  const origin = market === 'us' ? 'https://www.pennfishing.com' : 'https://www.pennfishing.eu';
  const collection = market === 'us' ? '/collections/conventional-reels' : '/collections/boat-offshore-reels';
  const catalog = extract(await cache(origin + collection, `${market}-collection.html`));
  const handles = [...new Set(catalog.links.filter(l => l.includes('/products/')).map(l => l.split('/products/')[1].split('?')[0]))];
  for (const handle of handles) {
    if (/electric|combo|rod|cover|kit|low-profile|spinning|giftcard/.test(handle)) continue;
    const url = `${origin}/products/${handle}`;
    try {
      const e = extract(await cache(url, `${market}-${handle}.html`));
      const product = JSON.parse(await cache(url + '.js', `${market}-${handle}.json`));
      write(`${market}-${handle}.extracted.json`, { url, market, handle, ...e, product });
      console.log(market, handle, Object.keys(e.variants || {}).length, 'variants');
    } catch (error) { console.error(error.message); }
  }
}
