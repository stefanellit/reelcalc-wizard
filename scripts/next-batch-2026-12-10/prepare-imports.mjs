import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {root,json,read} from '../offshore-hollow-core/common.mjs';

const output='outputs/next-batch-2026-12-10';
const manifest=json('research/next-batch-2026-12-10/line-pages-manifest.json');
const review=json('research/next-batch-2026-12-10/lines-catalog-page-review.json');
const sha=file=>createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
assert.equal(review.status,'configuration_and_source_review_pass');
assert.equal(review.counts.with_issues,0);
for(const name of ['static-checks','parity-results','browser-results','reels-browser-results','line-calcs-results']) assert.equal(json(`${output}/${name}.json`).passed,true,name);
const statusFile='research/line-pages/review-status.json';
const statuses=json(statusFile);
for(const id of manifest.newGuideIds) {
  const individual=review.pages.find(page=>page.id===id);
  assert.equal(individual?.status,'configuration_and_source_review_pass',id);
  statuses[id]={
    status:'audited-awaiting-bulk-release',reviewedAt:'2026-12-10',browserAudit:true,
    sourcePackSha256:sha(`research/line-pages/${id}.json`),
    independentReviewSha256:sha('research/next-batch-2026-12-10/lines-catalog-page-review.json'),
    browserProofSha256:sha(`${output}/browser-results.json`),
    calculationProofSha256:sha(`${output}/line-calcs-results.json`),
    notes:['Manufacturer evidence, exact strengths and packages independently checked.',
      'Desktop and 390px touch-browser guide, Wizard and comparison checks passed.',
      'Only supporting files are authorized for publication; native Squarespace guide must import Hidden.'],
    publication:{status:'not-imported',nativeImported:false,nativePublic:false,liveVerified:false}
  };
}
fs.writeFileSync(path.join(root,statusFile),JSON.stringify(statuses,null,2)+'\n');
execFileSync(process.execPath,['scripts/line-page-publishing/build-import.mjs','--ids='+manifest.newGuideIds.join(',')],{cwd:root,stdio:'inherit'});
execFileSync(process.execPath,['scripts/build-line-guide-links.mjs'],{cwd:root,stdio:'inherit'});
assert.deepEqual(json('data/line-page-release.json').publishedProducts,json(`${output}/originals/data/line-page-release.json`).publishedProducts);
assert.deepEqual(json('data/reel-pages.json'),json(`${output}/originals/data/reel-pages.json`));
console.log('Prepared Hidden imports: 30 reel guides and 23 line guides. No native publication or public-directory additions.');
