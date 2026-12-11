import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import * as html from '../line-page-publishing/node_modules/parse5/dist/index.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const dir='research/next-batch-2026-12-10';
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const write=(p,v)=>fs.writeFileSync(path.join(root,p),JSON.stringify(v,null,2)+'\n');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const approved=JSON.parse(fs.readFileSync('C:/Users/Tyler/Documents/reelcalc WIZARD/outputs/next-batch-plan-2026-12-10/ReelCalc-Next-Batch-Plan.json','utf8')).reels;
const round=(v,n=2)=>Number(v.toFixed(n));
const all=(n,p)=>[...(p(n)?[n]:[]),...(n.childNodes||[]).flatMap(c=>all(c,p))];
const source=url=>read(`${dir}/reels-sources/${sha(url.split('#')[0]).slice(0,16)}.json`);
const rows=[];
for(const p of approved){
  const c=structuredClone(p),s=p.sources[0],jdm=p.market.startsWith('Japan');
  let image,scope='exact_model',imageSource=s,specs={},rawTable,features=[];
  if(p.name.startsWith("Lew's")){
    const dom=html.parse(fs.readFileSync(path.join(root,source(s).file),'utf8'));
    const attr=all(dom,n=>n.attrs?.some(a=>a.value.includes('ItemGearRatio')))[0].attrs.find(a=>a.value.includes('ItemGearRatio'));
    const product=JSON.parse(attr.value).Product.Children.find(x=>x.Code===p.sku);
    assert(product);
    rawTable=product.Attributes.filter(a=>a.IsSpecification);
    const get=k=>rawTable.find(a=>a.AttributeName===k)?.Values?.[0];
    specs={gearRatio:get('ItemGearRatio'),retrieveIn:Number(get('ItemRecoveryPerTurnIn')),weightOz:Number(get('ItemWeightOz')),maxDragLb:Number(get('ItemMaxDragLbs')),bearings:get('ItemReelBearings')||'6+1',hand:'Reversible'};
    image=new URL(product.DefaultImageUrl,s).href;
    const sizedImage=new URL(image);sizedImage.searchParams.set('width','1000');image=sizedImage.href;
    features=product.Features;
  }else if(p.name.startsWith('PENN')){
    const e=source(s),table=e.tables[0],row=table.find(x=>x[0]===p.sku);assert(row);
    rawTable={header:table[0],row};
    specs={gearRatio:row[2],hand:row[3],maxDragLb:parseFloat(row[4]),bearings:row[5]+' total',weightOz:null,retrieveIn:null};
    const v=new URL(s).searchParams.get('variant'),media=e.jsonScripts.find(x=>x[v])?.[v];assert(media['Model #']===p.sku);
    const first=media.images.split(',')[0].trim().replace(/\.jpg$/,'');
    const im=e.images.find(i=>i.src?.includes(first));assert(im);
    const u=new URL(im.src,s);u.searchParams.set('width','1000');image=u.href;
    features=p.sku.startsWith('FTH')?['Full Metal Body and Right Sideplate','HT-100 drag','TiN-coated levelwind']:['Full Metal Body','HT-100 drag'];
  }else if(p.name.startsWith('Quantum')){
    specs={gearRatio:'7.0:1',retrieveIn:29,weightOz:7.5,maxDragLb:18,bearings:'8+1',hand:p.sku==='AT100HPTA'?'Right':'Left'};
    rawTable={page:5,printedPage:2,columns:'MODEL | RETRIEVE | GEAR RATIO | MONO CAP (yd/lb) | BRAID CAP (yd/lb) | MAX DRAG (lb) | IPT | BEARINGS | WEIGHT (oz)',row:[p.sku,specs.hand,'7.0:1','135 / 12','170 / 30','18','29','8 + 1','7.5']};
    image='research/next-batch-2026-12-10/reels-sources/quantum-Im0.jpg';
    scope='representative_family';
    features=['ACS 3.0 cast control',"Flippin' Switch"];
  }else if(p.name.startsWith('Daiwa')){
    const e=source(s),table=e.tables.find(t=>t.some(r=>r.includes(p.sku))),row=table?.find(r=>r.includes(p.sku));assert(row);
    rawTable={header:table[0],row};
    specs={gearRatio:row[3]+':1',weightG:Number(row[1]),retrieveCm:Number(row[2]),maxDragKg:Number(row[8]),bearings:row[7],hand:'Reversible',handleMm:Number(row[6])};
    const label=p.name.split(' ').at(-1);
    image=e.images.find(i=>i.src?.includes(p.sku+'.jpg'))?.src||e.images.find(i=>i.src?.includes(label+'.jpg'))?.src;
    features=p.name.includes('Presso')?['ZAION monocoque body','ATD']:p.name.includes(' X ')?['ATD TYPE-L','AIRDRIVE ROTOR']:['AIRDRIVE DESIGN','ATD TYPE-L'];
  }else if(jdm){
    const e=source(s),table=e.tables[0],row=table.find(r=>r.includes(p.sku));assert(row);
    rawTable={header:table[0],row};
    const ipt=table[0].findIndex(h=>h.includes('cm/')),bb=table[0].findIndex(h=>h.includes('BB/'));
    specs={gearRatio:row[1]+':1',weightG:Number(row[4]),retrieveCm:Number(row[ipt]),maxDragKg:Number(row[3]),bearings:row[bb],hand:'Reversible',handleMm:Number(row[ipt+1]),jan:row.at(-1)};
    image=e.images.find(i=>i.src?.includes('/Product/PRD_')&&i.src?.includes('_main.jpg/'))?.src;
    scope='representative_family';
    features=p.name.includes('Cardiff')?['MGL Rotor']:p.name.includes('Soare XR')?['MGL Rotor','High Response Drag']:['Anti-Twist Fin','High Response Drag'];
  }else{
    const primary=source(s),uk=p.sources.find(x=>x.includes('en-GB')),e=uk?source(uk):primary;
    const table=e.tables.find(t=>t.some(r=>r.includes(p.sku))),row=table?.find(r=>r.includes(p.sku));assert(row);
    rawTable={header:table[0],row,source:e.url};
    if(uk)specs={gearRatio:row[1]+':1',maxDragLb:Number(row[3]),weightOz:Number(row[5]),retrieveIn:Number(row[10]),bearings:row[12],hand:'Reversible',handleMm:Number(row[11])};
    else specs={gearRatio:row[1]+':1',maxDragLb:Number(row[2]),weightOz:Number(row[3]),retrieveIn:Number(row[5]),bearings:row[6],hand:'Reversible'};
    const shop=p.sources.find(x=>x.includes('fishshop'));
    if(shop){const e=source(shop);image=e.images.find(i=>i.alt==='primary image of sku '+p.sku)?.src;image=new URL(image,shop).href;const u=new URL(image);u.searchParams.set('width','1000');image=u.href;imageSource=shop;}
    else {image=primary.images.find(i=>i.src?.includes('/Product/PRD_')&&i.src?.includes('_main.jpg/'))?.src;}
    features=p.sku==='SRG14SWBFCXGA'?['Optimized light-line drag curve']:p.sku==='ULT5500XTD'?['Super Slow Oscillation']:p.sku==='ULT14000XSE'?['Super Slow 5 oscillation']:['Super Slow 5 oscillation'];
  }
  if(specs.weightG)specs.weightOz=round(specs.weightG/28.349523125,2);
  if(specs.retrieveCm)specs.retrieveIn=round(specs.retrieveCm/2.54,2);
  if(specs.maxDragKg)specs.maxDragLb=round(specs.maxDragKg*2.2046226218,2);
  assert(image&&specs.gearRatio&&specs.bearings,JSON.stringify({sku:p.sku,image,specs}));
  const imageFile=`assets/reel-products/next-batch-2026-12-10/${p.sku.toLowerCase()}.${/\.png(?:\?|$)/.test(image)?'png':'jpg'}`;
  fs.mkdirSync(path.dirname(path.join(root,imageFile)),{recursive:true});
  let bytes;
  if(image.startsWith('research/'))bytes=fs.readFileSync(path.join(root,image));
  else {
    const res=await fetch(image,{headers:{Referer:imageSource,'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(25000)});assert(res.ok,p.sku+' image HTTP '+res.status);
    assert(res.headers.get('content-type')?.startsWith('image/'));bytes=Buffer.from(await res.arrayBuffer());
  }
  fs.writeFileSync(path.join(root,imageFile),bytes);
  c.specs=specs;c.rawSpecEvidence=rawTable;c.featureNames=features;
  c.image={file:imageFile,originalUrl:image.startsWith('research/')?s:image,sourcePage:imageSource,scope,sha256:sha(bytes),caption:scope==='representative_family'?'Manufacturer photograph of this reel family; size or handle side may differ.':'Manufacturer photograph of the exact model.'};
  c.evidenceSnapshots=p.sources.map(u=>{const file=read(dir+'/reels-source-index.json').find(x=>x.url===u.split('#')[0]);assert(file?.status==='retrieved');return file;});
  rows.push(c);
  console.log(JSON.stringify({sku:p.sku,specs,imageFile,bytes:bytes.length}));
}
assert.equal(rows.length,30);
write(dir+'/reels-enriched.json',rows);
write(dir+'/reels-approved-plan.json',approved);
