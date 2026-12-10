import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {directory,output,read,json,write,hash} from './common.mjs';

const require = createRequire(new URL('../line-page-publishing/package.json',import.meta.url));
const html = require('parse5');
const all = (node,tag) => [...(node.tagName===tag?[node]:[]),...(node.childNodes||[]).flatMap(child=>all(child,tag))];
const text = node => node.nodeName==='#text' ? node.value : (node.childNodes||[]).map(text).join(' ');
const document = html.parse(read(directory+'/sources/cortland-white.html'));
const table = all(document,'table').find(node => /Break\s+Strength/i.test(text(node)) && /Picks Per/i.test(text(node)));
assert(table,'Missing manufacturer diameter chart');
const chart = all(table,'tr').map(row=>all(row,'td').map(cell=>text(cell).trim())).filter(cells=>cells.length===5);
const candidates = [
  [40,'.011','.279',[600,1500,3500,5000]],
  [60,'.014','.356',[600,1500,3500,5000]],
  [80,'.016','.406',[600,1500,3500,5000]],
  [100,'.018','.457',[600,1500,3500,5000]],
  [130,'.020','.508',[600,1500,3500,5000]],
  [200,'.026','.660',[600,1200,2500]],
  [300,'.036','.914',[2400]]
];
const sourceUrl = 'https://www.cortlandline.com/products/c-16-super-braid-white';
const source = json(directory+'/sources/cortland-white.json').product;
assert.equal(source.title,'C16 Super Braid - White');
assert(/hollow.core/i.test(source.body_html));
assert.equal(source.variants.length,24,'Re-review changed package matrix');
const rows = candidates.map(([lb,inch,mm,yards])=>{
  const spec = chart.find(row=>Number(row[0])===lb);
  assert(spec,'Missing diameter for '+lb);
  assert.equal(Number(spec[1]),Number(inch));
  assert.equal(Number(spec[2]),Number(mm));
  assert.equal(Number(spec[4]),16);
  assert(Math.abs(Number(inch)*25.4-Number(mm))<=0.00051,'Unexpected inch/mm disagreement');
  const variants = source.variants.filter(row=>row.option1==='WHITE' && row.option2===`${lb} LB`);
  const packages = variants.map(row=>{
    assert(/^\d+ YDS$/.test(row.option3),'Unsupported package unit');
    assert(row.sku && row.id,'Package must have exact manufacturer identity');
    return {yards:Number(row.option3.split(' ')[0]),color:'White',sku:row.sku,variant_id:String(row.id),
      source_url:sourceUrl+'?variant='+row.id};
  }).sort((a,b)=>a.yards-b.yards);
  assert.deepEqual(packages.map(row=>row.yards),yards,`Package mismatch for ${lb} lb`);
  return {id:`cortland-c16-super-braid-braid-${lb}`,brand:'Cortland',model:'C16 Super Braid',type:'Braid',lb,
    dia_in:Number(inch),dia_mm:Number(mm),diameter_basis:'published-pair',
    published_diameter:{inches:inch,millimeters:mm},diameter_source:'manufacturer',
    construction:'hollow-core',strands:16,role:'mainline',source_scope_label:'White; hollow-core',
    source_note:'Checked 2026-12-10 against Cortland\'s C16 White chart and exact manufacturer variants. Both printed diameters retained; calculations use published inches. Manufacturer-listed, not independently measured. No PE diameter inferred. Package lengths are listed configurations, not a stock guarantee.',
    search_text:`cortland c16 c-16 super braid hollow core white ${lb} lb`,
    spool_sizes_yd:yards,retail_packages:packages,retail_spools_verified:true,
    product_source_url:sourceUrl,diameter_source_url:sourceUrl,
    recommendation_eligible:false,calibration_eligible:false};
});
const evidence = {checkedAt:'2026-12-10',status:'verified-draft-not-published',scope:'C16 White manufacturer verification; other hollow-core families are reviewed separately.',
  sourceUrl,sourceJsonUrl:sourceUrl+'.json',manufacturerProductId:String(source.id),
  evidenceFiles:json(directory+'/sources/manifest.json').filter(row=>row.status==='saved'||row.file),
  supplementaryCatalog:{url:'https://www.poseidonflyfishing.nl/wp-content/uploads/2025/05/2025_CortlandLineProductGuideFinalVersioncompressed.pdf',
    printedPages:[79,80],pdfPages:[82,83],access:'Indexed text reviewed; direct download returned HTTP 403 and PDF screenshots were unavailable. Admission relies on the saved current manufacturer chart and variant records, not the inaccessible PDF.',
    findings:'Indexed White SKU matrix agrees with all 24 current main-line variants. The 100-foot wind-on leader products are separate and excluded.'},
  policy:{diameters:'Retain both printed values. Use published inches for calculations, following the existing published-pair policy. Differences of at most 0.0004 mm here are decimal rounding, not conflicting specifications.',
    construction:'Keep material Braid; mark hollow-core construction and 16 strands separately. No PE classification or packing multiplier inferred.',
    genericRecommendations:'Exact selection only for this specialist product. Existing recommendation_eligible=false excludes these records from generic recommendation candidates and diameter medians.',
    referenceCalibration:'Proposed opt-out prevents the new specialist catalog entries from recalibrating estimates for every existing braid. The selected C16 diameter still goes into the unchanged capacity formulas.',
    packages:'White variants only. All 24 have exact manufacturer variant IDs and SKUs. No claim of verified Amazon availability. Never mix the separate 100-foot wind-on leader material into main-line spools.'},
  rows};
write(directory+'/verified-cortland-c16.json',evidence);
write(output+'/candidate-lines.json',rows);
const catalog = json('data/lines.json');
for (const row of rows) {
  assert(!catalog.some(old=>old.id===row.id),'Already added: '+row.id);
  assert(!catalog.some(old=>old.brand===row.brand && old.model===row.model && old.lb===row.lb && old.type===row.type),'Duplicate exact product');
}
if (process.argv.includes('--apply')) {
  assert.equal(hash(read('data/lines.json')),json(directory+'/baseline.json').hashes['data/lines.json'],'Catalog changed since baseline');
  write('data/lines.json',[...catalog,...rows]);
}
console.log(`${rows.length} verified White line records; ${rows.reduce((sum,row)=>sum+row.retail_packages.length,0)} exact package variants. ${process.argv.includes('--apply')?'Added to isolated catalog.':'Prepared only; catalog untouched.'}`);
