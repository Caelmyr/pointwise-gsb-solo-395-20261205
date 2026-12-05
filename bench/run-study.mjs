import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {capture} from '../src/capture.mjs';
import {fuse,recheck,reshootPlan,referenceField,PROJECTION_TOLERANCE} from '../src/fusion.mjs';
import {buildAtlas,LEGEND} from '../src/atlas.mjs';
import {encodePng} from '../src/png.mjs';
import {study,describeStudy} from '../src/study.mjs';
import {height} from '../src/scene.mjs';

const outDir=process.argv[2]||'bench/out';
mkdirSync(outDir,{recursive:true});
const f3=n=>n===null||n===undefined?'—':Number(n).toFixed(3);
const sourceTrace=(s,frame)=>!s?'':`${frame}:${s.state}${s.cropped?'(cropped)':''}${s.truncated?'(truncated)':''} window[${f3(s.start)},${f3(s.end)}] evidence@${f3(s.evidenceTime)} area=${f3(s.area)} centroid=${f3(s.centroid)} projected=${f3(s.projectedCentroid)}`;

const frameA=capture(study.scene,study.cameraA,study.lamp);
const frameB=capture(study.scene,study.cameraB,study.lamp);
const fused=fuse(frameA,frameB,study.scene,study.referenceTime);
const fusedAlt=recheck(frameA,frameB,study.scene,study.alternateReferenceTime);
const plan=reshootPlan(fused,study.reshootBudget);
const atlas=buildAtlas(frameA,frameB,fused);
writeFileSync(join(outDir,'shutter-study-fusion.png'),encodePng(atlas.width,atlas.height,atlas.data));

const counts={};
for(const r of fused.rows)counts[r.status]=(counts[r.status]||0)+1;
const json={
  study:describeStudy(),
  projectionTolerance:PROJECTION_TOLERANCE,
  statusCounts:counts,
  frameA:frameA.rows.map(r=>({row:r.row,start:r.start,end:r.end,litDuration:r.litDuration,state:r.state,cropped:r.cropped,truncated:r.truncated,area:r.area,centroid:r.centroid,peak:r.peak,evidenceTime:r.evidenceTime})),
  frameB:frameB.rows.map(r=>({row:r.row,start:r.start,end:r.end,litDuration:r.litDuration,state:r.state,cropped:r.cropped,truncated:r.truncated,area:r.area,centroid:r.centroid,peak:r.peak,evidenceTime:r.evidenceTime})),
  fused:fused.rows,
  reshootPlan:plan,
  recheckAt:fusedAlt.rows
};
writeFileSync(join(outDir,'fusion-data.json'),JSON.stringify(json,null,2));

const table=r=>{
  const trace=[sourceTrace(r.sourceA,'A'),sourceTrace(r.sourceB,'B')].filter(Boolean).join(' | ')||'no lit source in either frame';
  return `| ${r.row} | ${r.status} | ${r.sources.join('+')||'—'} | ${f3(r.centroidAtT0)} | ${f3(r.residual)} | ${trace} |`;
};
const frameTable=rows=>rows.map(r=>`| ${r.row} | ${f3(r.start)} | ${f3(r.end)} | ${f3(r.litDuration)} | ${r.state} | ${r.cropped?'yes':'no'} | ${r.truncated?'yes':'no'} | ${f3(r.area)} | ${f3(r.centroid)} | ${f3(r.peak)} | ${f3(r.evidenceTime)} |`).join('\n');

const md=[
  '# Shutter Study — two-frame alignment report',
  '',
  '## 1. Study setup',
  '```json',JSON.stringify(describeStudy(),null,2),'```',
  '',
  '## 2. Frame A actual row readings (down scan, earlier frame)',
  'Zero-area rows appear explicitly; `unlit` zeros are lamp-off artifacts, `dark` zeros are real zero-area measurements.',
  '',
  '| row | start ms | end ms | lit ms | state | cropped | truncated | area px | centroid px | peak | evidence time ms |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  frameTable(frameA.rows),
  '',
  '## 3. Frame B actual row readings (up scan, reverse rolling)',
  '',
  '| row | start ms | end ms | lit ms | state | cropped | truncated | area px | centroid px | peak | evidence time ms |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  frameTable(frameB.rows),
  '',
  `## 4. Fused ruler at reference time t0 = ${study.referenceTime} ms`,
  '',
  `Status counts: ${Object.entries(counts).map(([k,v])=>`${k}=${v}`).join(', ')}`,
  '',
  '| row | status | lit sources | centroid at t0 px | residual px | traceable source |',
  '|---|---|---|---|---|---|',
  ...fused.rows.map(table),
  '',
  '## 5. Workbench decision',
  `- Decision: **${plan.decision}**`,
  `- Widest contiguous evidence run: rows ${plan.widestEvidenceRun.from}–${plan.widestEvidenceRun.to} (${plan.widestEvidenceRun.length} rows); minimum useful span ${plan.minSpan}.`,
  `- Short reshoot budget: ${plan.budgetRows} rows. Advisory best window: rows ${plan.recommendedWindow.from}–${plan.recommendedWindow.to} (score ${plan.recommendedWindow.score}).`,
  '- Window gains:',
  ...plan.recommendedWindow.gain.map(g=>`  - row ${g.row}: ${g.status} (score ${g.score})`),
  `- Reason: ${plan.reason}`,
  '',
  `## 6. Re-check after changing reference time to t1 = ${study.alternateReferenceTime} ms`,
  '',
  '| row | status | lit sources | centroid at t1 px | residual px |',
  '|---|---|---|---|---|',
  ...fusedAlt.rows.map(r=>`| ${r.row} | ${r.status} | ${r.sources.join('+')||'—'} | ${f3(r.centroidAtT0)} | ${f3(r.residual)} |`),
  '',
  'The readings in sections 2–3 are unchanged; only the projected positions move. Pairwise residuals for',
  'mutually proven rows stay within tolerance regardless of the chosen reference time (see fusion-data.json).',
  '',
  '## 7. PNG annotation legend (shutter-study-fusion.png)',
  ...LEGEND.map(([key,text])=>`- **${key}** — ${text}`),
  '',
  'Panels top to bottom: frame A, frame B, reference-time fusion. The 3 px left gutter on each row carries the',
  'status color; blue-tinted sensor rows are unproven and are never filled in as true dark.',
  ''
].flat().join('\n');
writeFileSync(join(outDir,'ruler-report.md'),md);

const summarize=frame=>{
  const unlit=frame.rows.filter(r=>r.state==='unlit').length;
  const dark=frame.rows.filter(r=>r.state==='dark').length;
  const cropped=frame.rows.filter(r=>r.cropped).length;
  return {unlit,dark,cropped};
};
console.log(JSON.stringify({
  outDir,
  frameA:summarize(frameA),
  frameB:summarize(frameB),
  fused:counts,
  widestRun:plan.widestEvidenceRun,
  decision:plan.decision,
  advisoryWindow:[plan.recommendedWindow.from,plan.recommendedWindow.to],
  maxResidual:Math.max(...fused.rows.filter(r=>r.residual!==null).map(r=>r.residual)),
  maxResidualAtT1:Math.max(...fusedAlt.rows.filter(r=>r.residual!==null).map(r=>r.residual)),
  height
},null,2));
