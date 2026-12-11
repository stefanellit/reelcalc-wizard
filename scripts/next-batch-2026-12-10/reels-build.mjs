import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {generateReelPage} from '../generate-reel-page.mjs';
import {renderSquarespaceBlock,renderPreviewDocument} from '../reel-pages/render.mjs';
import {ensureAmazonReelOffer} from '../reel-pages/affiliates.mjs';
import {validateGeneratedPage} from '../reel-pages/validate.mjs';
import {headers,importDescription,escape,all,attr} from '../product-expansion-2026-10/build-pages.mjs';
import * as html from '../line-page-publishing/node_modules/parse5/dist/index.js';
import {reelProfile,reelEditorial} from './reels-editorial.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const dir='research/next-batch-2026-12-10',out='outputs/next-batch-2026-12-10';
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const save=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),v);};
const write=(p,v)=>save(p,JSON.stringify(v,null,2)+'\n');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const slug=v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const norm=v=>slug(v).replaceAll('-','');
const round=(v,n=6)=>Number(v.toFixed(n));
const candidates=read(dir+'/reels-enriched.json');
assert.equal(candidates.length,30);
const baseline=read(out+'/originals/data/reels.json');
const current=read('data/reels.json'),registry=read('data/reel-pages.json'),lines=read('data/lines.json');
const reels=structuredClone(current),aff=read('data/reel-affiliates.json'),ev=read('data/reel-diameter-evidence.json'),emb=read('data/reel-page-embeds.json');
if(!fs.existsSync(path.join(root,out+'/reels-original-embeds.json')))write(out+'/reels-original-embeds.json',emb);
const ss={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'js/calculator-core.js'),'utf8'),ss);
const core=ss.window.ReelCalcCore;
const anchors=[],pending=[],manifest=[],checks=[],matrix=[headers];
const kvdId='lew-s-kvd-elite-spinning-reel-300-shallow-kvd300ssg2-338';
const protectedFields=['id','sku','sku_aliases','capacity_yards','rated_line_lb','rated_line_diameter_in','spool_space','capacity_options','capacity_note','braid_capacity_note','gear_ratio','max_drag_lb','weight_oz','line_retrieve_in','bearings','reelcalc_recommended_braid','reelcalc_recommended_mono_fluoro'];
const generatedIds=new Set();
const activePages=registry.pages.filter(p=>p.verifiedLive!==false);
const livePaths=new Set([...activePages.map(p=>p.path),...registry.resources.map(p=>p.path),registry.wizardPath,registry.comparisonPath]);

function ratingRows(c) {
  return c.ratings.flatMap(set=>set.tuples.map(tuple=>{
    const [a,b]=tuple,sourceUrl=set.sourceRegion==='UK'?c.sources.find(u=>u.includes('en-GB')):set.label==='Additional official shop row'?c.sources.find(u=>u.includes('fishshop')):c.sources[0];
    const row={material:set.material,length:set.unit==='yd/lb'?a:b,unit:set.unit.endsWith('/m')?'m':'yd',sourceUrl,sourceMarket:set.sourceRegion||c.market,originalPrinted:{unit:set.unit,tuple:structuredClone(tuple),...(set.label?{label:set.label}:{})}};
    if(set.unit==='mm/m')row.diameterMm=a;
    else if(set.unit==='PE#/m')row.peNumber=a;
    else row.strengthLb=set.unit==='yd/lb'?b:a;
    return row;
  }));
}

