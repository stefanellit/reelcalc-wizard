import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const input = JSON.parse(fs.readFileSync(path.join(root, 'research/next-batch-2026-12-10/line-pages-sources/manifest.json')));
const output = path.join(root, 'research/next-batch-2026-12-10/line-pages-images');
fs.mkdirSync(output, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.REELCALC_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 1100 }, deviceScaleFactor: 1 });
const families = Object.values(input.families);
const e = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const images = [];
try {
  for (let i = 0; i < families.length; i += 9) {
    const subset = families.slice(i, i + 9);
    const file = path.join(output, `sheet-${1 + i / 9}.html`);
    fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Manufacturer image review</title><style>body{font:15px Arial;margin:0;background:#eee}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:8px}figure{margin:0;padding:8px;background:white;height:336px;display:flex;flex-direction:column}img{height:290px;width:100%;object-fit:contain}figcaption{overflow-wrap:anywhere;font-size:13px}</style><main class="grid">${subset.map(item => `<figure><img src="${e(pathToFileURL(path.join(root, item.image.file)).href)}"><figcaption>${e(item.familyId)}</figcaption></figure>`).join('')}</main>`);
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(async () => { await Promise.all([...document.images].map(image => image.decode())); });
    images.push(...await page.locator('figure').evaluateAll(figures => figures.map(figure => ({ family: figure.querySelector('figcaption').textContent, width: figure.querySelector('img').naturalWidth, height: figure.querySelector('img').naturalHeight }))));
    await page.screenshot({ path: path.join(output, `sheet-${1 + i / 9}.png`), fullPage: true });
  }
  fs.writeFileSync(path.join(output, 'decoded-images.json'), JSON.stringify({ images, visualReview: 'Pending human or assistant visual inspection of the contact sheets; decode success is not identity verification.' }, null, 2) + '\n');
  console.log(JSON.stringify({ decoded: images.length, output }));
} finally {
  await browser.close();
}
