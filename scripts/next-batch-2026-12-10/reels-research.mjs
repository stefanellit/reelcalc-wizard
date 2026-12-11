import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import * as html from '../line-page-publishing/node_modules/parse5/dist/index.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const plan=JSON.parse(fs.readFileSync('C:/Users/Tyler/Documents/reelcalc WIZARD/outputs/next-batch-plan-2026-12-10/ReelCalc-Next-Batch-Plan.json','utf8'));
const output=path.join(root,'research/next-batch-2026-12-10/reels-sources');
const all=(n,p)=>[...(p(n)?[n]:[]),...(n.childNodes||[]).flatMap(c=>all(c,p))];
const text=n=>n.nodeName==='#text'?n.value:(n.childNodes||[]).map(text).join(' ').replace(/\s+/g,' ').trim();
const attrs=n=>Object.fromEntries((n.attrs||[]).map(a=>[a.name,a.value]));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync(output,{recursive:true});
const manifest=[];
for(const url of [...new Set(plan.reels.flatMap(r=>r.sources).map(s=>s.split('#')[0]))]){
  const key=sha(url).slice(0,16),file=path.join(output,key+(url.endsWith('.pdf')?'.pdf':'.html'));
  try{
    if(!fs.existsSync(file)){
      const res=await fetch(url,{signal:AbortSignal.timeout(25000)});
      if(!res.ok)throw new Error('HTTP '+res.status);
      fs.writeFileSync(file,Buffer.from(await res.arrayBuffer()));
    }
    const bytes=fs.readFileSync(file),entry={url,file:path.relative(root,file).replaceAll('\\','/'),sha256:sha(bytes),dateChecked:'2026-12-10'};
    if(!url.endsWith('.pdf')){
      const doc=html.parse(bytes.toString('utf8'));
      entry.tables=all(doc,n=>n.tagName==='table').map(n=>all(n,c=>c.tagName==='tr').map(r=>all(r,c=>['th','td'].includes(c.tagName)).map(text)));
      entry.images=all(doc,n=>n.tagName==='img').map(attrs);
      entry.meta=all(doc,n=>n.tagName==='meta').map(attrs).filter(x=>/image|description|title/.test(x.property||x.name||''));
      entry.jsonScripts=all(doc,n=>n.tagName==='script'&&/json/.test(attrs(n).type||'')).map(n=>text(n)).map(t=>{try{return JSON.parse(t)}catch{return t}});
      fs.writeFileSync(path.join(output,key+'.json'),JSON.stringify(entry,null,2)+'\n');
    }
    manifest.push({url,file:entry.file,sha256:entry.sha256,status:'retrieved'});
    console.log(JSON.stringify({url,key,tables:entry.tables,meta:entry.meta,images:entry.images?.slice(0,8)}));
  }catch(error){manifest.push({url,status:'unavailable',error:error.message});console.log(JSON.stringify({url,error:error.message}));}
}
fs.writeFileSync(path.join(root,'research/next-batch-2026-12-10/reels-source-index.json'),JSON.stringify(manifest,null,2)+'\n');
