import {directory,output,json,read,write,loadCore,allReels,sampleLines,numerical} from './common.mjs';

const runtime = loadCore(read(output+'/originals/js/calculator-core.js'));
const before = json(output+'/originals/data/lines.json'), added = json(output+'/candidate-lines.json');
const after = [...before,...added];
const changes = [];
for (const reel of allReels()) for (const line of sampleLines(before)) {
  const a = numerical(runtime.ReelCalcCore,reel,line,before), b = numerical(runtime.ReelCalcCore,reel,line,after);
  if (JSON.stringify(a)!==JSON.stringify(b)) changes.push({reelId:reel.id,lineId:line.id,before:a,after:b,
    percent:a.capacity>0?(b.capacity/a.capacity-1)*100:null});
}
write(output+'/unguarded-catalog-impact.json',changes);
const report = {date:'2026-12-10',scenario:'Adding the seven verified records to the unchanged production engine, without the proposed reference-calibration opt-out.',
  affectedCases:changes.length,affectedReels:new Set(changes.map(row=>row.reelId)).size,
  maxAbsoluteCapacityChangePercent:Math.max(0,...changes.map(row=>Math.abs(row.percent||0))),
  examples:changes.filter(row=>/tiagra-80|international-visw-50|fathom-ii.*15/.test(row.reelId)).slice(0,5)};
write(directory+'/unguarded-catalog-impact-summary.json',report);
console.log(JSON.stringify(report,null,2));
