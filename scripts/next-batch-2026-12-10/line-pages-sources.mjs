import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
const plan = JSON.parse(fs.readFileSync('C:/Users/Tyler/Documents/reelcalc WIZARD/outputs/next-batch-plan-2026-12-10/ReelCalc-Next-Batch-Plan.json', 'utf8'));
const dir = 'research/next-batch-2026-12-10/line-pages-sources';
const sha = value => createHash('sha256').update(value).digest('hex');
const all = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(n => all(n, predicate))];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const write = (file, value) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), value); };
const args = process.argv.slice(2);
const ids = args.find(a => a.startsWith('--ids='))?.slice(6).split(',');
const manifestFile = path.join(root, dir, 'manifest.json');
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { reviewedAt: '2026-12-10', families: {} };
async function get(url, file) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 ReelCalc source review' } });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  write(file, bytes);
  return { bytes, evidence: { url, finalUrl: response.url, status: response.status, contentType: response.headers.get('content-type'), file, bytes: bytes.length, sha256: sha(bytes), retrievedAt: new Date().toISOString() } };
}
for (const family of plan.lines.filter(f => !ids || ids.includes(f.id))) {
  if (manifest.families[family.id]?.image && !args.includes('--refresh')) continue;
  try {
    const url = family.id.startsWith('jerry-brown-') ? family.sources[1] : family.sources[0];
    const source = await get(url, `${dir}/${family.id}.html`);
    const doc = html.parse(source.bytes.toString('utf8'));
    const og = all(doc, n => n.tagName === 'meta' && attr(n, 'property') === 'og:image').map(n => attr(n, 'content'))[0];
    const title = all(doc, n => n.tagName === 'title').map(n => n.childNodes.map(c => c.value || '').join(''))[0];
    let imageUrl = og;
    if (family.id === 'toray-trout-real-fighter-fluoro') imageUrl = all(doc, n => n.tagName === 'img').map(n => attr(n, 'src')).find(src => src?.includes('/uploads/') && !/logo|banner/.test(src));
    let description = '';
    let productEvidence;
    if (/\/products\//.test(url) && !url.includes('mustad-fishing.com')) {
      try {
        const product = await get(url + '.js', `${dir}/${family.id}.product.json`);
        const p = JSON.parse(product.bytes.toString('utf8'));
        if (Array.isArray(p.images) && p.images.length) imageUrl = p.images[0];
        if (family.id === 'berkley-fireline-current') imageUrl = p.images.find(src => src.includes('FireLine_Filler_Smoke_alt1')) || og;
        if (family.id === 'tasline-x12-hollow-elite-braid') imageUrl = p.images.find(src => src.includes('TLH080-0600-Tasline-X12')) || og;
        description = p.description || '';
        productEvidence = product.evidence;
      } catch (error) { console.log(`${family.id} product JSON unavailable: ${error.message}`); }
    }
    const record = { familyId: family.id, source: source.evidence, productEvidence, title, description, imageCandidate: imageUrl || null };
    if (imageUrl) {
      const absolute = new URL(imageUrl, url).href;
      const image = await get(absolute, `assets/line-products/${family.id}/manufacturer${/\.png(?:\?|$)/i.test(absolute) ? '.png' : /\.webp(?:\?|$)/i.test(absolute) ? '.webp' : '.jpg'}`);
      if (!image.evidence.contentType?.startsWith('image/')) throw new Error(`Not an image: ${absolute}`);
      record.image = { ...image.evidence, originalUnmodifiedBytes: true, sourceUrl: url, visualReview: 'pending' };
    }
    manifest.families[family.id] = record;
    write(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
    console.log(JSON.stringify({ id: family.id, title, description, image: record.image?.url, imageFile: record.image?.file }));
  } catch (error) { console.error(`${family.id}: ${error.message}`); }
}
