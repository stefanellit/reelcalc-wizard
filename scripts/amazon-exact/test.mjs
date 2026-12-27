import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import "./batch.mjs";

const root = new URL("../../", import.meta.url);
const read = file => fs.readFileSync(new URL(file,root), "utf8");
const before = file => execFileSync("git", ["show", "aa1f3e2e6b91217ff19e60c9ba5c2db0e4d68897:" + file],
  {cwd:fileURLToPath(root),encoding:"utf8",maxBuffer:32e6});
const load = source => {
  const window = {};
  vm.runInNewContext(source,{window,URL});
  return window.ReelCalcAffiliateLinks.buildRecommendedLineOffer;
};
const data = JSON.parse(read("data/reel-affiliates.json"));
const old = JSON.parse(before("data/reel-affiliates.json"));
const find = load(read("js/affiliate-links.js"));
const previous = load(before("js/affiliate-links.js"));
const evidence = JSON.parse(read("scripts/amazon-exact/matches.json"));
const catalog = JSON.parse(read("data/lines.json"));
const reels = JSON.parse(read("data/reels.json")).concat(JSON.parse(read("data/conventional-guide-reels.json")));
const changed = new Set(reels.filter(r => Object.hasOwn(evidence.reels, r.sku)).map(r => r.id));
const restored = structuredClone(data);
for (const id of changed) {
  assert.equal(old.reels[id].offers.amazon.reel.matchType,"search");
  restored.reels[id].offers.amazon.reel = old.reels[id].offers.amazon.reel;
}
for (const [id, entry] of Object.entries(data.lines)) {
  assert(!old.lines[id]);
  for (const pack of Object.values(entry.offers.amazon.packages)) {
    assert(evidence.lines.some(e => e.asin === pack.productId && e.yards === pack.yards && e.lb === pack.lb && e.color === pack.color));
  }
  delete restored.lines[id];
}
assert.deepEqual(restored,old,"Unrelated mappings or tag changed");

let checked = 0, fallback = 0, exact = 0;
const seen = new Set();
function verify(line, args, forceSearch = false) {
  const current = find({affiliateData:data,line,...args});
  const baseline = previous({affiliateData:old,line,...args});
  checked++;
  const yards = baseline?.suggestedSpoolYards;
  const entry = !forceSearch && yards && evidence.lines.find(e => e.family === line.brand + " " + line.model &&
    e.lb === line.lb && e.yards === yards);
  if (!entry) {
    assert.equal(JSON.stringify(current),JSON.stringify(baseline),line.id + ": fallback changed");
    fallback++;
    return;
  }
  assert.equal(current.matchType,"exact",line.id);
  assert.equal(current.url,"https://www.amazon.com/dp/" + entry.asin + "?tag=reelcalc-20");
  assert.equal(current.suggestedSpoolYards,yards);
  assert.equal(current.disclosure,baseline.disclosure);
  assert(current.label.includes(entry.family + " " + entry.lb + " lb"));
  assert(current.label.includes(entry.color));
  assert(current.label.includes(entry.family==="Daiwa J-Braid X8" ? "300 m" : entry.yards+" yd"));
  assert(current.reminder.includes("spool size"));
  exact++;
  seen.add(entry.asin);
}
for (const line of catalog) {
  for (const requiredYards of [0,40,125.1,147,150,151,198,259,300,315,445,522,1200,5001])
    verify(line,{requiredYards});
  for (const spoolYards of line.spool_sizes_yd || []) verify(line,{spoolYards});
  for (const p of Object.values(data.lines[line.id]?.offers.amazon.packages || {})) {
    for (const bad of [{lb:line.lb+0.1},{id:'manual-line'},{color:'Different'},{brand:'Other'},
      {model:'Other'},{diameter_source:'line_laboratory'},{custom_line:true},{generic_recommendation:true},
      {spool_sizes_yd:[]},{source_scope_label:'Other'},{type:'Other'}]) {
      verify({...line,...bad},{spoolYards:p.yards},true);
    }
    verify(line,{spoolYards:p.yards-0.1},true);
    verify(line,{spoolYards:p.yards,requiredYards:p.yards+1},true);
    if(p.meters) verify(line,{spoolYards:p.yards,requiredYards:329},true);
    const broken = {...data,lines:{[line.id]:{offers:{amazon:{packages:{[p.yards]:{...p,verifiedExact:false}}}}}}};
    assert.equal(find({affiliateData:broken,line,spoolYards:p.yards}).matchType,"generic_search");
  }
}
assert.equal(seen.size,evidence.lines.length);
console.log({checked, exact, unchanged:fallback, uniquePackages:seen.size, untouchedReels:Object.keys(data.reels).length-changed.size});
