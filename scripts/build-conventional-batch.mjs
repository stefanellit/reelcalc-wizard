import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { generateReelPage } from './generate-reel-page.mjs';
import { renderPreviewDocument, renderSquarespaceBlock } from './reel-pages/render.mjs';
import { normalizeAffiliateRegistry, ensureAmazonReelOffer } from './reel-pages/affiliates.mjs';
import { conventionalPageEditorial } from './reel-pages/conventional-editorial.mjs';
import { headers, importDescription, escape } from './product-expansion-2026-10/build-pages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const original = path.resolve(root, '../reel-expansion-2026-11-14');
const output = 'outputs/conventional-expansion-2026-12-04';
const research = 'research/conventional-expansion-2026-12-04';
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const save = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), {recursive:true}); fs.writeFileSync(path.join(root,file),text); };
const write = (file, value) => save(file, JSON.stringify(value,null,2)+'\n');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const normal = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
function baseline(file) {
  const backup = `${output}/originals/${file}`;
  if (!fs.existsSync(path.join(root,backup))) save(backup, fs.readFileSync(path.join(original,file)));
  return read(backup);
}
const baseReels = baseline('data/reels.json');
const baseConventional = baseline('data/conventional-guide-reels.json');
const registry = baseline('data/reel-pages.json');
const embeds = baseline('data/reel-page-embeds.json');
const rawAffiliates = baseline('data/reel-affiliates.json');
const affiliates = normalizeAffiliateRegistry(rawAffiliates);
const lines = read('data/lines.json');
const penn = read(`${research}/penn.json`);
const other = read(`${research}/other-brands.json`);
const candidates = [...penn, ...other.reels];
assert(candidates.length >= 30 && candidates.length <= 50);
const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'js/calculator-core.js'),'utf8'), sandbox);
const core = sandbox.window.ReelCalcCore;
const known = [...baseReels,...baseConventional];
const seen = new Set(known.map(r => r.id));
const catalog = structuredClone(baseConventional);
const held = [];
const admittedDiameters = [];
for (const raw of candidates) {
  assert(!seen.has(raw.id), 'Duplicate ID: '+raw.id);
  assert(!known.some(r => normal(r.brand) === normal(raw.brand) &&
    ([r.sku,r.manufacturer_sku].some(s => s && [raw.sku,raw.manufacturer_sku].some(t => t && normal(s) === normal(t))) ||
      normal(r.model+' '+r.size_label) === normal(raw.model+' '+raw.size_label))), 'Existing model: '+raw.id);
  const r = structuredClone(raw);
  seen.add(r.id);
  const options = (r.capacity_options || []).filter(x => x.lb > 0 && x.yards > 0);
  assert(options.length && r.source_url && r.image_url, 'Missing verified publication or image: '+r.id);
  // Use the unchanged import policy, not a newly invented diameter or capacity method.
  r.capacity_options = options.map(x => {
    const diameter = core.assumedRatingDiameter('mono', x.lb);
    assert(diameter > 0, 'No existing mono reference for '+r.sku+' '+x.lb);
    return {...x,diameter_in:diameter,spool_space:Number((x.yards*diameter*diameter).toFixed(6)),diameter_source:'ReelCalc estimated mono reference'};
  });
  const anchor = r.capacity_options[Math.floor(r.capacity_options.length/2)];
  Object.assign(r,{capacity_yards:anchor.yards,rated_line_lb:anchor.lb,rated_line_diameter_in:anchor.diameter_in,spool_space:anchor.spool_space,capacity_reference_type:'mono',capacity_status:'ready'});
  r.reference_diameter_provenance = 'estimated';
  r.reference_diameter_details = {manufacturer_verified:false,method:'Existing ReelCalcCore.assumedRatingDiameter mono lookup; middle published mono row, unchanged import policy',source_file:'js/calculator-core.js',research_provenance:raw.reference_diameter_provenance};
  r.capacity_data_source = 'Manufacturer-published pound-test capacities; ReelCalc estimated mono reference diameter';
  r.audit_notes = [...(raw.data_warnings || [])];
  r.manufacturer_capacity_ratings = (raw.published_capacity_ratings || []).filter(row => row.verification_status === 'verified_exact_sku_manufacturer_diameter' && row.diameterMm > 0 && row.length > 0 && ['mono','braid'].includes(row.material) && ['m','yd'].includes(row.unit)).map(row => {
    const rating = {id:'diam-'+hash([r.id,row.material,row.diameterMm,row.length,row.unit].join('|')).slice(0,24),reel_id:r.id,material:row.material,
      original:{diameter:{value:row.diameterMm,unit:'mm'},capacity:{value:row.length,unit:row.unit}},
      normalized:{diameter_mm:row.diameterMm,capacity_meters:row.unit==='m'?row.length:row.length*0.9144},
      verification_status:'verified_source',calculation_eligible:true,exact_model_verified:true,source_model:r.sku,source_url:row.sourceUrl,date_checked:'2026-12-04',
      evidence_file:`${research}/admitted-diameter-evidence.json`,research_file:r.source_file};
    admittedDiameters.push(rating);return rating;
  });
  r.data_warnings = (raw.data_warnings || []).filter(s => !/parent.*normalization|manual reference or parent normalization/i.test(s) && !(r.manufacturer_capacity_ratings.length && /Verified UK mono mm\/m ratings are separate published anchors/.test(s)) && s !== 'US parenthetical diameter values are held in source evidence pending an explicit unit legend; no diameter anchor admitted from them.');
  if (r.data_warnings.length) { held.push({id:r.id,reason:r.data_warnings}); continue; }
  r.applications ||= r.intended_applications || [];
  r.bearings ||= 'Not confirmed in the cited specifications';
  if (r.retrieve_by_gear_verified === true) r.retrieve_by_gear_verification_status = 'verified';
  if (Number(r.speed_count) === 2) r.line_retrieve_in = null;
  if (Number(r.speed_count) === 1 && r.line_retrieve_in > 0 && (r.ipt_verified === true || r.ipt_verification_status === 'verified')) {
    r.ipt_verification_status = 'verified';
    r.ipt_source_url ||= r.source_url;
  }
  r.editorial = {...r.editorial};
  const intro = r.editorial_intro || r.introduction;
  if (intro) r.editorial.intro = intro + ' Choose your exact line below to estimate a full spool, or plan a working section over backing.';
  const guidance = Array.isArray(r.editorial_guidance) ? r.editorial_guidance.join(' ') : r.editorial_guidance;
  if (guidance) r.editorial.who = guidance + ' These are published specifications and setup guidance, not a ReelCalc hands-on spool test.';
  catalog.push(r);
}
assert(catalog.length-1 >= 30, 'Too few verified conventional records');
const saltiga = catalog.find(r => r.sku === 'SAGLD80-2SPD');
assert(saltiga && saltiga.rated_line_diameter_in === 0.035);
Object.assign(saltiga, {
  reference_diameter_provenance:'estimated',
  reference_diameter_details:{manufacturer_verified:false,method:'Existing 80 lb mono lookup, retained unchanged',audit_file:`${research}/other-brand-sources/daiwa-saltiga-audit.json`},
  capacity_data_source:'Manufacturer-published pound-test capacities; ReelCalc estimated mono reference diameter',
  speed_count:2, drag_system:'Lever drag',
  retrieve_by_gear_verification_status:'verified', retrieve_by_gear_source_url:saltiga.source_url,
  applications:['offshore trolling','big-game fishing'],
  spec_date_checked:'2026-12-04'
});
const imageCache = new Map();
async function imageFor(r, existing) {
  if (existing) return {imageUrl:existing.imageUrl,imageAlt:existing.imageAlt};
  const url = r.image_url;
  if (!imageCache.has(url)) {
    const ext = path.extname(new URL(url).pathname).match(/^\.(jpe?g|png|webp|avif)$/i)?.[0] || '.jpg';
    const file = `assets/conventional-reels/${hash(url).slice(0,20)}${ext}`;
    if (!fs.existsSync(path.join(root,file))) {
      const local = r.image_local_path || r.image_local_file;
      const localPath = local && path.resolve(root,local);
      if (localPath && fs.existsSync(localPath)) save(file,fs.readFileSync(localPath));
      else {
        const response = await fetch(url,{signal:AbortSignal.timeout(60000)});
        assert(response.ok && /^image\//.test(response.headers.get('content-type') || ''),'Image unavailable '+url);
        save(file,Buffer.from(await response.arrayBuffer()));
      }
    }
    imageCache.set(url,file);
  }
  return {imageUrl:registry.assetBaseUrl+'/'+imageCache.get(url),imageAlt:r.image_alt || `${r.brand} ${r.model} manufacturer photograph (representative family image)`,imageOriginalUrl:url,imageSourcePage:r.image_source_url || r.source_url,imageMethod:'verified-manufacturer-image',imageScope:r.image_scope};
}
const entries = [];
for (const r of catalog) {
  const existing = registry.pages.find(p=>p.reelId === r.id);
  const pagePath = existing?.path || '/reel-pages/p/'+slug([r.brand,r.model,r.size_label].join(' '));
  assert(!registry.pages.some(p=>p.path===pagePath && p.reelId!==r.id),'Duplicate URL '+pagePath);
  ensureAmazonReelOffer(affiliates,r);
  if (!rawAffiliates.reels[r.id]) {
    rawAffiliates.reels[r.id] = affiliates.reels[r.id];
    const offer = rawAffiliates.reels[r.id].offers.amazon.reel;
    offer.label = `Search Amazon for ${r.brand} ${r.model} ${r.size_label} (${r.sku})`;
  }
  const page = {...existing,reelId:r.id,path:pagePath,family:slug(r.brand+' '+r.model),...await imageFor(r,existing),verifiedLive:existing?.verifiedLive || false,
    unavailableSpecs:{}, directoryReel:Object.fromEntries(['id','brand','model','sku','size_label','size_class','reel_type'].map(k=>[k,r[k]])),editorial:{...r.editorial,...conventionalPageEditorial(r)}};
  for (const key of ['weight_oz','max_drag_lb','line_retrieve_in']) if (!(r[key]>0)) page.unavailableSpecs[key]= key==='line_retrieve_in' && r.retrieve_by_gear ? 'See the verified high/low gear rates below; no combined retrieve is assumed.' : 'Not confirmed in the cited exact-model manufacturer specifications';
  if (existing) registry.pages[registry.pages.findIndex(p=>p.reelId===r.id)]=page;
  else registry.pages.push(page);
  entries.push({reel:r,page,isNew:!existing});
}
const allReels = baseReels.concat(catalog);
const checks = [], matrix = [headers];
for (const entry of entries) {
  const {reel:r,page} = entry;
  const result = generateReelPage(r.id,{reels:allReels,lines,registry,affiliates:rawAffiliates});
  assert.equal(result.status,'generated',JSON.stringify({sku:r.sku,status:result.status,problems:result.problems,failures:result.validation?.failures}));
  const m=result.model, s=page.path.split('/').at(-1);
  // A live guide must not advertise siblings that still await their first import.
  const publicRelated = entry.isNew ? m.related : m.related.filter(link =>
    registry.pages.some(candidate => candidate.reelId === link.reelId && candidate.verifiedLive === true));
  m.related = publicRelated;
  const block=renderSquarespaceBlock(m,registry.assetBaseUrl);
  save(`generated/reel-pages/p/${s}-squarespace.html`,block);
  const localBlock=renderSquarespaceBlock(m,'/').replaceAll(registry.assetBaseUrl+'/','/');
  save(`generated/reel-pages/p/${s}-preview.html`,renderPreviewDocument(m,localBlock).replace('<head>','<head><meta name="robots" content="noindex">'));
  embeds.pages[s]={reelId:r.id,pageTitle:m.pageTitle,seoTitle:m.seoTitle,metaDescription:m.metaDescription,canonicalPath:page.path,imageUrl:page.imageUrl,imageAlt:page.imageAlt,
    ...Object.fromEntries(['intro','introVariant','introDetailMode','introFeatureNames','introEvidenceSource','introEvidenceKey'].map(k=>[k,m[k]])),related:publicRelated,sizeGuide:null,
    calculator:{...m.calculatorDefaults,catalog:'conventional',defaultMode:'capacity'},
    content:{...Object.fromEntries(['who','calculatorIntro','setupIntro','setupRows','specsIntro','faqBraid','capacityIntro','capacityRows','monoText','braidText','faqCapacity','faqTopshot'].map(k=>[k,m[k]])),quickAnswer:m.recommendation.quickAnswer}};
  if(entry.isNew){
    const row=Object.fromEntries(headers.map(h=>[h,'']));
    Object.assign(row,{'Product Type [Non Editable]':'SERVICE','Product Page':'reel-pages','Product URL':s,Title:m.pageTitle,Description:importDescription(block),SKU:'RC'+hash(r.id).slice(0,18).toUpperCase(),MPN:r.sku,Price:'0','On Sale':'No',Stock:'Unlimited',Tags:'reelcalc-reel-guide',Visible:'No','Hosted Image URLs':page.imageUrl});
    matrix.push(headers.map(h=>row[h]));
  }
  checks.push({id:r.id,sku:r.sku,name:m.reel.displayName,path:page.path,isNew:entry.isNew,source:r.source_url,checks:result.validation.checks,referenceDiameter:r.manufacturer_capacity_ratings?.length?'verified mono ratings; estimated fallback retained':'estimated',missingSpecs:page.unavailableSpecs,affiliate:'search; not a verified exact listing'});
}
registry.version++; embeds.version++;
write('data/conventional-guide-reels.json',catalog);
write(`${research}/admitted-diameter-evidence.json`,admittedDiameters);
write('data/reel-pages.json',registry);
write('data/reel-page-embeds.json',embeds);
write('data/reel-affiliates.json',rawAffiliates);
write(`${output}/catalog-and-page-checks.json`,{newReels:matrix.length-1,existingUpdated:1,held,checks});
write(`${output}/import-matrix.json`,matrix);
save(`${output}/DRAFT-40-CONVENTIONAL-PAGES-NOT-FOR-UPLOAD.csv`,matrix.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
save(`${output}/draft-sitemap-urls.txt`,entries.map(x=>registry.siteBaseUrl+x.page.path).join('\n')+'\n');
const families = new Map();
for(const {reel:r,page} of entries.sort((a,b)=>(a.reel.brand+' '+a.reel.model).localeCompare(b.reel.brand+' '+b.reel.model,undefined,{numeric:true}))){
  const key=r.brand+' '+r.model;if(!families.has(key))families.set(key,[]);families.get(key).push({r,page});
}
const hubBody=`<h1>Conventional Reel Line Capacity Guides</h1><p>Find your exact model, check the published line ratings, and plan a full spool or braid backing beneath a mono topshot. These calculators use your line choice; conventional setup recommendations are not enabled.</p><label for="reel-search">Find a reel or model code</label><input type="search" id="reel-search" placeholder="Brand, model, size or SKU"><div id="families">${[...families].map(([name,items])=>`<section><h2>${escape(name)}</h2><ul>${items.map(({r,page})=>`<li data-search="${escape([r.brand,r.model,r.size_label,r.sku].join(' ').toLowerCase())}"><img src="${escape(page.imageUrl)}" alt="${escape(page.imageAlt)}" width="88" height="88" loading="lazy"><div><a href="${escape(page.path)}">${escape(r.brand+' '+r.model+' '+r.size_label)}</a><p>${escape(r.sku)} · ${escape(r.gear_ratio)} · ${escape(r.drag_system || 'Drag design not confirmed')}</p></div></li>`).join('')}</ul></section>`).join('')}</div><p><a href="/reelcalc-wizard">Open the Setup Wizard</a> · <a href="/fishing-line-setup-guides">All fishing line setup guides</a></p>`;
const hubStyle='body{font:16px/1.6 Arial,sans-serif;color:#20342f;max-width:1040px;margin:32px auto;padding:0 20px}h1{font-size:30px}h2{font-size:23px;margin-top:32px;border-bottom:1px solid #cbd7d1}a{color:#146a54}input{display:block;box-sizing:border-box;width:100%;max-width:520px;padding:12px;font:inherit;border:1px solid #97aaa1;border-radius:4px}ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}li{display:flex;gap:14px;border-bottom:1px solid #dfe6e2;padding:12px 0}li p{font-size:14px;margin:4px 0}img{object-fit:contain;flex-shrink:0}li div{min-width:0;overflow-wrap:anywhere}[hidden]{display:none!important}@media(max-width:650px){ul{grid-template-columns:1fr}h1{font-size:27px}}';
const hubScript="document.querySelector('#reel-search').addEventListener('input',e=>{const terms=e.target.value.toLowerCase().trim().split(/\\s+/);for(const li of document.querySelectorAll('#families [data-search]'))li.hidden=!terms.every(t=>li.dataset.search.includes(t));for(const section of document.querySelectorAll('#families section'))section.hidden=![...section.querySelectorAll('li')].some(li=>!li.hidden);});";
const hubSchema={'@context':'https://schema.org','@type':'CollectionPage',name:'Conventional Reel Line Capacity Guides',url:registry.siteBaseUrl+'/conventional-reels',mainEntity:{'@type':'ItemList',itemListElement:entries.map((x,i)=>({'@type':'ListItem',position:i+1,url:registry.siteBaseUrl+x.page.path,name:x.reel.brand+' '+x.reel.model+' '+x.reel.size_label}))}};
const hub=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Conventional Reel Line Capacity Guides | ReelCalc</title><meta name="description" content="Exact-model conventional reel guides for PENN, Shimano, Okuma and Daiwa. Compare published capacities and plan braid backing, mono topshots or a full spool."><link rel="canonical" href="https://www.reelcalc.com/conventional-reels"><style>${hubStyle}</style><script type="application/ld+json">${JSON.stringify(hubSchema).replaceAll('<','\\u003c')}</script></head><body><main>${hubBody}</main><script>${hubScript}</script></body></html>`;
save('generated/conventional-reels.html',hub.replaceAll(registry.assetBaseUrl+'/','/'));
const scopedHubStyle=hubStyle.replace(/(^|})([^@{}][^{}]*)\{/g,(_,prefix,selectors)=>prefix+selectors.split(',').map(s=>s.trim()==='body'?'#rc-conventional-hub':'#rc-conventional-hub '+s.trim()).join(',')+'{').replace('@media(max-width:650px){ul{','@media(max-width:650px){#rc-conventional-hub ul{');
save(`${output}/conventional-hub-block.html`,`<style>${scopedHubStyle}</style><div id="rc-conventional-hub">${hubBody}</div><script type="application/ld+json">${JSON.stringify(hubSchema).replaceAll('<','\\u003c')}</script><script>${hubScript}</script>`);
save(`${output}/review.html`,`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ReelCalc conventional expansion review</title><style>${hubStyle}</style></head><body><h1>Conventional Expansion: Local Review</h1><p>${matrix.length-1} new guides and one updated Saltiga guide. Nothing is published. The draft CSV must wait until supporting files are approved and deployed.</p><p><a href="/?reel=${saltiga.id}">Updated Setup Wizard</a> · <a href="/conventional-reels">Conventional reel hub</a></p><p><a href="/${output}/catalog-and-page-checks.json">Sources and page checks</a> · <a href="/${research}/line-coverage.json">Existing line coverage</a></p>${hubBody.replace('<h1>Conventional Reel Line Capacity Guides</h1>','')}<script>${hubScript}</script></body></html>`.replaceAll(registry.assetBaseUrl+'/','/'));
console.log(JSON.stringify({newReels:matrix.length-1,totalConventional:catalog.length,held:held.length,formulasChanged:false,productionDeployed:false}));
