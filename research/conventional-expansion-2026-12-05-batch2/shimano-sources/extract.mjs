import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
try {
  const page = await browser.newPage();
  for (const file of (await fs.readdir(here)).filter(f => f.endsWith('.html'))) {
    const html = await fs.readFile(path.join(here, file), 'utf8');
    // DOMParser parses saved evidence inertly; no page scripts or remote assets run.
    const data = await page.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const text = el => el.textContent.replace(/\s+/g, ' ').trim();
      return {
        title: text(doc.querySelector('title') || doc.createElement('span')),
        description: [...doc.querySelectorAll('.product__description_section__content')].map(text).join(' '),
        lineup: [...doc.querySelectorAll('.skulisting .thumbnail__item')].map(el => ({title: text(el.querySelector('.thumbnail__title') || doc.createElement('span')), image: el.querySelector('.thumbnail__zoom')?.getAttribute('href'), comparison: el.querySelector('.thumbnail__btn--compare a')?.getAttribute('href')})),
        tables: [...doc.querySelectorAll('table')].map(table => ({ headers: [...table.querySelectorAll('thead th')].map(text), rows: [...table.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('th,td')].map(text)) })),
        links: [...doc.querySelectorAll('a[href]')].map(el => ({ text: text(el), href: el.getAttribute('href') })),
        images: [...doc.querySelectorAll('img')].map(el => ({ alt: el.getAttribute('alt'), src: el.getAttribute('src') })),
        paragraphs: [...doc.querySelectorAll('p')].map(text).filter(Boolean)
      };
    }, html);
    await fs.writeFile(path.join(here, file.replace('.html', '.extracted.json')), JSON.stringify(data, null, 2) + '\n');
    console.log(file, 'tables:', data.tables.length, 'rows:', data.tables.reduce((n,t) => n + t.rows.length, 0));
  }
} finally { await browser.close(); }
