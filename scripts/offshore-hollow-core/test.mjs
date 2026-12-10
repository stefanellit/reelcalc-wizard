import assert from 'node:assert/strict';
import {directory,output,read,json,write,hash,plain,loadCore,allReels,numerical,recommendations} from './common.mjs';

const baseline = json(directory+'/baseline.json'), lines = json('data/lines.json');
const original = json(output+'/originals/data/lines.json');
const added = lines.slice(original.length);
const old = loadCore(read(output+'/originals/js/calculator-core.js')), current = loadCore();
// The old runtime needs its original shopping helper as well.
const vm = await import('node:vm');
const originalShoppingContext = vm.createContext({window:{},URL});
vm.runInContext(read(output+'/originals/js/affiliate-links.js'),originalShoppingContext);
const newShoppingContext = vm.createContext({window:{},URL});
vm.runInContext(read('js/affiliate-links.js'),newShoppingContext);
const beforeShopping = originalShoppingContext.window.ReelCalcAffiliateLinks;
const afterShopping = newShoppingContext.window.ReelCalcAffiliateLinks;
const changed = new Set(['data/lines.json','js/calculator-core.js','js/affiliate-links.js','js/line-database.js',
  'js/wizard.js','js/reel-page-calculator.js','js/line-page-engine.js','examples/reel-comparison.js']);
if (process.argv.includes('--publication')) {
  // Approval covers release wiring and six hidden import definitions, not existing content or engine settings.
  for (const file of ['data/line-page-products.json','data/line-page-release.json','data/line-page-imports.json',
    'js/wizard-embed-loader.js','js/squarespace-reel-page-loader.js','index.html','scripts/build-line-pages.mjs',
    'scripts/line-page-publishing/build.mjs','scripts/line-page-publishing/build-import.mjs']) changed.add(file);
  const oldProducts=json(output+'/originals/data/line-page-products.json').products;
  const newProducts=json('data/line-page-products.json').products;
  for (const [id,product] of Object.entries(oldProducts)) assert.deepEqual(newProducts[id],product,'Existing product changed: '+id);
  assert.equal(Object.keys(newProducts).length,Object.keys(oldProducts).length+6);
  const oldRelease=json(output+'/originals/data/line-page-release.json'), release=json('data/line-page-release.json');
  assert.deepEqual(release.publishedProducts,oldRelease.publishedProducts,'Unimported pages must not be listed as live');
  assert.deepEqual(release.products.filter(id=>Object.hasOwn(oldProducts,id)),oldRelease.products);
  const oldImports=json(output+'/originals/data/line-page-imports.json').pages, imports=json('data/line-page-imports.json').pages;
  for (const [id,entry] of Object.entries(oldImports)) assert.deepEqual(imports[id],entry,'Existing import identity changed: '+id);
}
for (const [file,expected] of Object.entries(baseline.hashes)) if (!changed.has(file)) assert.equal(hash(read(file)),expected,'Protected file changed: '+file);
assert.deepEqual(lines.slice(0,original.length),original,'Existing line records changed');
assert(added.length>=7);
assert.equal(lines.length,original.length+added.length);
assert.equal(lines.filter(row=>row.type==='Braid').length,427+added.length);
assert.equal(new Set(lines.map(row=>row.id)).size,lines.length);
assert(added.filter(row=>row.brand==='Berkley').every(row=>!('strands' in row)&&row.construction_note.includes('12- or 16-carrier')),
  'Do not invent a strength-specific Berkley carrier count');
