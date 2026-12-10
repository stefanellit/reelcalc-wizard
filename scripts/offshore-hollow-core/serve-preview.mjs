import assert from 'node:assert/strict';
import {startPreview, pageDirectory} from './build-pages.mjs';
import {json, read, write, directory, output} from './common.mjs';

const review = json(directory+'/page-review.json');
assert(review.tests?.browser?.nativeIntegrationReady, 'Run the page browser checks before serving the draft.');
const products = json(pageDirectory+'/page-configs.json').products;
const entries = Object.entries(products).map(([id,product]) => {
  assert(/^[a-z0-9-]+$/.test(id));
  const details = json(pageDirectory+'/'+id+'.json');
  return {id,product,rows:details.verifiedRows,searches:details.affiliateSearches,
    staticHtml:read(pageDirectory+'/'+id+'.html'),nativeHtml:read(pageDirectory+'/'+id+'.native.html')};
});
const lines = json(pageDirectory+'/lines.preview.json');
assert.deepEqual(lines,json('data/lines.json'),'Preview catalog is stale; rebuild and test before serving.');
const {server,base} = await startPreview({entries,lines,productOverlay:json(pageDirectory+'/line-page-products.preview.json')});
write(output+'/preview-server.json',{localOnly:true,pid:process.pid,base,pages:entries.map(entry=>base+'/'+entry.id+'.native.html')});
console.log(base);
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>server.close());
