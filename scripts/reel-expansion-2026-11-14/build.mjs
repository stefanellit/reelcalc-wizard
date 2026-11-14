import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {generateReelPage} from '../generate-reel-page.mjs';
import {renderSquarespaceBlock} from '../reel-pages/render.mjs';
import {normalizeReel} from '../reel-pages/lookup.mjs';
import {braidFaqAdvice} from '../reel-pages/braid-faq.mjs';
import {ensureAmazonReelOffer} from '../reel-pages/affiliates.mjs';
import {headers,importDescription,escape,all,attr,remove} from '../product-expansion-2026-10/build-pages.mjs';
import * as html from '../line-page-publishing/node_modules/parse5/dist/index.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const dir='research/reel-expansion-2026-11-14',out='outputs/reel-expansion-2026-11-14';
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const save=(p,v)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,v)};
const write=(p,v)=>save(p,JSON.stringify(v,null,2)+'\n');
const git=p=>JSON.parse(execFileSync('git',['show','c2177cdc2af43084ee637965581b222fc1656fab:'+p],{cwd:root,maxBuffer:64e6,encoding:'utf8'}));
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const slug=v=>String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const norm=v=>slug(v).replaceAll('-','');
const round=(n,d=1)=>Number(Number(n).toFixed(d));
const ss={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'js/calculator-core.js'),'utf8'),ss);
const core=ss.window.ReelCalcCore,registry=git('data/reel-pages.json'),reels=git('data/reels.json'),lines=git('data/lines.json');
const aff=git('data/reel-affiliates.json'),emb=git('data/reel-page-embeds.json'),ev=git('data/reel-diameter-evidence.json');
const ready=[],held=[],conventional=[],pages=[],anchors=[],images=read(dir+'/images.json');
const files=fs.readdirSync(path.join(root,dir)).filter(f=>f.endsWith('.json')&&!['pending-pages.json','diameters.json','images.json'].includes(f));
const marks=new Set(Object.keys(emb.pages));const map=new Map();
for(const file of files){const a=read(dir+'/'+file);for(const c of a.records||a){c.file=file;map.set(c.code+'|'+c.brand,c);}}