for(const c of candidates) {
  const p=reelProfile(c),published=ratingRows(c),existing=c.group===2;
  const id=existing?kvdId:slug(c.name+' '+c.sku),s=slug(c.name),pagePath='/reel-pages/p/'+s;
  assert(!generatedIds.has(id));generatedIds.add(id);
  assert(!registry.pages.some(x=>x.path===pagePath||x.reelId===id),'Existing guide '+id);
  assert(!baseline.some(r=>r.id!==id&&norm(r.brand)===norm(c.name.split(' ')[0])&&[r.sku,r.manufacturer_sku,...(r.sku_aliases||[])].some(v=>v&&norm(v)===norm(c.sku))),'Duplicate SKU '+c.sku);
  let r;
  if(existing) {
    r=structuredClone(baseline.find(x=>x.id===id));assert(r);
    r.reel_type='Spinning reel';
    r.data_warning_history=[...(r.data_warning_history||[]),...r.data_warnings.map(message=>({message,resolved_at:'2026-12-10',resolution:'Current exact-SKU manufacturer table independently confirms the retained 8 lb / 120 yd nylon anchor. The historical retailer discrepancy remains in source_conflicts.'}))];
    r.data_warnings=[];r.spec_verification_status='manufacturer_confirmed_with_historical_retailer_conflict';
  } else {
    const mono=published.filter(x=>x.material==='mono'&&x.strengthLb);
    assert(mono.length,c.sku+' missing base mono rating');
    const opts=mono.map(x=>{const yards=x.unit==='m'?x.length/.9144:x.length,d=core.assumedRatingDiameter('mono',x.strengthLb);return {lb:x.strengthLb,yards,diameter_in:d,spool_space:round(yards*d*d),raw:x.strengthLb+'-'+round(yards,2)};});
    const a=opts[Math.floor(opts.length/2)],brand=c.name.startsWith("Lew's")?"Lew's":c.name.split(' ')[0];
    const pe=published.filter(x=>x.material==='braid'&&x.peNumber);
    const braid=published.filter(x=>x.material==='braid'&&x.strengthLb);
    r={id,brand,model:p.family,sku:c.sku,manufacturer_sku:c.sku,size_label:p.label,size_class:String(p.size),recommendation_size_class:p.size,
      reel_type:p.bait?'low_profile_baitcast':'Spinning reel',...(p.bait?{baitcaster_class:brand==='PENN'?'saltwater_low_profile':'standard'}:{}),retrieve_hand:c.specs.hand,
      capacity_yards:a.yards,rated_line_lb:a.lb,rated_line_diameter_in:a.diameter_in,spool_space:a.spool_space,capacity_options:opts,
      capacity_note:mono.map(x=>x.strengthLb+'-'+x.length+(x.unit==='m'?' m':'')).join(', '),
      braid_capacity_note:braid.length?braid.map(x=>x.strengthLb+'-'+x.length+(x.unit==='m'?' m':'')).join(', '):pe.map(x=>'PE '+x.peNumber+'-'+x.length+' m').join(', '),
      capacity_status:'ready',capacity_data_source:'Exact-model manufacturer specifications',source_url:c.sources[0],source_file:dir+'/reels-enriched.json',data_warnings:[],
      gear_ratio:c.specs.gearRatio,max_drag_lb:c.specs.maxDragLb,weight_oz:c.specs.weightOz,line_retrieve_in:c.specs.retrieveIn,bearings:c.specs.bearings,
      reelcalc_recommended_braid:p.braid,reelcalc_recommended_mono_fluoro:p.mono,reelcalc_use_case:p.use,
      market_region:c.market.startsWith('Japan')?'JDM':'US',source_market_notes:c.market,spec_date_checked:'2026-12-10',spec_verification_status:'manufacturer_verified',
      reference_diameter_provenance:'estimated',notes:c.notes,
      search_text:[c.name,c.sku,p.use,c.market].join(' ').toLowerCase()};
    const year=c.name.match(/(?:Daiwa|Shimano) (\d{2}) /);if(year)r.release_year=2000+Number(year[1]);
    if(c.specs.jan)r.jan=c.specs.jan;
    if(c.item)r.manufacturer_item_number=c.item;
  }
  r.published_capacity_ratings=published;r.spec_verification_sources=[...new Set([...(r.spec_verification_sources||[]),...c.sources])];
  r.original_published_specs=c.rawSpecEvidence;
  for(const x of published.filter(x=>x.diameterMm)) {
    const aid='diam-'+sha([id,x.material,x.diameterMm,x.length,x.unit].join('|')).slice(0,24),original={diameter:{value:x.diameterMm,unit:'mm'},capacity:{value:x.length,unit:x.unit}};
    const sourceFile=c.evidenceSnapshots.find(s=>s.url===x.sourceUrl.split('#')[0]);assert(sourceFile);
    const meters=x.unit==='m'?x.length:x.length*.9144;
    const raw={anchor_id:aid,reel_id:id,material:x.material,original,normalized:{diameter_mm:x.diameterMm,diameter_in:x.diameterMm/25.4,capacity_meters:meters,capacity_yards:meters/.9144},source_type:'manufacturer_product_specifications',source_url:x.sourceUrl,source_market:x.sourceMarket,evidence_file:sourceFile.file,source_sha256:sourceFile.sha256,date_checked:'2026-12-10',source_model:c.sku,exact_model_verified:true,status:'verified_source',confidence:'high'};
    ev.sources[aid]={reel_id:id,origin:{file:dir+'/reels-diameters.json',pointer:'/'+anchors.length},raw};anchors.push(raw);
    (r.manufacturer_capacity_ratings||=[]).push({id:aid,reel_id:id,material:x.material,original,normalized:{diameter_mm:x.diameterMm,capacity_meters:meters},verification_status:'verified_source',calculation_eligible:true,evidence_file:'data/reel-diameter-evidence.json',source_url:x.sourceUrl});
  }
  if(existing)for(const field of protectedFields)assert.deepEqual(r[field],baseline.find(x=>x.id===id)[field],'Changed KVD '+field);
  const oldIndex=reels.findIndex(x=>x.id===id);if(oldIndex>=0)reels[oldIndex]=r;else reels.push(r);
  ensureAmazonReelOffer(aff,r);
  const capacityRows=published.map(x=>({material:x.material,type:x.peNumber?'PE braid':x.material==='mono'?'Nylon / monofilament':x.material==='fluorocarbon'?'Fluorocarbon':x.originalPrinted.label==='PowerPro'?'Braid (PowerPro)':'Braid',ratingLabel:x.diameterMm?x.diameterMm+' mm':x.peNumber?'PE '+x.peNumber:x.strengthLb+' lb',capacityLabel:x.length+(x.unit==='m'?' m':' yards')+(x.sourceMarket==='UK'?' (UK chart)':'')}));
  const unavailableSpecs={};for(const field of ['line_retrieve_in','weight_oz','max_drag_lb'])if(!(r[field]>0))unavailableSpecs[field]='Not confirmed in the cited exact-model manufacturer specifications';
  const page={reelId:id,path:pagePath,family:slug(r.brand+' '+r.model),imageUrl:registry.assetBaseUrl+'/'+c.image.file,imageAlt:c.name+' ('+c.sku+'), '+(c.image.scope==='representative_family'?'manufacturer family photograph; size or handle side may differ':'manufacturer exact-model photograph'),imageOriginalUrl:c.image.originalUrl,imageSourcePage:c.image.sourcePage,imageMethod:'verified-manufacturer-image',imageScope:c.image.scope,verifiedLive:false,unavailableSpecs,editorial:reelEditorial(c,r,p,capacityRows)};
  pending.push(page);
  manifest.push({reelId:id,slug:s,path:pagePath,sku:c.sku,name:c.name,market:c.market,group:c.group,wave:c.wave,isNewCatalogRecord:!existing,image:c.image,source:c.sources,specs:c.specs,ratings:published,lineRanges:{braid:r.reelcalc_recommended_braid,monoFluoro:r.reelcalc_recommended_mono_fluoro},featureNames:c.featureNames,page});
}
assert.equal(reels.length-baseline.length,29);
assert.equal(anchors.length,21);
assert.equal(new Set(anchors.map(x=>x.reel_id)).size,7);
assert(anchors.every(x=>x.material==='mono'));

