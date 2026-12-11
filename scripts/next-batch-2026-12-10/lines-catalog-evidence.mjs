import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(new URL('../line-page-publishing/package.json', import.meta.url));
const html = require('parse5');
export const root = fileURLToPath(new URL('../../', import.meta.url));
export const directory = 'research/next-batch-2026-12-10';
export const read = file => fs.readFileSync(path.join(root, file), 'utf8');
export const json = file => JSON.parse(read(file));
export const all = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => all(child, predicate))];
export const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
export const text = node => all(node, item => item.nodeName === '#text').map(item => item.value).join(' ').replace(/\s+/g, ' ').trim();
export function source(url) {
  const evidence = json(`${directory}/lines-catalog-sources.json`).sources.find(item => item.requested_url === url);
  if (!evidence?.file || evidence.status !== 200) throw new Error(`Missing source snapshot: ${url}`);
  const body = read(evidence.file);
  return { evidence, body, doc: evidence.file.endsWith('.html') ? html.parse(body) : null };
}
export function scriptJson(doc, id) {
  const script = all(doc, node => node.tagName === 'script' && attr(node, 'id') === id)[0];
  if (!script) throw new Error(`Missing JSON script ${id}`);
  return JSON.parse(text(script));
}
export function rapalaProduct(doc) {
  const prefix = 'window.__INITIAL_STATE__=';
  const body = all(doc, node => node.tagName === 'script').map(text).find(value => value.startsWith(prefix));
  if (!body) throw new Error('Missing Rapala structured product state');
  return JSON.parse(body.slice(prefix.length, body.indexOf(';(function'))).product.current;
}
export function tableRows(doc) {
  return all(doc, node => node.tagName === 'table').map(table => all(table, node => node.tagName === 'tr').map(tr =>
    (tr.childNodes || []).filter(node => ['th', 'td'].includes(node.tagName)).map(text)));
}

if (process.argv.includes('--inspect')) {
  const manifest = json(`${directory}/lines-catalog-manifest.json`);
  const selected = process.argv.slice(2).filter(value => value !== '--inspect');
  for (const family of manifest.families.filter(f => !selected.length || selected.includes(f.plan_family_id))) {
    console.log(JSON.stringify({ family: family.plan_family_id, sources: family.sources.filter(url => !/\.(png|jpe?g|js)(\?|$)/.test(url)).map(url => {
      const {doc} = source(url); return {url, tables: tableRows(doc)};
    }) }));
  }
}
