import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "file:///C:/Users/Tyler/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
import { generateReelPage } from "./generate-reel-page.mjs";
import { pageFixtures, root, read, readJson } from "./reel-pages/conventional-fixtures.mjs";

const fixture = pageFixtures();
const artifacts = process.env.REELCALC_PAGE_ARTIFACTS || path.join(os.tmpdir(), "reelcalc-conventional-page-tests");
fs.mkdirSync(artifacts, { recursive: true });
let base;
const server = http.createServer((request, response) => {
  const url = new URL(request.url, base);
  if (url.pathname.startsWith("/fixture-conventional-")) {
    const result = generateReelPage(url.pathname.slice(1), fixture);
    response.setHeader("Content-Type", "text/html");
    response.end(result.previewDocument.replaceAll("https://fixtures.reelcalc.invalid", base).replaceAll("../../css/", "/css/").replaceAll("../../js/", "/js/"));
    return;
  }
  if (url.pathname === "/js/capacity-config.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end("window.ReelCalcCapacityConfig={capacityOnlyEnabled:false};");
    return;
  }
  if (url.pathname === "/data/conventional-guide-reels.json" || url.pathname === "/data/reel-affiliates.json") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(url.pathname.includes("conventional") ? fixture.reels : fixture.affiliates));
    return;
  }
  const file = path.resolve(root, "." + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404).end(); return;
  }
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
  response.setHeader("Content-Type", types[path.extname(file)] || "text/plain");
  response.end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.REELCALC_BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const errors = [];