function append(node,fragment) {for(const child of html.parseFragment(fragment).childNodes){child.parentNode=node;node.childNodes.push(child);}}
for(const item of manifest) {
  const {reelId:id,page,slug:s}=item;
  // New guides are deliberately excluded from related links until their hidden imports are published.
  const pageRegistry={...registry,pages:[...activePages,page]};
  const result=generateReelPage(id,{registry:pageRegistry,reels,lines,affiliates:aff});
  assert.equal(result.status,'generated',JSON.stringify({id,status:result.status,problems:result.problems,failures:result.validation?.failures}));
  const m=result.model,doc=html.parseFragment(result.productionBlock);
  const specs=all(doc,n=>attr(n,'data-section')==='specifications')[0];
  const specsContent=specs.childNodes.find(n=>n.tagName==='div');assert(specsContent);
  for(const u of item.source.filter(x=>x!==m.reel.sourceUrl))append(specsContent,`<p class="reelcalc-source-note"><a href="${escape(u)}" target="_blank" rel="noopener">Supporting manufacturer specifications${u.includes('en-GB')?' (UK, same SKU)':''}</a></p>`);
  if(item.sku==='SRG14SWBFCXGA') {
    const quick=all(doc,n=>attr(n,'class')==='reelcalc-page-quick-answer')[0];
    quick.childNodes=[];
    append(quick,'<p><strong>Documented starting point:</strong> 12-25 lb mono for the BFC light-line billfish application.</p><p><strong>Braid:</strong> No verified exact-model braid capacity is published in the cited sources.</p><p>'+escape(m.recommendation.quickAnswer)+'</p>');
    item.presentationNote='The batch builder renders a mono-first BFC quick answer, not the generic best-overall-braid label. Preserve this during regeneration; calculator inputs and recommendation scoring are unchanged.';
  }
  const photo=all(doc,n=>n.tagName==='img'&&attr(n,'src')===page.imageUrl)[0];
  assert(photo);append(photo.parentNode,`<p class="reelcalc-source-note">${escape(item.image.caption)}</p>`);
  const block=html.serialize(doc);
  const validation=validateGeneratedPage({html:block,reel:result.reel,model:m,registry:pageRegistry,projectFiles:{calculatorExists:true,coreExists:true,mobileCssPresent:true}});
  assert.equal(validation.status,'PASSED',JSON.stringify(validation.failures));
  const newIds=[...block.matchAll(/href="(\/reel-pages\/p\/[^"?#]+)/g)].map(x=>x[1]);
  assert(newIds.every(p=>livePaths.has(p)),id+' links to unpublished reel');
  save('generated/reel-pages/p/'+s+'-squarespace.html',block+'\n');
  const localBlock=block.replaceAll(registry.assetBaseUrl,'../../..').replace(/href="\/([^"#]*)"/g,`href="${registry.siteBaseUrl}/$1"`);
  save('generated/reel-pages/p/'+s+'-preview.html',renderPreviewDocument(m,localBlock)+'\n');
  write('generated/reel-pages/p/'+s+'-validation.json',validation);
  const entry={reelId:id,pageTitle:m.pageTitle,seoTitle:m.seoTitle,metaDescription:m.metaDescription,canonicalPath:page.path,imageUrl:page.imageUrl,imageAlt:page.imageAlt,...Object.fromEntries(['intro','introVariant','introDetailMode','introFeatureNames','introEvidenceSource','introEvidenceKey'].map(k=>[k,m[k]])),related:m.related,sizeGuide:m.sizeGuide||null,calculator:m.calculatorDefaults,content:Object.fromEntries(['who','setupIntro','setupRows','specsIntro','faqBraid','capacityIntro','capacityRows','monoText','braidText','faqCapacity'].map(k=>[k,m[k]]))};
  emb.pages[s]=entry;
  const row=Object.fromEntries(headers.map(h=>[h,'']));Object.assign(row,{'Product Type [Non Editable]':'SERVICE','Product Page':'reel-pages','Product URL':s,Title:m.pageTitle,Description:importDescription(block),SKU:'RC'+sha(id).slice(0,18).toUpperCase(),MPN:item.sku,Price:'0','On Sale':'No',Stock:'Unlimited',Tags:'reelcalc-reel-guide',Visible:'No','Hosted Image URLs':page.imageUrl});
  matrix.push(headers.map(h=>row[h]));
  item.generated={block:'generated/reel-pages/p/'+s+'-squarespace.html',preview:'generated/reel-pages/p/'+s+'-preview.html',validation:'generated/reel-pages/p/'+s+'-validation.json'};
  item.importSku=row.SKU;item.calculatorDefaults=m.calculatorDefaults;
  checks.push({reelId:id,sku:item.sku,slug:s,validation,affiliateMatchType:result.affiliateMatchType,related:m.related,calculator:m.calculatorDefaults,hidden:true});
}
assert.equal(new Set(manifest.map(x=>x.slug)).size,30);
for(const old of baseline)if(old.id!==kvdId)assert.deepEqual(reels.find(x=>x.id===old.id),old,'Changed existing reel '+old.id);
write('data/reels.json',reels);
// Only add owned reel offers to the latest shared affiliate file, preserving concurrent line work.
const latestAff=read('data/reel-affiliates.json');for(const id of generatedIds)latestAff.reels[id]=aff.reels[id];write('data/reel-affiliates.json',latestAff);
write('data/reel-page-embeds.json',emb);
write(dir+'/reels-diameters.json',anchors);
const inputEntry={key:'next-batch-reels-2026-12-10',file:dir+'/reels-diameters.json',sha256:sha(fs.readFileSync(path.join(root,dir,'reels-diameters.json')))};
ev.input_manifest=ev.input_manifest.filter(x=>x.key!==inputEntry.key);ev.input_manifest.push(inputEntry);
const coverage={both:0,mono_only:0,braid_only:0,neither:0};
for(const r of reels){const mat=new Set((r.manufacturer_capacity_ratings||[]).filter(x=>x.calculation_eligible).map(x=>x.material));coverage[mat.has('mono')&&mat.has('braid')?'both':mat.has('mono')?'mono_only':mat.has('braid')?'braid_only':'neither']++;}
const rows=reels.flatMap(r=>r.manufacturer_capacity_ratings||[]);
Object.assign(ev.summary,{date:'2026-12-10',total_reels:reels.length,reels_with_stored_diameter_evidence:reels.filter(r=>r.manufacturer_capacity_ratings?.length).length,reels_with_eligible_material_ratings:reels.length-coverage.neither,eligible_material_coverage:coverage,stored_evidence_rows:rows.length,eligible_rows:rows.filter(x=>x.calculation_eligible).length,held_rows:rows.filter(x=>!x.calculation_eligible).length});
write('data/reel-diameter-evidence.json',ev);
write(dir+'/reels-pending-pages.json',{status:'Pending hidden import and later publication; authoritative editorial overrides for the new guides. Merge into the public registry only after approval.',pages:pending});
write(dir+'/reels-manifest.json',manifest);
write(out+'/reels-csv-matrix.json',matrix);
write(out+'/reels-validation.json',{count:30,newCatalogRecords:29,existingPageOnly:1,anchors:21,monoDiameterReels:7,publicRegistryUnchanged:true,releaseVersionsUnchanged:true,kvdProtectedFields:protectedFields,kvdTypeChange:{from:baseline.find(r=>r.id===kvdId).reel_type,to:'Spinning reel'},checks});
console.log(JSON.stringify({pages:30,newCatalogRecords:29,anchors:21,monoDiameterReels:7,generatedChecks:checks.reduce((n,c)=>n+c.validation.checks.length,0),manifest:dir+'/reels-manifest.json',pendingRegistry:dir+'/reels-pending-pages.json'}));
