import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
import { importDescription } from "./product-expansion-2026-10/build-pages.mjs";
import { generateReelPage } from "./generate-reel-page.mjs";
import { root, readJson } from "./reel-pages/conventional-fixtures.mjs";

const audit = process.argv.includes("--audit");
const manifest = readJson("data/reel-page-embeds.json");
const registry = readJson("data/reel-pages.json");
const matrix = readJson("outputs/conventional-expansion-2026-12-04/import-matrix.json");
const descriptions = new Map(matrix.slice(1).map(row => [row[matrix[0].indexOf("Product URL")], row[matrix[0].indexOf("Description")]]));
const conventional = Object.entries(manifest.pages).filter(([, entry]) => entry.calculator?.catalog === "conventional");
const standardReels = readJson("data/reels.json");
const standard = ["spinning", "baitcast"].map(type => Object.entries(manifest.pages).find(([, entry]) =>
  new RegExp(type, "i").test(standardReels.find(reel => reel.id === entry.reelId)?.reel_type || "")
));
const samples = [...(audit ? conventional.slice(0, 2) : conventional), ...standard];
for (const [slug, entry] of samples) {
  if (!descriptions.has(slug)) {
    const generated = path.join(root, "generated", entry.canonicalPath.slice(1) + "-squarespace.html");
    descriptions.set(slug, importDescription(fs.existsSync(generated) ? fs.readFileSync(generated, "utf8") : generateReelPage(entry.reelId).productionBlock));
  }
  assert.doesNotMatch(descriptions.get(slug), /\sdata-[a-z-]+=|<script\b|<link\b/i, "Import fixture must really be stripped");
}
const refreshed = structuredClone(manifest);
const probeSlug = conventional[0][0];
const probe = refreshed.pages[probeSlug].content;
for (const key of ["quickAnswer", "setupIntro", "faqBraid", "faqTopshot"]) probe[key] += " Reviewed import refresh.";
probe.setupRows[0].setup += " Reviewed import refresh.";
const artifacts = process.env.REELCALC_IMPORT_ARTIFACTS || path.join(os.tmpdir(), "reelcalc-conventional-import-tests");
fs.mkdirSync(artifacts, { recursive: true });
let base;
const server = http.createServer((request, response) => {
  const url = new URL(request.url, base);
  if (url.pathname.startsWith("/import/")) {
    const slug = url.pathname.split("/").at(-1);
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"></head><body><main><div class="product-detail tag-reelcalc-reel-guide"><div class="product-description">${descriptions.get(slug)}</div></div></main><script src="/js/squarespace-reel-page-loader.js" data-asset-base="/" data-page-slug="${slug}"></script></body></html>`);
    return;
  }
  if (url.pathname === "/data/reel-page-embeds.json") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(refreshed)); return;
  }
  const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
  const mime = { ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".avif": "image/avif" };
  response.setHeader("Content-Type", mime[path.extname(file)] || "text/plain");
  response.end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.REELCALC_BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