const report = [];
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      window.__events = [];
      window.__analytics = [];
      window.ReelCalcAnalytics = { track: (name, parameters) => window.__analytics.push({ name, parameters }) };
      document.addEventListener("reelcalc:calculation-completed", event => window.__events.push(event.detail));
    });
    await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const open = async (index = 0, query = "") => {
      await page.goto(`${base}/fixture-conventional-${index}${query}`);
      await page.locator('[data-reelcalc-ready="true"]').waitFor();
    };
    await open();
    const mount = page.locator("[data-reelcalc-calculator]");
    const role = name => mount.locator(`[data-role="${name}"]`);
    const action = name => mount.locator(`[data-action="${name}"]`);
    assert.equal(await action("recommended").count(), 0);
    assert.equal(await role("main-yards").inputValue(), "");
    assert.equal(await role("main-strength").inputValue(), "");
    assert.equal(await role("backing-strength").inputValue(), "");
    assert.equal(await role("main-yards-wrap").isVisible(), false);
    assert.equal(await mount.locator('[aria-label="main line diameter source"]').inputValue(), "manufacturer");
    const choose = async (lineRole, material, lb) => {
      await mount.locator(`[data-action="material"][data-line-role="${lineRole}"][data-material="${material}"]`).click();
      const selected = await page.evaluate(({ material, lb }) => {
        const selector = window.ReelCalcLineSelector;
        return fetch("/data/lines.json").then(response => response.json()).then(raw => {
          const line = selector.prepareLines(raw).find(item => item.material === material && item.lb === lb);
          return { id: line.id, key: selector.productKey(line) };
        });
      }, { material, lb });
      await role(`${lineRole}-product`).selectOption(selected.key);
      assert.equal(await role(`${lineRole}-strength`).inputValue(), "", "Strength must be intentionally selected");
      await role(`${lineRole}-strength`).selectOption(selected.id);
      return selected.id;
    };
    const braidId = await choose("main", "Braid", 80);
    await action("calculate").click();
    assert.match(await role("output").innerText(), /[1-9],[0-9]{3}.*yd/);
    assert.match(await role("output").innerText(), /not manufacturer-verified/);
    assert.equal(await mount.locator(".turns").count(), 0);
    await mount.locator(".advanced summary").click();
    await role("retrieve-gear").selectOption("high");
    assert.match(await mount.locator(".turns").innerText(), /high gear/);
    const highTurns = await mount.locator(".turns").innerText();
    await role("retrieve-gear").selectOption("low");
    assert.match(await mount.locator(".turns").innerText(), /low gear/);
    assert.notEqual(await mount.locator(".turns").innerText(), highTurns);
    await mount.locator('[data-action="mode"][data-mode="backing"]').click();
    assert.equal(await role("main-yards").inputValue(), "");
    await role("main-yards").fill("1200");
    await action("calculate").click();
    assert.match(await role("output").innerText(), /Choose lines/);
    const monoId = await choose("backing", "Monofilament", 80);
    await action("calculate").click();
    const backingResult = await page.evaluate(() => window.__events.at(-1));
    assert.equal(backingResult.mainLineYards, 1200);
    assert.ok(backingResult.backingYards > 0);
    const compare = await page.evaluate(({ braidId, monoId }) => fetch("/data/lines.json").then(response => response.json()).then(raw => {
      const lines = window.ReelCalcLineSelector.prepareLines(raw);
      return fetch("/data/conventional-guide-reels.json").then(response => response.json()).then(reels => window.ReelCalcCore.calculateActualLineCalibratedBacking(
        reels[0], lines.find(row => row.id === braidId), 1200, lines.find(row => row.id === monoId), lines
      ).backingYards);
    }), { braidId, monoId });
    assert.ok(Math.abs(backingResult.backingYards - compare) <= 0.051);
    await mount.locator('[data-action="unit"][data-unit="metric"]').click();
    assert.equal(Number(await role("main-yards").inputValue()), 1097.28);
    await mount.locator('[data-action="unit"][data-unit="standard"]').click();
    assert.equal(Number(await role("main-yards").inputValue()), 1200);
    await choose("main", "Monofilament", 80);
    await choose("backing", "Braid", 80);
    await action("calculate").click();
    assert.match(await role("main-selector").innerText(), /Monofilament Topshot/);
    assert.match(await role("output").innerText(), /Braid backing/);
    assert.equal(await mount.locator(".savings").count(), 0);
    const analytics = await page.evaluate(() => window.__analytics.filter(row => row.name === "reel_calculation_completed").at(-1));
    assert.equal(analytics.parameters.reel_category, "conventional");
    assert.equal(analytics.parameters.line_configuration, "braid_backing_mono_topshot");
    assert.ok(Object.keys(analytics.parameters).length <= 25);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Page overflow");
    const overflowing = await mount.evaluate(element => [...element.shadowRoot.querySelectorAll("input,select,button")].filter(node => {
      const rect = node.getBoundingClientRect();
      return rect.width && (rect.right > innerWidth + 1 || rect.left < -1);
    }).map(node => node.outerHTML));
    assert.deepEqual(overflowing, []);
    await page.screenshot({ path: path.join(artifacts, `conventional-page-${viewport.width}.png`), fullPage: true });
    await mount.screenshot({ path: path.join(artifacts, `conventional-topshot-${viewport.width}.png`) });
    // Manufacturer and laboratory sources remain independent and user-selected.
    await mount.locator('[aria-label="main line diameter source"]').selectOption("line_laboratory");
    const lab = mount.locator('[aria-label="main Line Laboratory test"]');
    if (await lab.isVisible()) {
      const id = await lab.locator("option").nth(1).getAttribute("value");
      await lab.selectOption(id);
      await mount.locator('[data-action="mode"][data-mode="capacity"]').click();
      await action("calculate").click();
      assert.match(await role("output").innerText(), /Line Laboratory/);
    }
    await mount.locator('[aria-label="main line diameter source"]').selectOption("manufacturer");
    assert.equal(await role("main-strength").inputValue(), "");
    await open(3, `?mode=capacity&line=${encodeURIComponent(braidId)}`);
    assert.equal(await mount.locator(".turns").count(), 0);
    assert.equal(await mount.locator(".advanced").isVisible(), false);
    await role("reel-ipt").evaluate(node => { node.value = "60"; node.dispatchEvent(new Event("change", { bubbles: true })); });
    assert.equal(await mount.locator(".turns").count(), 0, "Generic retrieve must not bypass gear verification");
    await open(4, `?mode=backing&mainLine=${encodeURIComponent(braidId)}&backingLine=${encodeURIComponent(monoId)}&mainYards=1200`);
    assert.match(await role("output").innerText(), /usable capacity reference has not been established/);
    assert.equal(await mount.locator(".result-number").count(), 0);
    await open(5, `?line=${encodeURIComponent(braidId)}`);
    assert.equal(await mount.locator(".advanced").isVisible(), false, "speed_count=2 must block a generic retrieve even with no retrieve_by_gear");
    fixture.reels[0].manufacturer_capacity_ratings = [{
      id: "verified-test-mono", reel_id: fixture.reels[0].id, material: "mono", calculation_eligible: true,
      verification_status: "verified_source", normalized: { diameter_mm: 0.8, capacity_meters: 1000 }
    }];
    await open(0, `?line=${encodeURIComponent(monoId)}`);
    assert.match(await role("output").innerText(), /verified mono\/nylon diameter/);
    assert.equal(await mount.locator('[data-reference-provenance="estimated"]').count(), 0, "A verified selected-material diameter must not be called estimated");
    await open(0, `?mode=backing&line=${encodeURIComponent(monoId)}&backingLine=${encodeURIComponent(braidId)}&mainYards=100`);
    assert.match(await mount.locator('[data-reference-provenance="estimated"]').innerText(), /^Backing line:/);
    delete fixture.reels[0].manufacturer_capacity_ratings;
    await open(1);
    await mount.locator('[data-action="toggle-custom"][data-line-role="main"]').click();
    await role("main-custom-lb").fill("130");
    await role("main-custom-dia").fill("0.025");
    await action("calculate").click();
    assert.ok(await mount.locator(".result-number").count());
    assert.ok(await mount.locator(".turns").count());
    const customYards = await page.evaluate(() => window.__events.at(-1).mainLineYards);
    await mount.locator('[data-action="unit"][data-unit="metric"]').click();
    await action("calculate").click();
    assert.ok(Math.abs(await page.evaluate(() => window.__events.at(-1).mainLineYards) - customYards) < 0.1);
    report.push({ viewport, passed: true, screenshot: path.join(artifacts, `conventional-topshot-${viewport.width}.png`) });
    await page.close();
  }
  // The page must honor a central resolver hold rather than silently falling back.
  const held = await browser.newPage();
  await held.addInitScript(() => {
    window.ReelCalcCapacityPages = {
      ready: Promise.resolve(), enabled: () => true, observe() {},
      resolve: () => ({ state: "hold_review" }), present: () => ({ numeric_available: false }),
      html: () => '<div data-capacity-state="hold_review">Reference review required</div>', record() {}
    };
  });
  const main = fixture.lines.find(row => row.type === "Braid" && row.lb === 80);
  await held.goto(`${base}/fixture-conventional-0?line=${main.id}`);
  await held.locator('[data-reelcalc-ready="true"]').waitFor();
  assert.equal(await held.locator('[data-capacity-state="hold_review"]').count(), 1);
  assert.equal(await held.locator(".result-number").count(), 0);
  await held.close();
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(artifacts, "report.json"), JSON.stringify({ report, errors }, null, 2) + "\n");
  console.log(JSON.stringify({ passed: true, report, artifacts }, null, 2));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
