import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motion,height} from '../src/scene.mjs';
import {settings} from '../src/timing.mjs';
import {lampSchedule,litPortions,litFraction} from '../src/lamp.mjs';
import {capture} from '../src/capture.mjs';
import {fuse,recheck,projectCentroid,reshootPlan,referenceField,PROJECTION_TOLERANCE} from '../src/fusion.mjs';
import {encodePng} from '../src/png.mjs';
import {buildAtlas,LEGEND,atlasWidth} from '../src/atlas.mjs';
import {inflateSync} from 'node:zlib';

const scene=motion({left:-10,speed:1.5,barWidth:4});
const camA=settings({mode:'down',exposure:2,stride:.5,start:0});
const camB=settings({mode:'up',exposure:2,stride:.5,start:14});
const lamp=lampSchedule([[0,13.75],[24,30]]);
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} versus ${b}`);

test('lamp schedule defaults to always-on and rejects bad intervals',()=>{
  assert.deepEqual(lampSchedule([]),[]);
  assert.deepEqual(litPortions(lampSchedule(),2,5),[[2,5]]);
  assert.throws(()=>lampSchedule([[3,3]]),/finite/);
  assert.throws(()=>lampSchedule([[0,2],[1,3]]),/overlap/);
});

test('lamp portions clip exposure windows against disjoint on-intervals',()=>{
  assert.deepEqual(litPortions(lamp,12,26),[[12,13.75],[24,26]]);
  assert.deepEqual(litPortions(lamp,14,23),[]);
  near(litFraction(lamp,13,15),.375);
});

test('capture marks lamp-off rows unlit and keeps their readings at zero',()=>{
  const frame=capture(scene,camA,lamp);
  const unlit=frame.rows.filter(r=>r.state==='unlit');
  assert.ok(unlit.length>0);
  for(const r of unlit) {
    assert.equal(r.area,0);assert.equal(r.centroid,null);assert.equal(r.evidenceTime,null);
  }
});

test('capture records real zero-area dark rows separately from lamp-off zeros',()=>{
  const frame=capture(scene,camA,lamp);
  const dark=frame.rows.filter(r=>r.state==='dark');
  assert.ok(dark.length>=1);
  for(const r of dark) {assert.equal(r.area,0);assert.ok(r.evidenceTime!==null);assert.equal(r.cropped,false);}
});

test('capture distinguishes spatial cropping from lamp truncation',()=>{
  const frame=capture(scene,camB,lamp);
  assert.ok(frame.rows.some(r=>r.truncated));
  // A bar fully inside the sensor under a half-lit window is truncated but not cropped.
  const inside=motion({left:40,speed:0,barWidth:4});
  const halfLit=capture(inside,settings({mode:'global',exposure:4,stride:0,start:0}),lampSchedule([[0,2]]));
  assert.equal(halfLit.rows[0].truncated,true);
  assert.equal(halfLit.rows[0].cropped,false);
  near(halfLit.rows[0].area,2);
  // A bar crossing the sensor edge under a fully lit window is cropped but not truncated.
  const edge=motion({left:-2,speed:0,barWidth:4});
  const fullLit=capture(edge,settings({mode:'global',exposure:4,stride:0,start:0}),lampSchedule([]));
  assert.equal(fullLit.rows[0].cropped,true);
  assert.equal(fullLit.rows[0].truncated,false);
  near(fullLit.rows[0].area,2);
});

test('capture field values stay within the displayable linear range',()=>{
  const frame=capture(scene,camA,lamp);
  for(const v of frame.field) assert.ok(v>=0&&v<=1);
});

test('fuse labels every row with a defined evidence status',()=>{
  const F=fuse(capture(scene,camA,lamp),capture(scene,camB,lamp),scene,25);
  const allowed=new Set(['unproven','proven-dark','dark-single','confirmed','single-lit','cropped','conflict']);
  assert.equal(F.rows.length,height);
  for(const r of F.rows) assert.ok(allowed.has(r.status),r.status);
});

test('fuse leaves rows dark in both lamp-off frames unproven, never proven dark',()=>{
  const F=fuse(capture(scene,camA,lamp),capture(scene,camB,lamp),scene,25);
  const unproven=F.rows.filter(r=>r.status==='unproven');
  assert.ok(unproven.length>=6);
  for(const r of unproven) {assert.deepEqual(r.sources,[]);assert.equal(r.centroidAtT0,null);}
});

test('fuse confirms full-width rows whose projected centroids agree',()=>{
  const F=fuse(capture(scene,camA,lamp),capture(scene,camB,lamp),scene,25);
  const confirmed=F.rows.filter(r=>r.status==='confirmed');
  assert.ok(confirmed.length>=3);
  for(const r of confirmed) assert.ok(r.residual<=PROJECTION_TOLERANCE);
});

test('projecting to a new reference time moves centroids by speed times delta t',()=>{
  const frame=capture(scene,camA,lamp);
  const row=frame.rows.find(r=>r.centroid!==null);
  near(projectCentroid(row,25,scene.speed),row.centroid+scene.speed*(25-row.evidenceTime));
  assert.equal(projectCentroid(frame.rows.find(r=>r.state==='unlit'),25,scene.speed),null);
});

test('pairwise residuals are invariant under a reference-time change',()=>{
  const A=capture(scene,camA,lamp),B=capture(scene,camB,lamp);
  const F1=fuse(A,B,scene,25),F2=recheck(A,B,scene,35);
  for(let i=0;i<height;i++) {
    if(F1.rows[i].residual!==null) near(F1.rows[i].residual,F2.rows[i].residual,1e-12);
    if(F1.rows[i].centroidAtT0!==null) near(F2.rows[i].centroidAtT0-F1.rows[i].centroidAtT0,scene.speed*10,1e-9);
  }
});

test('fuse flags a genuine disagreement as conflict instead of averaging it away',()=>{
  const A=capture(scene,camA,lamp),B=capture(scene,camB,lamp);
  const target=B.rows.find(r=>r.centroid!==null&&!r.cropped&&!r.truncated);
  const shifted={...B,rows:B.rows.map(r=>r===target?{...r,centroid:r.centroid+1}:r)};
  const F=fuse(A,shifted,scene,25);
  assert.equal(F.rows[target.row].status,'conflict');
  assert.ok(F.rows[target.row].residual>0.9);
});

test('reshoot plan delivers partial when an evidence run is wide enough, and advises the best window otherwise',()=>{
  const A=capture(scene,camA,lamp),B=capture(scene,camB,lamp);
  const F=fuse(A,B,scene,25);
  const plan=reshootPlan(F,{budgetRows:6,minSpan:12});
  assert.equal(plan.decision,'deliver-partial');
  assert.ok(plan.widestEvidenceRun.length>=12);
  assert.ok(plan.recommendedWindow.to-plan.recommendedWindow.from===5);
  assert.ok(plan.recommendedWindow.gain.every(g=>g.score>0));
  const tight=reshootPlan(F,{budgetRows:3,minSpan:40});
  assert.equal(tight.decision,'reshoot');
});

test('reference field contains no synthetic bar on unproven rows',()=>{
  const A=capture(scene,camA,lamp),B=capture(scene,camB,lamp);
  const F=fuse(A,B,scene,25);
  const field=referenceField(F);
  for(const r of F.rows.filter(x=>x.status==='unproven')) {
    const slice=field.subarray(r.row*F.width,(r.row+1)*F.width);
    assert.ok([...slice].every(v=>v===0));
  }
});

test('atlas assigns one legend entry per color and keeps unproven sensor pixels tinted',()=>{
  const A=capture(scene,camA,lamp),B=capture(scene,camB,lamp);
  const F=fuse(A,B,scene,25);
  const atlas=buildAtlas(A,B,F);
  assert.equal(atlas.width,atlasWidth);
  assert.ok(atlas.height>atlas.width);
  assert.equal(LEGEND.length,new Set(LEGEND.map(([k])=>k)).size);
  const unprovenRow=F.rows.findIndex(r=>r.status==='unproven');
  const panelY=2*(48+4+2)+4;
  const idx=(panelY+unprovenRow)*atlasWidth*4;
  assert.ok(atlas.data[idx+2]>atlas.data[idx+1]); // blue channel dominates on the gutter
});

test('png encoder round-trips the atlas through a real zlib stream',()=>{
  const A=capture(scene,camA,lamp),B=capture(scene,camB,lamp);
  const atlas=buildAtlas(A,B,fuse(A,B,scene,25));
  const png=encodePng(atlas.width,atlas.height,atlas.data);
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const dv=new DataView(png.buffer,png.byteOffset,png.byteLength);
  let off=8,blocks=[];
  while(off<png.length){const len=dv.getUint32(off);const type=String.fromCharCode(...png.subarray(off+4,off+8));if(type==='IDAT')blocks.push(Buffer.from(png.subarray(off+8,off+8+len)));off+=12+len;}
  const raw=inflateSync(Buffer.concat(blocks));
  assert.equal(raw.length,atlas.height*(atlas.width*4+1));
  assert.throws(()=>encodePng(2,2,new Uint8ClampedArray(3)),/dimensions|match/);
});