function variant(c){
  if(/MAX5SXMIQ/.test(c.code))return c.hand+' Hand';
  if(c.code==='SAGLD80-2SPD')return '80-2SPD';
  let label=String(c.variant||c.model||c.code).trim();
  for(const prefix of [c.brand,c.family])if(label.toLowerCase().startsWith(prefix.toLowerCase()))label=label.slice(prefix.length).trim();
  if(c.family==='Alphas SV TW 800')return c.model.replace(/^Alphas SV TW /,'');
  if(c.family==='Outrax')return String(c.sizeClass);
  return label.replace(/^[-: ]+/,'').replace(/^\(([^()]+)\)$/,'$1').trim()||c.code;
}
function range(p,c,spin,off){
  if(off)return ['80-130 lb braid','60-80 lb mono'];
  if(!spin)return /bfs|bait finesse/i.test(c.family+' '+c.useCase)?['6-12 lb braid','4-8 lb mono/fluoro']:
    p>=300?['40-65 lb braid','15-25 lb mono/fluoro']:['30-50 lb braid','10-17 lb mono/fluoro'];
  const size=p<100?p*100:p;
  return size<=1000?['4-8 lb braid','2-6 lb mono/fluoro']:size<=2000?['6-12 lb braid','4-8 lb mono/fluoro']:size<=3000?['10-20 lb braid','6-12 lb mono/fluoro']:size<=4000?['15-30 lb braid','8-15 lb mono/fluoro']:size<=5000?['20-40 lb braid','12-20 lb mono/fluoro']:size<=6500?['30-50 lb braid','15-25 lb mono/fluoro']:size<=8500?['40-65 lb braid','20-30 lb mono/fluoro']:['50-80 lb braid','25-40 lb mono/fluoro'];
}
function diaRows(c){
  return (c.diameter||[]).map(x=>{
    const miq=c.code.startsWith('MAX5SXMIQ');
    const rawPairs=String(c.sourceSpecs?.[x.material+'MetersPerMm']||'').split(/\s+/).map(p=>p.split('/').map(Number));
    const fromPair=(c.diameterMeters||[]).find(p=>p.mm===x.mm&&p.material===x.material)?.meters||c.sourceMeasurements?.[x.material+'MmM']?.find(([mm])=>mm===x.mm)?.[1]||rawPairs.find(([m,mm])=>mm===x.mm&&Math.abs(m/.9144-x.yards)<.02)?.[0];
    const unit=miq||x.meters||x.metres||x.unit==='m'||fromPair?'m':'yd';
    const length=unit==='yd'?x.yards:miq?Math.round(x.yards*.9144):fromPair||x.meters||x.metres||x.length;
    const source=x.source||x.sourceUrl||c.diameterSource||(miq?'https://abugarcia-fishing.com.au/product/max-sx-miq-lp-reel/':c.additionalSource||c.specSources?.at(-1)||c.source);
    assert(['mono','braid'].includes(x.material)&&x.mm>0&&length>0,c.code+' invalid diameter');
    return {material:x.material,mm:x.mm,length,unit,source};
  });
}
for(const c of map.values()){
  const code=c.code,name=c.brand+' '+c.family,off=code==='SAGLD80-2SPD',spin=/spinning/i.test(c.type),miq=code.startsWith('MAX5SXMIQ');
  if(c.family==='Outrax'&&/Sand Green/.test(c.model)){held.push({code,reason:'Color-only variant; included on the guide for the same size.'});continue;}
  const splitRating=s=>Array.from(String(s||'').matchAll(/([\d.]+)\s*-\s*([\d.]+)(?:\s*~\s*([\d.]+))?/g),m=>[Number(m[1]),Number(m[3]||m[2]),Number(m[2])]);
  const nativeMono=splitRating(c.sourceMeasurements?.nylonLbM);
  if(nativeMono.length)c.monoLbMeters=nativeMono;
  const jpe=splitRating(c.sourceMeasurements?.peNoM);
  if(jpe.length)c.peNoMeters=jpe;
  if(['SORF-5.2-1.0-CP','SORR-5.2-1.0-CP'].includes(code)){held.push({code,reason:'No verified braid anchor; existing Wizard produces a 1000-yard retail suggestion for this small reel.'});continue;}
  const family=off?'Saltiga LD':c.family==='Alphas SV TW 800'?'Alphas SV TW':c.family,label=variant(c),title=c.brand+' '+family+' '+label;
  let s=slug(title);
  const existing=reels.find(r=>norm(r.brand)===norm(c.brand)&&([r.sku,r.manufacturer_sku].filter(Boolean).some(x=>[code,c.sku].filter(Boolean).some(y=>norm(x)===norm(y)))||norm(r.model+' '+r.size_label)===norm(family+' '+label)));
  if(existing||marks.has(s)){held.push({code,reason:'Existing record or page: '+(existing?.id||s)});continue;}
  const id=slug(title+' '+code),source=c.source,pairs=(c.mono?.length?c.mono:c.braid)||[],onlyMm=!pairs.length&&diaRows(c).length>0,material=c.mono?.length?'mono':onlyMm?diaRows(c)[0].material:'braid';
  if((!pairs.length&&!onlyMm)||!images[code]||!source){held.push({code,reason:'No verified strength or diameter capacity, image, or source'});continue;}
  for(const list of [c.mono,c.braid])for(const [lb,yd] of list||[])assert(lb>0&&yd>0,code+' bad capacity');
  const options=pairs.map(([lb,yards])=>{const d=core.assumedRatingDiameter(material,lb);return {lb,yards,diameter_in:d,spool_space:round(yards*d*d,6),raw:lb+'-'+yards};});
  const dx=onlyMm?diaRows(c).filter(x=>x.material===material)[0]:null;
  const a=onlyMm?{lb:null,yards:dx.unit==='m'?dx.length/.9144:dx.length,diameter_in:dx.mm/25.4}:options[Math.floor(options.length/2)];
  if(onlyMm)a.spool_space=round(a.yards*a.diameter_in**2,6);
  const use=String(c.useCase||'').replace(/[. ]+$/,'');assert(use,code+' missing use');
  const size=Number(c.sizeClass)||Number(label.match(/\d{3,5}/)?.[0])||(spin?Number(label.match(/\d+/)?.[0]):150);
  assert(size>0,code+' missing size');
  const recSize=spin&&c.brand==='13 Fishing'&&size<10?size*1000:spin&&c.brand==="Lew's"&&size<500?size*10:spin&&size<100?size*100:size;
  let [br,mr]=range(recSize,c,spin,off);
  if(c.sizeClass==='BFS'){br='6-10 lb braid';mr='4-8 lb mono/fluoro';}
  if(/Alphas SV TW|Zillion 10/.test(c.family)){br='20-40 lb braid';mr='10-16 lb mono/fluoro';}
  if(c.family==='Zenon CX'||(c.family==='Zenon'&&/1000S|2000S/.test(code))){br='6-12 lb braid';mr='3-6 lb mono/fluoro';}
  const note=list=>(list||[]).map(([lb,yd])=>lb+'-'+round(yd,2)).join(', ');
  const r={id,brand:c.brand,model:family,sku:code,size_label:label,size_class:String(size),recommendation_size_class:size,reel_type:off?'saltwater_conventional':spin?'Spinning reel':/round/i.test(c.type)?'round_baitcast':'low_profile_baitcast',
    ...(!spin&&!off?{baitcaster_class:size>=300?'power':'standard'}:{}),retrieve_hand:c.hand||'',capacity_yards:a.yards,rated_line_lb:a.lb,rated_line_diameter_in:a.diameter_in,spool_space:a.spool_space,capacity_options:options,capacity_note:material==='mono'?note(c.mono):'Braid reference: '+note(c.braid),braid_capacity_note:note(c.braid),...(material==='braid'?{capacity_reference_type:'braid'}:{}),
    capacity_status:'ready',capacity_data_source:'Exact-model manufacturer specifications',source_url:source,source_file:dir+'/'+c.file,data_warnings:[],gear_ratio:c.ratio,max_drag_lb:c.dragLb,weight_oz:c.weightOz,line_retrieve_in:off?null:c.ipt,bearings:c.bearings||'Not confirmed in the cited specifications',reelcalc_recommended_braid:br,reelcalc_recommended_mono_fluoro:mr,reelcalc_use_case:use,notes:c.notes,search_text:[title,code,c.sku,use].filter(Boolean).join(' ').toLowerCase(),spec_date_checked:'2026-11-14',manufacturer_sku:c.sku||code};
  if(off)r.retrieve_by_gear={high:48.6,low:21.6};
  r.recommendation_size_class=recSize;
  if(onlyMm){r.reference_from_printed_diameter=true;r.capacity_note=diaRows(c).map(x=>x.mm+' mm / '+x.length+' '+x.unit).join('; ');}
  r.published_capacity_ratings=['mono','braid'].flatMap(mat=>(c[mat]||[]).map(([lb,yd])=>({material:mat,strengthLb:lb,length:yd,unit:'yd',sourceUrl:source}))).concat(diaRows(c).map(x=>({material:x.material,diameterMm:x.mm,length:x.length,unit:x.unit,sourceUrl:x.source})));
  const corroboration=c.brand==='Tsunami'?(String(c.notes).match(/https?:\/\/[^\s]+/g)||[]).map(u=>u.replace(/[).,;]+$/,'')):[];
  r.spec_verification_sources=[...new Set([source,c.productUrl,c.catalogSource,c.additionalSource,...(c.specSources||[]),...diaRows(c).map(x=>x.source),...corroboration].filter(Boolean))];
  if(c.sizeClass==='BFS')r.baitcaster_class='bait_finesse';
  const cap=[];
  for(const mat of ['mono','braid'])for(const [lb,yards] of c[mat]||[])cap.push({type:mat==='mono'?'Monofilament':'Braid',ratingLabel:lb+' lb',capacityLabel:round(yards,1)+' yards'});
  for(const [lb,m] of c.monoLbMeters||[]){const match=cap.find(x=>x.type==='Monofilament'&&x.ratingLabel===lb+' lb');if(match)match.capacityLabel=m+' m (about '+Math.round(m/.9144)+' yd)';}
  for(const [pe,m] of c.peNoMeters||[])cap.push({type:'PE braid',ratingLabel:'PE '+pe,capacityLabel:m+' m'});
  for(const [key,type] of [['recommendedPeNoM','PE braid (recommended fill)'],['maximumPeNoM','PE braid (spool limit)'],['fluoroLbM','Fluorocarbon']])for(const [num,m] of splitRating(c.sourceMeasurements?.[key]))cap.push({type,ratingLabel:key==='fluoroLbM'?num+' lb':'PE '+num,capacityLabel:m+' m'});
  for(const [lb,yards] of c.fluoro||[])cap.push({type:'Fluorocarbon',ratingLabel:lb+' lb',capacityLabel:yards+' yards'});
  for(const [lb,max,min] of nativeMono.filter(([lb,max,min])=>max!==min)){const row=cap.find(x=>x.type==='Monofilament'&&x.ratingLabel===lb+' lb');if(row)row.capacityLabel=min+' to '+max+' m';}
  for(const x of diaRows(c)){
    const aid='diam-'+hash([id,x.material,x.mm,x.length,x.unit].join('|')).slice(0,24),original={diameter:{value:x.mm,unit:'mm'},capacity:{value:x.length,unit:x.unit}},meters=x.unit==='m'?x.length:x.length*.9144;
    const raw={anchor_id:aid,reel_id:id,material:x.material,original,normalized:{diameter_mm:x.mm,diameter_in:x.mm/25.4,capacity_meters:meters,capacity_yards:meters/.9144},source_type:'manufacturer_product_specifications',source_url:x.source,evidence_file:dir+'/'+c.file,source_sha256:hash(fs.readFileSync(path.join(root,dir,c.file))),date_checked:'2026-11-14',source_model:code,exact_model_verified:true,status:'verified_source',confidence:'high'};
    ev.sources[aid]={reel_id:id,origin:{file:dir+'/diameters.json',pointer:'/'+anchors.length},raw};anchors.push(raw);
    (r.manufacturer_capacity_ratings||=[]).push({id:aid,reel_id:id,material:x.material,original,normalized:{diameter_mm:x.mm,capacity_meters:meters},verification_status:'verified_source',calculation_eligible:true,evidence_file:'data/reel-diameter-evidence.json',source_url:x.source});
    cap.push({type:x.material==='mono'?'Monofilament':'Braid',ratingLabel:x.mm+' mm',capacityLabel:x.length+(x.unit==='m'?' m':' yards')});
  }
  const desc=mat=>(c[mat]||[]).map(([lb,yd])=>lb+' lb / '+round(yd,1)+' yd').join('; ')||diaRows(c).filter(x=>x.material===mat).map(x=>x.mm+' mm / '+x.length+' '+x.unit).join('; ')||(mat==='braid'&&cap.filter(x=>x.type.startsWith('PE braid')).map(x=>x.ratingLabel+' / '+x.capacityLabel+(x.type.includes('(')?' '+x.type.slice(x.type.indexOf('(')):'')).join('; '))||'Not listed in the cited specifications';
  const practical=use.charAt(0).toLowerCase()+use.slice(1);
  const second=pairs[0]?.[0]!==a.lb?pairs[0]:pairs.at(-1);
  const nativeLength=c[material+'LbMeters']?.find(([lb])=>lb===a.lb)?.[1];
  const first=onlyMm?'The '+title+' lists '+dx.length+' '+dx.unit+' of '+dx.mm+' mm '+material+'.':'The '+title+' is rated for '+(nativeLength?nativeLength+' m (about '+Math.round(a.yards)+' yards)':round(a.yards,1)+' yards')+' of '+a.lb+' lb '+material+'.';
  if(nativeLength)r.published_capacity_ratings=r.published_capacity_ratings.map(p=>{const m=c[p.material+'LbMeters']?.find(([lb])=>lb===p.strengthLb)?.[1];return m?{...p,length:m,unit:'m'}:p;});
  const anchorInfo=r.manufacturer_capacity_ratings?.length?'The millimeter rows give a thickness as well as a length. ReelCalc uses a verified rating for the same material when one is available.':'These are pound-test ratings. Check the diameter on your line box: two lines of the same strength may fill this spool at different yardages.';
  const specMissing={};for(const f of ['line_retrieve_in','weight_oz','max_drag_lb'])if(!(r[f]>0))specMissing[f]=off&&f==='line_retrieve_in'?'48.6 in high gear; 21.6 in low gear':'Not confirmed for this exact model';
  let intro=first+' '+(spin?'If your usual refill is shorter than that, you can put backing underneath instead of buying a second spool of main line.':'That gives you a reference when deciding how much working line to put on for a day of casting.')+' Use the calculator below for your line.';
  if(miq)intro='The '+label.toLowerCase()+' Max SX MagnetiQ brings in 27 inches of line per turn. Its MiQ casting brake helps control the spool during a cast; it does not change how much line will fit. Start with the capacity for your line below.';
  if(off)intro='Daiwa rates the Saltiga LD80-2SPD for 350 yards of 80 lb mono or 700 yards of 120 lb J-Braid. If you plan to fish a mono top shot, leave room for it before winding on the braid. This guide is for the two-speed lever-drag conventional reel, model SAGLD80-2SPD.';
  let who=off?'High gear picks up slack at 48.6 inches per turn; shift to low gear for leverage at 21.6 inches per turn. Neither figure is a capacity rating.':miq?'For someone learning to cast lures, the MiQ brake and the fighting drag solve different problems. The brake controls the spool on the cast; the star drag lets line out when a fish pulls.':('For '+practical+', start with the line your rod and presentation call for. '+(c.ipt?'This version takes up a listed '+c.ipt+' inches per handle turn at full spool; it picks up less line when the spool is low.':'Match the model code '+code+' before using these capacities; similar family names do not guarantee the same spool.'));
  if(!off&&!miq){
    const neighbors=[...map.values()].filter(n=>n.code!==code&&n.family===c.family&&n.brand===c.brand).sort((n,m)=>Math.abs(Number(n.sizeClass)-size)-Math.abs(Number(m.sizeClass)-size));
    let compare='';
    for(const n of neighbors){
      if(onlyMm){const pt=diaRows(n).find(x=>x.material===dx.material&&x.mm===dx.mm&&x.unit===dx.unit&&x.length!==dx.length);if(pt){compare='With the same '+dx.mm+' mm '+material+', '+variant(n)+' is rated for '+pt.length+' '+pt.unit+' and this '+label+' for '+dx.length+' '+dx.unit+'.';break;}}
      else {const row=n[material]?.find(([strength,yd])=>strength===a.lb&&yd!==a.yards);if(row){compare='At '+a.lb+' lb '+material+', the '+variant(n)+' version holds '+round(row[1],1)+' yards on paper; this '+label+' is rated for '+round(a.yards,1)+'.';break;}}
    }
    if(compare)who=compare+' That difference matters if you want the same line on both reels: budget each refill separately.';
    else if(c.hand&&/left|right/i.test(c.hand)&&!spin&&c.ipt)intro='For '+practical+', this '+c.hand.toLowerCase()+'-hand '+family+' takes up a listed '+c.ipt+' inches per turn at full spool. '+first+' Use the calculator below for a different line or a shorter refill over backing.';
    else if(onlyMm)intro=first+' That rating is about line thickness, not breaking strength. Look for the millimeter figure on your refill and use it to plan a straight fill or a shorter section over backing.';
  }
  if(c.family==='Fierce V Live Liner')who='With live bait, the Live Liner lets a fish take line before you switch to the main drag. Allow for that line-out when deciding how much reserve to carry. The Live Liner is a separate model from the standard Fierce V.';
  if(c.family==='Calcutta Conquest MD'&&c.handleLengthMm)who='This '+c.hand.toLowerCase()+'-hand round reel has a '+c.handleLengthMm+' mm handle. A longer handle changes leverage, not the amount of line the spool holds. Match both the model code and handle version when comparing it with another Conquest MD.';
  if(c.family==='Alphas SV TW 800')who='Daiwa gives a range of fills for each nylon strength, not just a single yardage. The calculator starts from the top of that range. If you prefer less line for casting small lures, use the lower figure in the table.';
  if(c.family==='26 Tatula BF TW')who='Daiwa distinguishes the recommended PE fill for light-lure casting from the maximum that physically fits. Use the recommended row for a bait-finesse setup; the maximum row is not a target to spool to.';
  if(c.family==='Outrax'){const other=[...map.values()].find(n=>n.family===c.family&&n.sizeClass===c.sizeClass&&/Sand Green/.test(n.model));if(other)who='The Powder Blue ('+code+') and Sand Green ('+other.code+') versions of this size have the same published line capacities. Use the same line plan for either finish.';}
  const setup=off?'Pick your working braid and reserve enough room for the mono top shot. Maximum drag is not a recommended fishing setting.':spin?'For a full spool, choose your main line and check its diameter. For a shorter refill, enter the yardage you own and let the backing calculation work out the rest.':'Keep the wraps snug as you wind, especially with braid. A shorter main-line refill over backing is an option, not a requirement.';
  const faq=off?'Daiwa gives two J-Braid references: 120 lb for more reserve or 150 lb when strength is the priority. Choose for the rod, rig and fish; the 80 in the model name is not a braid requirement.':braidFaqAdvice(normalizeReel(r),{braidRange:br}).text;
  const rows=off?[{use:'Braid under a mono top shot',setup:'Size the top shot first and leave room for the connection.'},{use:'Straight mono',setup:'Daiwa rates the spool at 350 yards of 80 lb mono.'}]:[{use:use,setup:br+' with a leader suited to the fishing'},{use:'Straight main line',setup:mr},{use:'A shorter refill',setup:'Main line over optional backing'}];
  const img=images[code],imageUrl=registry.assetBaseUrl+'/'+img.file;
  const spec=miq?'The US listing gives 15 lb maximum drag; Abu Garcia Australia lists 20 lb for the same SKU. The millimeter capacities below come from the Australian table.':off?'Specs below follow Daiwa\'s US product table. Its launch announcement gives 58.4 oz and five CRBB instead of 60 oz and six CRBB. Both sources identify the same model.':('Specifications are for '+code+'. '+(r.retrieve_hand?'Retrieve hand: '+r.retrieve_hand+'. ':'')+'These are published ratings, not a hands-on spool test.');
  const ed={intro,introVariant:'november-2026',introDetailMode:'verified-specifications',introFeatureNames:[],introEvidenceSource:source,introEvidenceKey:code,who,calculatorHeading:family+' '+label,calculatorIntro:'Choose your line to estimate a full spool, or enter a working length to estimate the backing underneath.',setupIntro:setup,setupRows:rows,capacityIntro:anchorInfo,capacityRows:cap,monoText:desc('mono'),braidText:desc('braid'),specsIntro:spec,faqBraid:faq,faqCapacity:second&&second[0]!==a.lb?'The same spool is rated for '+round(second[1],1)+' yards at '+second[0]+' lb '+material+', compared with '+round(a.yards,1)+' yards at '+a.lb+' lb. Pick by line diameter when your brand differs from the reference.':'Use the rated capacity in the table as a starting point. Check the fill level as you wind rather than forcing on the last few yards.',seoTitle:title+' Line Capacity | ReelCalc',metaDescription:'Line capacity and spool setup for the '+title+' ('+code+'). Compare published ratings and estimate main line or optional backing.',sourceLinkLabel:'the exact-model manufacturer specifications'};
  ed.quickAnswer=off?'Use the J-Braid row for a braid fill and the mono row for straight mono. A top shot uses some of that same space; the two published capacities do not add together.':spin?'If you are buying one refill, compare its yardage with the row for the line you use. Backing is optional.':'Start with the strength your rod and lure call for. If you change line brands, compare diameters before assuming the same yardage will fit.';
  const page={reelId:id,path:'/reel-pages/p/'+s,family:slug(c.brand+' '+family),imageUrl,imageAlt:c.imageAlt||name+' product photograph'+(miq||off?'':' (representative family image)'),imageSourcePage:c.imageSource||source,imageOriginalUrl:c.imageUrl,imageMethod:'verified-manufacturer-image',unavailableSpecs:specMissing,verifiedLive:false,editorial:ed};
  if(off)conventional.push(r);else reels.push(r);
  marks.add(s);ready.push({c,r,page,s,off});pages.push(page);
}
for(const {r} of ready){assert(core.isReelReady(r));ensureAmazonReelOffer(aff,r);}
const matrix=[];const checks=[];
for(const {c,r,page,s,off} of ready){
  const result=generateReelPage(r.id,{registry:{...registry,pages:[...registry.pages,page]},reels:[...reels,...conventional],lines,affiliates:aff});
  assert.equal(result.status,'generated',JSON.stringify([c.code,result.problems,result.validation?.failures]));
  const m=result.model,sourceExtra=[...(off?['https://www.thewaterwire.com/releases/2026/11/the-new-weight-class-of-offshore-engineering-daiwas-saltiga-ld80-2spd/']:[]),...r.spec_verification_sources].filter(x=>x!==r.source_url);
  m.recommendation.rows=m.setupRows;
  const doc=html.parseFragment(renderSquarespaceBlock(m,registry.assetBaseUrl));
  const section=k=>all(doc,n=>attr(n,'data-section')===k)[0];
  const append=(n,fragment)=>{for(const e of html.parseFragment(fragment).childNodes){e.parentNode=n;n.childNodes.push(e)}};
  for(const u of new Set(sourceExtra))append(section('specifications').childNodes.find(n=>n.tagName==='div'),'<p><a href="'+escape(u)+'" target="_blank" rel="noopener">Supporting source for these specifications</a></p>');
  if(off){
    remove(section('wizard-cta'));remove(section('related-resources'));
    const mount=all(doc,n=>n.attrs?.some(a=>a.name==='data-reelcalc-calculator'))[0];mount.attrs.push({name:'data-reels-url',value:registry.assetBaseUrl+'/data/conventional-guide-reels.json'});
    const link=all(section('quick-answer'),n=>n.tagName==='a')[0];remove(link.parentNode);
    assert(!html.serialize(doc).includes('?reel='+r.id));m.related=[];
  }
  const block=html.serialize(doc).replace(/^[ \t]+$/gm,'');save('generated/reel-pages/p/'+s+'-squarespace.html',block);
  const entry={reelId:r.id,pageTitle:m.pageTitle,seoTitle:m.seoTitle,metaDescription:m.metaDescription,canonicalPath:page.path,imageUrl:page.imageUrl,imageAlt:page.imageAlt,...Object.fromEntries(['intro','introVariant','introDetailMode','introFeatureNames','introEvidenceSource','introEvidenceKey'].map(k=>[k,m[k]])),related:m.related,sizeGuide:null,calculator:{...m.calculatorDefaults,...(off?{catalog:'conventional'}:{})},content:Object.fromEntries(['who','setupIntro','setupRows','specsIntro','faqBraid','capacityIntro','capacityRows','monoText','braidText','faqCapacity'].map(k=>[k,m[k]]))};
  emb.pages[s]=entry;const row=Object.fromEntries(headers.map(h=>[h,'']));
  Object.assign(row,{'Product Type [Non Editable]':'SERVICE','Product Page':'reel-pages','Product URL':s,Title:m.pageTitle,Description:importDescription(block),SKU:'RC'+hash(r.id).slice(0,18).toUpperCase(),MPN:r.sku,Price:'0','On Sale':'No',Stock:'Unlimited',Tags:'reelcalc-reel-guide',Visible:'No','Hosted Image URLs':page.imageUrl});
  matrix.push(headers.map(h=>row[h]));checks.push({id:r.id,slug:s,code:c.code,checks:result.validation.checks.length,calculator:m.calculatorDefaults,source:c.source});
}
assert(conventional.length===1);assert(ready.filter(x=>x.c.code.startsWith('MAX5SXMIQ')).length===2);assert(new Set(matrix.map(r=>r[7])).size===matrix.length);
emb.version++;write('data/reels.json',reels);write('data/conventional-guide-reels.json',conventional);write('data/reel-affiliates.json',aff);write('data/reel-page-embeds.json',emb);
write(dir+'/pending-pages.json',{status:'Awaiting hidden import; do not register the conventional reel in the spinning or baitcasting comparison lists.',pages});
write(dir+'/diameters.json',anchors);ev.input_manifest.push({key:'reel-expansion-2026-11-14',file:dir+'/diameters.json',sha256:hash(fs.readFileSync(path.join(root,dir,'diameters.json')))});
const coverage={both:0,mono_only:0,braid_only:0,neither:0};for(const r of reels){const m=new Set((r.manufacturer_capacity_ratings||[]).filter(x=>x.calculation_eligible).map(x=>x.material));coverage[m.has('mono')&&m.has('braid')?'both':m.has('mono')?'mono_only':m.has('braid')?'braid_only':'neither']++;}
const ds=reels.flatMap(x=>x.manufacturer_capacity_ratings||[]);Object.assign(ev.summary,{date:'2026-11-14',total_reels:reels.length,reels_with_stored_diameter_evidence:reels.filter(x=>x.manufacturer_capacity_ratings?.length).length,reels_with_eligible_material_ratings:reels.length-coverage.neither,eligible_material_coverage:coverage,stored_evidence_rows:ds.length,eligible_rows:ds.filter(x=>x.calculation_eligible).length,held_rows:ds.filter(x=>!x.calculation_eligible).length});
write('data/reel-diameter-evidence.json',ev);write(out+'/matrix.json',[headers,...matrix]);write(out+'/validation.json',{checks,held});
console.log(JSON.stringify({count:ready.length,anchors:anchors.length,held}));
