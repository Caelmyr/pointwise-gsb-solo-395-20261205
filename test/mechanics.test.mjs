import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverage,edges,motion,height,width} from '../src/scene.mjs';
import {rowWindow,settings} from '../src/timing.mjs';
import {integrated} from '../src/aperture.mjs';
import {develop,rowReadings} from '../src/frame.mjs';
import {gray,rgba} from '../src/raster.mjs';
import {loadStudy,practice,readStudy,storeStudy} from '../src/session.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} versus ${b}`);
const m=(left,speed,barWidth=4)=>motion({left,speed,barWidth});
const t=(mode,exposure=6,stride=.5,start=0)=>settings({mode,exposure,stride,start});

test('scene gives fractional coverage at a pixel edge',()=>{
  near(coverage(m(10.8,0,1),0,10),.2);
  near(coverage(m(10.8,0,1),0,11),.8);
});
test('scene advances actual left and right independently of the frame',()=>{
  assert.deepEqual(edges(m(20,1.5),2),[23,27]);
});
test('scene moves the opposite way at a negative speed',()=>{
  assert.deepEqual(edges(m(20,-2,3),2.5),[15,18]);
});
test('scene empty pixel reads zero and a fully covered pixel reads one',()=>{
  assert.equal(coverage(m(20,0),0,19),0);
  assert.equal(coverage(m(20,0),0,21),1);
});
test('scene rejects a degenerate width or nonfinite speed',()=>{
  assert.throws(()=>m(20,0,0),/bar width/);
  assert.throws(()=>m(20,Infinity),/signed speed/);
});

test('timing bottom opens 23.5 ms later under a down scan',()=>{
  assert.deepEqual(rowWindow(t('down'),0),{start:0,end:6});
  assert.deepEqual(rowWindow(t('down'),47),{start:23.5,end:29.5});
});
test('timing reverse scan mirrors rows without changing exposure length',()=>{
  const up=t('up',5,.31,7);
  assert.deepEqual(rowWindow(up,47),{start:7,end:12});
  const edge=rowWindow(up,0);
  near(edge.start,21.57); near(edge.end-edge.start,5);
});
test('timing global shutter ignores the row interval',()=>{
  const frozen=t('global',2,5,4);
  assert.deepEqual(rowWindow(frozen,3),rowWindow(frozen,47));
  assert.deepEqual(rowWindow(frozen,3),{start:4,end:6});
});
test('timing down scan with zero interval matches global',()=>{
  assert.deepEqual(rowWindow(t('global'),9),rowWindow(t('down',6,0),9));
});
test('timing rejects unsupported scan mode and invalid row',()=>{
  assert.throws(()=>t('zigzag'),/shutter direction/);
  assert.throws(()=>rowWindow(t('down'),48),/outside/);
  assert.throws(()=>t('global',1e-12),/Enter start/);
});

test('aperture integrates motion crossing between two dark endpoints',()=>{
  const scene=m(-2,2,1);
  assert.equal(coverage(scene,0,0),0);
  assert.equal(coverage(scene,2,0),0);
  near(integrated(scene,0,0,2),.5);
});
test('aperture integrates opposite velocities over the same traveled region',()=>{
  near(integrated(m(-2,2,1),0,0,2),integrated(m(2,-2,1),0,0,2));
});
test('aperture scales a static fractional overlap by shutter duration',()=>{
  near(integrated(m(.75,0,1),0,1,4),.75);
});
test('aperture returns zero for empty or displaced time gates',()=>{
  assert.equal(integrated(m(20,1),0,0,8),0);
  assert.equal(integrated(m(20,1),20,3,3),0);
});
test('aperture splits exact integration additively inside a partial crossing',()=>{
  const scene=m(-1,1.2,1.4);
  near(integrated(scene,0,0,2),integrated(scene,0,0,.51)+integrated(scene,0,.51,2));
});

test('frame measures cropped mass in the original image support',()=>{
  const row=develop(m(94,0),t('global')).rows[0];
  near(row.area,2); near(row.centroid,95);
});
test('frame uses null rather than a fictitious center for dark rows',()=>{
  assert.deepEqual(rowReadings([0,0,0]),{area:0,centroid:null,peak:0});
});
test('frame calculates true opposite lean for an up scan',()=>{
  const scene=m(20,1.5);
  const a=develop(scene,t('down')),b=develop(scene,t('up'));
  near(a.rows[0].centroid,26.5);
  near(a.rows[47].centroid,61.75);
  near(a.rows[47].centroid,b.rows[0].centroid);
});
test('frame has the same native gray samples at all rows in global mode',()=>{
  const image=develop(m(20,1.5),t('global'));
  assert.deepEqual(image.field.slice(0,width),image.field.slice(width*(height-1)));
  near(image.rows[12].area,4);
});
test('frame row metric uses native pixel centers',()=>{
  assert.deepEqual(rowReadings([.5,0,1]),{area:1.5,centroid:2.75/1.5,peak:1});
});

test('raster exports half exposure as linear 128 in each channel',()=>{
  assert.deepEqual([...rgba([.5],1,1)],[128,128,128,255]);
});
test('raster clips extreme values and reports nonfinite values',()=>{
  assert.equal(gray(-.1),0); assert.equal(gray(1.1),255);
  assert.throws(()=>gray(NaN),/nonfinite/);
});
test('raster preserves the native row and column order',()=>{
  const samples=new Float64Array([0,1,.5,0]);
  assert.deepEqual([...rgba(samples,2,2)].filter((_,i)=>i%4===0),[0,255,128,0]);
});
test('raster rejects dimensions incompatible with the source field',()=>{
  assert.throws(()=>rgba([0],2,2),/dimensions/);
  assert.throws(()=>rgba([],0,3),/dimensions/);
});
test('raster marks black real samples opaque',()=>{
  assert.equal(rgba([0],1,1)[3],255);
});

test('session rejects a stored zero exposure',()=>{
  const bad={version:1,configuration:{...practice,exposure:0}};
  assert.throws(()=>loadStudy(JSON.stringify(bad)),/exposure/);
});
test('session restores a signed speed and the chosen readout',()=>{
  const edited={...practice,speed:-4,mode:'up'};
  assert.deepEqual(loadStudy(storeStudy(edited)),edited);
});
test('session reproduces the factory setup on first use',()=>{
  assert.deepEqual(loadStudy(null),practice);
});
test('session does not restore unknown formats or missing settings',()=>{
  assert.throws(()=>loadStudy('{"version":2}'),/different format/);
  assert.throws(()=>loadStudy('{"version":1}'),/different format/);
});
test('session maps scene and camera without derived pixels',()=>{
  assert.deepEqual(readStudy(practice),{scene:{left:20,speed:1.5,barWidth:4},camera:{mode:'down',exposure:6,stride:.5,start:0}});
});