const anomalousPackage=added.flatMap(row=>row.retail_packages).find(pack=>String(pack.variant_id)==='52937805726018');
assert.equal(anomalousPackage.yards,5000);
assert.equal(anomalousPackage.sku,'200-500-W-HOL');
assert(anomalousPackage.manufacturer_package_note.includes('Both original values retained'));
let unchangedFunctions = 0;
for (const [key,value] of Object.entries(old.ReelCalcCore)) {
  if (typeof value==='function') {
    assert.equal(current.ReelCalcCore[key].toString(),value.toString(),'Exported calculator function changed: '+key);
    unchangedFunctions++;
  } else assert.deepEqual(plain(current.ReelCalcCore[key]),plain(value));
}
const reels = allReels(), byReel = new Map(reels.map(row=>[row.id,row]));
const byLine = new Map(baseline.samples.map(row=>[row.id,row]));
const frozen = json(output+'/baseline-calculations.json');
assert.equal(hash(read(output+'/baseline-calculations.json')),baseline.calculationsSha256);
for (const {reelId,lineId,...expected} of frozen) {
  assert.deepEqual(numerical(current.ReelCalcCore,byReel.get(reelId),byLine.get(lineId),lines),expected,reelId+'/'+lineId);
}
const recommendationResults = recommendations(current,reels,lines);
assert.equal(hash(read(output+'/baseline-recommendations.json')),baseline.recommendationsSha256);
assert.deepEqual(recommendationResults,json(output+'/baseline-recommendations.json'));
const ready = current.ReelCalcLineSelector.prepareLines(lines);
const searchable = current.ReelCalcLineSelector.searchLines(ready,'Braid','Cortland hollow core');
assert.deepEqual([...searchable.map(row=>row.id)].sort(),added.filter(row=>row.brand==='Cortland').map(row=>row.id).sort());
const product = current.ReelCalcLineSelector.productsFor(ready,'Braid').find(row=>row.model==='C16 Super Braid');
assert(product);
assert.equal(current.ReelCalcLineSelector.strengthsFor(ready,product).length,7);
let newCases = 0;
for (const line of added) {
  assert(current.ReelCalcCore.isLineReady(line));
  assert.equal(line.type,'Braid');assert.equal(line.construction,'hollow-core');
  assert.equal(line.recommendation_eligible,false);assert.equal(line.calibration_eligible ?? line.reference_calibration_eligible,false);
  assert.match(current.ReelCalcCore.hollowCoreWarning(line),/Confirm final spool fill before cutting line or purchasing bulk quantities\./);
  assert.equal(line.dia_in,line.published_diameter.inches?Number(line.published_diameter.inches):Number(line.published_diameter.millimeters)/25.4);
  assert.equal(line.dia_mm,line.published_diameter.millimeters?Number(line.published_diameter.millimeters):Number(line.published_diameter.inches)*25.4);
  assert(!('pe' in line || 'pe_size' in line || 'measured_diameter_mm' in line));
  assert.deepEqual(line.spool_sizes_yd,[...new Set(line.retail_packages.map(row=>row.yards))].sort((a,b)=>a-b));
  for (const reel of json('data/conventional-guide-reels.json')) {
    const result = numerical(current.ReelCalcCore,reel,line,lines);
    assert(Number.isFinite(result.capacity)&&result.capacity>0,reel.id+'/'+line.id);
    assert.deepEqual(result,numerical(old.ReelCalcCore,reel,line,original),'New line uses unchanged calculation: '+reel.id+'/'+line.id);
    newCases++;
  }
  const fixture={id:'offline-hollow-anchor',capacity_yards:1000,rated_line_diameter_in:0.02,
    manufacturer_capacity_ratings:[{id:'offline-braid',reel_id:'offline-hollow-anchor',material:'braid',calculation_eligible:true,
      verification_status:'verified_source',normalized:{diameter_mm:0.508,capacity_meters:914.4}}]};
  const expected=1000*(0.02/line.dia_in)**2;
  assert(Math.abs(current.ReelCalcCore.calculateFullSpoolCapacity(fixture,line,{lineCatalog:lines})-expected)<1e-8,'Same-material diameter anchor');
  assert.equal(current.ReelCalcCore.capacityBasisForActualLine(fixture,line,lines).type,'manufacturer-diameter');
}
const affiliateData=json('data/reel-affiliates.json');
let existingShoppingCases=0,newShoppingCases=0;
for(const line of original) for(const requiredYards of [100,450,1100,3000]) {
  const args={affiliateData,line,requiredYards};
  assert.deepEqual(plain(afterShopping.buildRecommendedLineOffer(args)),plain(beforeShopping.buildRecommendedLineOffer(args)),line.id+' shopping changed');
  existingShoppingCases++;
}
for(const line of added) {
  for(const requiredYards of [1,200,600,601,1200,1201,1500,1600,2400,2401,2500,2501,3500,3501,5000,5001]) {
    const offer=afterShopping.buildRecommendedLineOffer({affiliateData,line,requiredYards});
    assert.equal(offer,null,'Hollow-core estimates must not suggest bulk purchase quantities');
    newShoppingCases++;
  }
  assert.equal(afterShopping.buildRecommendedLineOffer({affiliateData,line,spoolYards:1000}),null,'Unverified explicit package rejected');
  for(const requiredYards of [NaN,0,-1,Infinity]) assert.equal(afterShopping.buildRecommendedLineOffer({affiliateData,line,requiredYards}),null);
  for(const spoolYards of line.spool_sizes_yd) {
    const offer=afterShopping.buildRecommendedLineOffer({affiliateData,line,spoolYards});
    assert.equal(offer.suggestedSpoolYards,spoolYards);
    assert.match(offer.label,/Search Amazon/);assert(offer.label.includes(line.lb+' lb'));
    assert.match(offer.reminder,/Confirm the model, strength, and spool size/);
    const url=new URL(offer.url),retailer=affiliateData.retailers[offer.retailerId];
    assert.equal(url.searchParams.get(retailer.affiliateTagParameter),retailer.affiliateTag);
  }
}
assert.equal(current.ReelCalcCore.hollowCoreWarning(original[0]),'');
const tiagra=byReel.get('shimano-tiagra-80wa-ti80wa'),powerpro=lines.find(row=>row.id==='powerpro-spectra-braid-100');
assert.equal(current.ReelCalcCore.assessConventionalShoppingRisk(tiagra,powerpro).shoppingHold,true);
const report={passed:true,date:'2026-12-10',unchangedExportedCalculatorFunctions:unchangedFunctions,
  preservedOriginalLineRecords:original.length,addedLines:added.length,exactPackageVariants:added.reduce((n,row)=>n+row.retail_packages.length,0),
  existingCalculationParityCases:frozen.length,recommendationParityCases:recommendationResults.length,newConventionalCalculationCases:newCases,
  existingShoppingParityCases:existingShoppingCases,newPackageSelectionCases:newShoppingCases,
  publicationPreparation:process.argv.includes('--publication'),
  releasePointersUnchanged:!process.argv.includes('--publication'),
  experimentalCapacityConfigUnchanged:true,peDatabaseUnchanged:true,lineLaboratoryMatchesUnchanged:true};
write(output+'/test-results.json',report);
console.log(JSON.stringify(report,null,2));