const results = [];
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      window.importEvents = [];
      window.ReelCalcAnalytics = { track: (name, parameters) => window.importEvents.push({ name, parameters }) };
    });
    await page.route("**/*", async route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      if (url.startsWith(registry.assetBaseUrl + "/")) {
        const file = path.resolve(root, decodeURIComponent(url.slice(registry.assetBaseUrl.length + 1).split("?")[0]));
        if (file.startsWith(root + path.sep) && fs.existsSync(file)) return route.fulfill({ path: file });
      }
      return route.abort();
    });
    for (const [slug, original] of samples) {
      const entry = refreshed.pages[slug];
      const isConventional = entry.calculator?.catalog === "conventional";
      await page.goto(`${base}/import/${slug}`);
      await page.locator('[data-reelcalc-ready="true"]').waitFor({ timeout: 20000 });
      await page.locator('[data-affiliate-kind="reel"] a').waitFor();
      const snapshot = await page.evaluate(() => {
        const description = document.querySelector(".product-description");
        const mount = description.querySelector("[data-reelcalc-calculator]");
        const shadow = mount.shadowRoot;
        const text = selector => description.querySelector(selector)?.textContent.trim() || "";
        const schema = JSON.parse(document.querySelector("#reelcalc-guide-structured-data").textContent);
        return {
          reelId: mount.dataset.reelId, reelsUrl: mount.dataset.reelsUrl, category: description.dataset.reelCategory,
          defaultMode: mount.dataset.defaultMode, main: shadow.querySelector('[data-role="main-strength"]').value,
          backing: shadow.querySelector('[data-role="backing-strength"]').value, yards: shadow.querySelector('[data-role="main-yards"]').value,
          capacityMode: shadow.querySelector('[data-mode="capacity"]').classList.contains("active"),
          suggested: !!shadow.querySelector('[data-action="recommended"]'),
          intro: text(".reelcalc-page-summary"), quick: text('[data-section="quick-answer"] h2 + div'),
          setup: text('[data-section="best-line-setup"] p'), rows: text('[data-section="best-line-setup"] tbody'),
          faqs: [...description.querySelectorAll('[data-section="faqs"] h3')].map(node => ({ question: node.textContent, answer: node.nextElementSibling?.textContent })),
          calculatorIntro: text('[data-section="calculator"] p'),
          breadcrumbs: schema["@graph"].find(node => node["@type"] === "BreadcrumbList").itemListElement,
          wizard: [...description.querySelectorAll('a[href*="reelcalc-wizard"]')].map(node => node.getAttribute("href")),
          assets: [...document.scripts].map(node => node.src).filter(src => /reel-page-(calculator|runtime)\.js/.test(src)),
          imageReady: [...description.querySelectorAll("img")].every(image => image.complete && image.naturalWidth > 0),
          noGeneric: !/Best overall range|guided line and backing recommendation/.test(description.textContent),
          overflow: document.documentElement.scrollWidth - innerWidth,
          metadataTitle: document.title, canonical: document.querySelector('link[rel="canonical"]').href,
          pageEvents: window.importEvents.filter(event => event.name === "reel_page_view")
        };
      });
      const failures = [];
      const check = (condition, message) => { if (!condition) failures.push(message); };
      check(snapshot.reelId === entry.reelId, "Exact calculator reel ID");
      check(snapshot.intro === entry.intro, "Exact intro restoration");
      check(snapshot.metadataTitle === entry.seoTitle, "Client-rendered title restoration");
      check(snapshot.canonical.endsWith(entry.canonicalPath), "Client-rendered canonical restoration");
      check(snapshot.imageReady, "Product image renders");
      check(snapshot.overflow <= 1, "No horizontal overflow");
      check(errors.length === 0, "No browser runtime errors");
      if (isConventional) {
        check(snapshot.reelsUrl?.endsWith("/data/conventional-guide-reels.json"), "Conventional catalog restored");
        check(snapshot.category === "conventional", "Conventional category restored");
        check(snapshot.defaultMode === "capacity" && snapshot.capacityMode, "Explicit capacity mode restored");
        check(!snapshot.suggested && snapshot.main === "" && snapshot.backing === "" && snapshot.yards === "", "No recommended line/backing/length defaults");
        check(snapshot.quick === entry.content.quickAnswer, "String quickAnswer restored from manifest");
        check(snapshot.setup === entry.content.setupIntro && snapshot.rows.includes(entry.content.setupRows[0].setup), "Conventional setup content refreshed");
        check(snapshot.faqs.some(row => row.answer === entry.content.faqBraid), "Conventional braid FAQ refreshed");
        check(snapshot.faqs.some(row => row.answer === entry.content.faqTopshot), "Topshot FAQ refreshed");
        check(snapshot.calculatorIntro === entry.content.calculatorIntro, "Conventional calculator intro preserved");
        check(snapshot.breadcrumbs[1]?.item.endsWith("/fishing-line-setup-guides"), "Conventional breadcrumb uses the published hub");
        check(snapshot.assets.every(src => src.endsWith("?v=conventional-pages-20261205")), "Conventional asset cache tags restored");
        check(snapshot.wizard.every(href => href.includes(`reel=${entry.reelId}`)), "Exact Wizard links preserved");
        check(snapshot.noGeneric, "No generic recommendation copy");
        check(snapshot.pageEvents.some(event => event.parameters.reel_category === "conventional"), "Conventional page analytics category");
        if (slug === probeSlug) await page.locator(".product-description").screenshot({ path: path.join(artifacts, `stripped-import-${viewport.width}.png`) });
      } else {
        check(snapshot.suggested && !snapshot.capacityMode, "Existing category recommendation behavior preserved");
        check(snapshot.breadcrumbs[1]?.item.endsWith("/fishing-line-setup-guides"), "Existing category breadcrumb preserved");
        check(snapshot.assets.some(src => src.endsWith("calculator.js?v=17")) && snapshot.assets.some(src => src.endsWith("runtime.js?v=4")), "Existing category assets unchanged");
      }
      results.push({ slug, viewport: viewport.width, category: isConventional ? "conventional" : "existing", failures });
    }
    await page.close();
  }
  const failed = results.filter(result => result.failures.length);
  const report = { cases: results.length, passed: results.length - failed.length, failed, source: "Actual import-matrix descriptions, with Saltiga stripped through the same importDescription function; one in-memory manifest refresh probe", artifacts };
  fs.writeFileSync(path.join(artifacts, "report.json"), JSON.stringify({ ...report, results }, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (!audit) assert.equal(failed.length, 0, "Stripped-import integration checks failed");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
