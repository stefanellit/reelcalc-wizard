import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {root,output,write,json} from './common.mjs';
const checkout=path.join(root,output,'baseline-checkout');
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7);
const results=only?json(output+'/pristine-baseline-suite-results.json').results.filter(r=>r.name!==only):[];
for(const name of ['test-manufacturer-diameter-first','test-reel-page-capacity-integrity','test-reel-page-braid-diameter-calibration','test-conventional-capacity-safeguards','test-conventional-batch2','test-conventional-reel-pages'].filter(name=>!only||name===only)){
  const result=spawnSync(process.execPath,['scripts/'+name+'.mjs'],{cwd:checkout,encoding:'utf8',timeout:180000,maxBuffer:8e6});
  results.push({name,passed:result.status===0,exitCode:result.status,stdout:result.stdout||'',stderr:result.stderr||'',error:result.error?.message||null});
  write(output+'/pristine-baseline-suite-results.json',{commit:'5cb53de055a3576f9bc91208427465cf7937ec48',results});
  console.log((result.status===0?'PASS ':'PRE-EXISTING FAILURE ')+name);
}
