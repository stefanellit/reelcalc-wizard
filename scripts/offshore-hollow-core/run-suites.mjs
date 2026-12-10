import {spawnSync} from 'node:child_process';
import {root,output,write,json} from './common.mjs';

const tests = [
  'test-affiliate-links','test-braid-capacity-calibration','test-single-braid-anchor-capacity',
  'test-manufacturer-diameter-first','test-capacity-rating-conflicts','test-selected-line-capacity-warnings',
  'test-wizard-navigation','test-wizard-manual-units','test-wizard-backing-parity',
  'test-homepage-calculator-v2','test-homepage-calculator-loader','test-homepage-rating-switch',
  'test-reel-page-capacity-integrity','test-reel-page-braid-diameter-calibration',
  'test-line-page-engine','test-line-page-seaguar-specs','test-line-page-multifill-remainder',
  'test-line-page-clarity','test-line-page-affiliate-scope',
  'test-conventional-capacity-safeguards','test-conventional-comparison',
  'test-conventional-batch2','test-conventional-reel-pages'
];
const knownBaselineOnly=process.argv.includes('--exclude-known-baseline-failures');
const passedOnly=process.argv.includes('--passed-only') || knownBaselineOnly;
const previous=passedOnly?json(output+'/existing-suites.json').results:[];
const knownFailures=new Set(knownBaselineOnly?json(output+'/pristine-baseline-suite-results.json').results.filter(row=>!row.passed).map(row=>row.name):[]);
const results=passedOnly?previous.filter(row=>knownBaselineOnly?knownFailures.has(row.name):!row.passed):[];
for(const name of tests.filter(name=>!passedOnly||(knownBaselineOnly?!knownFailures.has(name):previous.find(row=>row.name===name)?.passed))){
  const started=Date.now();
  const result=spawnSync(process.execPath,['scripts/'+name+'.mjs'],{cwd:root,encoding:'utf8',timeout:180000,maxBuffer:12e6});
  const record={name,passed:result.status===0,exitCode:result.status,durationMs:Date.now()-started,
    stdout:result.stdout||'',stderr:result.stderr||'',error:result.error?.message||null};
  results.push(record);
  write(output+'/existing-suites.json',{date:'2026-12-10',retainedKnownBaselineFailures:passedOnly,results});
  console.log((record.passed?'PASS ':'CHECK ')+name);
}
console.log(JSON.stringify({passed:results.filter(row=>row.passed).length,failed:results.filter(row=>!row.passed).map(row=>row.name)}));
