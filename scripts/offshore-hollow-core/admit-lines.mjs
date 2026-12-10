import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root,directory,output,json,read,write,hash} from './common.mjs';

const original=json(output+'/originals/data/lines.json');
const current=json('data/lines.json');
assert.deepEqual(current.slice(0,original.length),original,'Never rewrite existing line records');
const additions=json(directory+'/verified-cortland-c16.json').rows.map(row=>{
  const result={...row,calibration_eligible:false};
  delete result.reference_calibration_eligible;
  return result;
});
const holds=[],evidence=[];
function roundOverlap(inch,mm){
  const precision=value=>10**(-(String(value).split('.')[1]||'').length);
  const inHalf=precision(inch)/2,mmHalf=precision(mm)/2;
  return Math.max((Number(inch)-inHalf)*25.4,Number(mm)-mmHalf)<=Math.min((Number(inch)+inHalf)*25.4,Number(mm)+mmHalf)+1e-12;
}
function admit(row){
  assert(row.dia_in>0&&row.dia_mm>0&&row.lb>0);
  const printed=row.published_diameter;
  assert(printed.inches||printed.millimeters,'A numeric manufacturer diameter is required');
  if(printed.inches) assert.equal(row.dia_in,Number(printed.inches));
  else assert.equal(row.dia_in,Number(printed.millimeters)/25.4);
  if(printed.millimeters) assert.equal(row.dia_mm,Number(printed.millimeters));
  else assert.equal(row.dia_mm,Number(printed.inches)*25.4);
  if(printed.inches&&printed.millimeters) assert(roundOverlap(printed.inches,printed.millimeters),'Printed unit pair needs review: '+row.id);
  assert(row.retail_packages.length>0&&row.retail_packages.every(p=>p.yards>0&&p.source_url&&p.sku));
  row.spool_sizes_yd=[...new Set(row.retail_packages.map(p=>p.yards))].sort((a,b)=>a-b);
  additions.push({...row,type:'Braid',role:'mainline',construction:'hollow-core',
    diameter_basis:printed.inches&&printed.millimeters?'published-pair':printed.inches?'published-inches':'published-mm',
    diameter_source:'manufacturer',recommendation_eligible:false,calibration_eligible:false,retail_spools_verified:true});
}
const aFile=directory+'/assigned/seaguar-tufline.json';
if(fs.existsSync(path.join(root,aFile))){
  const report=json(aFile);
  evidence.push({file:aFile,sha256:hash(read(aFile))});
  holds.push(...report.held_rows);
  for(const row of report.rows){
    assert.equal(row.status,'admitted');
    admit({id:row.id,brand:row.brand,model:row.model,lb:row.lb,dia_in:row.dia_in,dia_mm:row.dia_mm,
      published_diameter:row.published_diameter,strands:row.strands,source_scope_label:row.source_scope_label,
      source_note:row.source_note,search_text:[row.brand,row.model,'hollow core',row.lb+' lb',...row.color_scope].join(' '),
      product_source_url:row.source_urls[0],diameter_source_url:row.source_urls[0],product_image_url:row.image_manufacturer_url,
      evidence_review:{file:aFile,row_id:row.id},
      retail_packages:row.retail_packages.map(p=>({yards:p.yards,color:p.color,sku:p.sku,variant_id:p.variant_id,
        source_url:p.source_url,published_length:p.length_printed}))});
  }
}
const cFile=directory+'/assigned/diamond-additional.json';
if(fs.existsSync(path.join(root,cFile))){
  const report=json(cFile);
  evidence.push({file:cFile,sha256:hash(read(cFile))});
  holds.push(...report.held_rows,...report.held_scopes);
  const identities={
    'Diamond Fishing Products':['Diamond','Generation 3 Hollow Core','diamond-generation-3-hollow-core-braid',16],
    'Berkley':['Berkley','ProSpec Chrome Premium Hollow Braid','berkley-prospec-chrome-premium-hollow-braid',null],
    'Jerry Brown / JB Line One':['Jerry Brown','Line One Hollow','jerry-brown-line-one-hollow-braid',null],
    'Tasline':['Tasline','X12 Hollow Elite Braid','tasline-x12-hollow-elite-braid',12]
  };
  for(const row of report.admitted_rows){
    assert.equal(row.status,'admitted');
    const [brand,model,prefix,strands]=identities[row.brand];
    const d=row.diameter;
    const printed={inches:d.dia_in_printed,millimeters:d.dia_mm_printed};
    const diameterSource=report.sources.find(s=>s.id===d.source_id);
    assert(diameterSource?.requested_url,'Missing diameter source: '+row.row_id);
    admit({id:prefix+'-'+row.lb,brand,model,lb:row.lb,dia_in:d.dia_in??d.dia_mm/25.4,dia_mm:d.dia_mm??d.dia_in*25.4,
      published_diameter:printed,...(strands?{strands}:{}),
      ...(!printed.inches||!printed.millimeters?{diameter_unit_conversion:{source_unit:printed.inches?'in':'mm',
        derived_unit:printed.inches?'mm':'in',factor:printed.inches?25.4:1/25.4,note:'Exact unit conversion for runtime; not an additional published specification.'}}:{}),
      source_scope_label:(row.colors.length?row.colors.join(', '):'Manufacturer-listed packages')+'; hollow-core',
      source_note:[...row.scope_notes,'Manufacturer numeric diameter, not independently measured. Printed units and exact package evidence retained; no PE conversion. Listed packages do not guarantee stock.'].join(' '),
      ...(brand==='Tasline'?{manufacturer_use_note:'Tasline does not recommend X12 Hollow for spinning reels because of its flatter profile.'}:{}),
      ...(brand==='Berkley'?{construction_note:'Manufacturer describes 12- or 16-carrier construction without a verified strength-by-strength mapping; no exact carrier count assigned.'}:{}),
      search_text:[brand,model,'hollow core',row.lb+' lb',...row.colors].join(' '),
      product_source_url:row.manufacturer_url,diameter_source_url:diameterSource.requested_url,
      product_image_url:row.manufacturer_image_url,evidence_review:{file:cFile,row_id:row.row_id},
      retail_packages:row.retail_packages.map(p=>{
        assert.equal(p.lb,row.lb);assert(['yd','m'].includes(p.length_unit));
        return {yards:p.length_unit==='m'?p.length_value/0.9144:p.length_value,
          ...(p.length_unit==='m'?{meters:p.length_value}:{}),color:p.color_printed,sku:p.sku,variant_id:p.variant_id,
          source_url:p.url,published_length:p.length_printed,source_length_unit:p.length_unit,
          ...(brand==='Jerry Brown'&&String(p.variant_id)==='52937805726018'?{
            manufacturer_package_note:'Manufacturer .json and .js both identify 200 lb / White / 5000 yards, but print SKU 200-500-W-HOL. Both original values retained; do not infer 500 yards from the SKU.'}: {})};
      })});
  }
}
const bFile=directory+'/assigned/cortland-fins.json';
if(fs.existsSync(path.join(root,bFile))){
  const report=json(bFile);
  evidence.push({file:bFile,sha256:hash(read(bFile))});
  holds.push(...report.held_rows);
  for(const row of report.admitted_rows){
    assert.equal(row.status,'admitted');
    const model=row.brand==='Cortland'?'C12 Super Braid':'Hollow Core';
    const id=row.brand==='Cortland'?`cortland-c12-super-braid-braid-${row.lb}`:`fins-hollow-core-braid-${row.lb}`;
    admit({id,brand:row.brand,model,lb:row.lb,dia_in:row.diameter.dia_in,dia_mm:row.diameter.dia_mm,
      published_diameter:{inches:row.diameter.inch_printed,millimeters:row.diameter.mm_printed},strands:row.carriers,
      source_scope_label:row.brand==='Cortland'?'White; hollow-core':'Yellow, White or Metered; hollow-core',
      source_note:'Verified 2026-12-10 from manufacturer diameter evidence and exact retail variants. Both printed units are retained; calculations use published inches. Not independently measured. Spool lengths identify listed packages, not guaranteed stock. No PE diameter inferred.',
      search_text:[row.brand,model,'hollow core',row.lb+' lb',...row.color_scope].join(' '),
      product_source_url:row.manufacturer_product_url,diameter_source_url:row.diameter_evidence[0].source_url,
      product_image_url:row.manufacturer_image_url,
      evidence_review:{file:bFile,row_id:row.row_id},
      retail_packages:row.retail_packages.map(p=>{
        assert.equal(p.length_unit,'yd');assert.equal(p.lb,row.lb);
        return {yards:p.length_value,color:p.color_printed,sku:p.sku,variant_id:p.variant_id,source_url:p.retail_variant_url,
          published_length:p.length_printed};
      })});
  }
}
assert.equal(new Set(additions.map(row=>row.id)).size,additions.length,'Duplicate admitted IDs');
for(const row of additions){
  assert(!original.some(old=>old.id===row.id || [old.brand,old.model,old.type,old.lb].join('|')===[row.brand,row.model,row.type,row.lb].join('|')),'Duplicate existing product');
}
write(output+'/candidate-lines.json',additions);
write(directory+'/admission-manifest.json',{date:'2026-12-10',productionApproved:false,evidence,
  baselineCount:original.length,addedRecords:additions.length,packageVariants:additions.reduce((n,row)=>n+row.retail_packages.length,0),
  families:[...new Set(additions.map(row=>row.brand+' '+row.model))],holds,ids:additions.map(row=>row.id),
  catalogSha256:hash(JSON.stringify([...original,...additions]))});
if(process.argv.includes('--apply'))write('data/lines.json',[...original,...additions]);
console.log(`${additions.length} verified records in ${new Set(additions.map(r=>r.brand+' '+r.model)).size} families; ${process.argv.includes('--apply')?'isolated catalog updated':'draft only'}.`);
