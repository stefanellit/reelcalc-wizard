import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { parse, parseFragment } from "parse5";
import postcss from "postcss";

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const all = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(n => all(n, predicate))];
const schemaNodes = value => value && typeof value === "object"
  ? [value, ...Object.values(value).flatMap(schemaNodes)] : [];
const products = JSON.parse(read("data/line-page-products.json")).products;
const lines = JSON.parse(read("data/lines.json"));
const release = JSON.parse(read("data/line-page-release.json"));
const realWorldTests = JSON.parse(read("data/real-world-tests.json")).tests;
assert.ok(typeof release.version === "string" || Number.isSafeInteger(release.version));
assert.match(String(release.version), /^[a-zA-Z0-9._-]+$/);
assert.equal(new Set(release.products).size, release.products.length);
for (const id of ["powerpro-spectra", "seaguar-invizx", "berkley-trilene-xl"]) assert.ok(release.products.includes(id), `Original guide missing: ${id}`);
for (const id of release.publishedProducts) assert.ok(release.products.includes(id), `Published guide missing: ${id}`);
let selectors = 0;
const unscoped = [];
postcss.parse(read("css/line-page-embed.css")).walkRules(rule => {
  for (const selector of rule.selectors) { if (!selector.startsWith(".rc-line-page")) unscoped.push(selector); selectors++; }
});
assert.deepEqual(unscoped, []);
assert.ok(read("css/line-page-embed.css").includes("@container rc-line-guide"));
for (const file of ["js/line-page-engine.js", "js/line-page-loader.js", "js/line-leader-page.js", "js/affiliate-links.js"]) new vm.Script(read(file));
for (const id of release.products) {
  const product = products[id];
  const doc = parseFragment(read(`components/line-pages/${id}.html`));
  const roots = all(doc, n => attr(n, "data-reelcalc-line-page") !== undefined);
  assert.equal(roots.length, 1);
  assert.equal(roots[0].tagName, "article");
  assert.equal(attr(roots[0], "data-product-id"), id);
  assert.equal(all(doc, n => ["h1", "main", "style"].includes(n.tagName)).length, 0);
  const ids = all(doc, n => attr(n, "id") !== undefined).map(n => attr(n, "id"));
  assert.equal(new Set(ids).size, ids.length, `${id}: duplicate IDs`);
  const records = lines.filter(l => l.brand === product.brand && l.model === product.model && l.type === product.lineType && !product.excludedLineIds?.includes(l.id));
  const expectedTests = realWorldTests.filter(test => test.publicationStatus === "published")
    .flatMap(test => (test.runs || []).filter(run => records.some(line => line.id === run.lineId)).map(() => "https://www.reelcalc.com" + test.canonicalPath));
  const testLinks = all(doc, n => n.tagName === "a" && attr(n, "data-internal-destination") === "real_world_test");
  assert.deepEqual(testLinks.map(link => attr(link, "href")), expectedTests, `${id}: missing or unrelated real-world test link`);
  const reference = product.presentation === "diameter-reference";
  assert.equal(all(doc, n => attr(n, reference ? "data-reference-size" : "data-chart-line") !== undefined).length, reference ? product.referenceRows.length : records.length);
  for (const link of all(doc, n => n.tagName === "a" && attr(n, "href")?.startsWith("#"))) assert.ok(ids.includes(attr(link, "href").slice(1)));
  for (const image of all(doc, n => n.tagName === "img")) {
    assert.ok(fs.existsSync(path.join(root, attr(image, "data-line-page-image"))));
    assert.ok(attr(image, "alt"));
    assert.ok(!attr(image, "src").includes("127.0.0.1"));
  }
  const componentScripts = all(doc, n => n.tagName === "script");
  assert.equal(componentScripts.length, 1, `${id}: expected one component schema block`);
  for (const script of componentScripts) {
    assert.equal(attr(script, "type"), "application/ld+json");
    const json = JSON.parse(script.childNodes.map(n => n.value || "").join(""));
    // Informational guides must not advertise a Product, including nested or multi-type nodes.
    assert.equal(schemaNodes(json).filter(n => [].concat(n["@type"] || []).some(type =>
      /^(?:https?:\/\/schema\.org\/)?Product$/.test(type))).length, 0, `${id}: informational guide emits Product schema`);
    for (const type of ["WebPage", "BreadcrumbList", "FAQPage"]) {
      assert.equal(json["@graph"].filter(n => n["@type"] === type).length, 1, `${id}: missing or duplicate ${type}`);
    }
    const page = json["@graph"].find(n => n["@type"] === "WebPage");
    assert.equal(page.url, "https://www.reelcalc.com/lines/p/" + product.slug);
    assert.ok(!JSON.stringify(json).includes("aggregateRating"));
    const example = parse(read(`examples/line-pages/${id}.html`));
    const exampleSchemas = all(example, n => n.tagName === "script" && attr(n, "type") === "application/ld+json");
    assert.equal(exampleSchemas.length, 1, `${id}: expected one example schema block`);
    assert.deepEqual(JSON.parse(exampleSchemas[0].childNodes.map(n => n.value || "").join("")), json, `${id}: example/component schema mismatch`);
  }
  const snippet = read(`generated/line-pages/${id}-squarespace-snippet.html`);
  assert.ok(snippet.length < 700 && !snippet.includes("<style"));
  const scripts = all(parseFragment(snippet), n => n.tagName === "script");
  assert.equal(scripts.length, 1);
  assert.equal(attr(scripts[0], "data-product"), id);
  assert.equal(attr(scripts[0], "src"), "https://stefanellit.github.io/reelcalc-wizard/js/line-page-loader.js");
  const preview = parse(read(`previews/line-pages/${id}-hosted.html`));
  assert.ok(all(preview, n => n.tagName === "meta" && attr(n, "name") === "robots").some(n => attr(n, "content") === "noindex"));
  console.log(`${id}: ${records.length} strengths, ${snippet.length}-character snippet, valid component and schema.`);
}
console.log(`Publishing checks passed; ${selectors} isolated CSS selectors.`);
