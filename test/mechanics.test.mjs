import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverage,edges,motion,height,width} from '../src/scene.mjs';
import {rowWindow,settings} from '../src/timing.mjs';
import {integrated} from '../src/aperture.mjs';
import {develop,rowReadings} from '../src/frame.mjs';
import {gray,rgba} from '../src/raster.mjs';
import {compose,loadStudy,practice,readStudy,storeStudy} from '../src/session.mjs';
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

// --- flash illumination -------------------------------------------------
import {lighting,flashWindows} from '../src/flash.mjs';
const flashStudy=extra=>({...practice,...extra});
const flashCam=extra=>compose(flashStudy(extra)).camera;
const flashScene=scene=>motion(flashStudy(scene));

test('flash keeps continuous light as the default',()=>{
  assert.deepEqual(lighting({}),{illumination:'constant',flashes:[]});
  assert.deepEqual(lighting({illumination:'flash',flashes:[{start:1,end:2,intensity:3}]}),{illumination:'flash',flashes:[{start:1,end:2,intensity:3}]});
});
test('flash validates each start, end and strength',()=>{
  assert.throws(()=>lighting({illumination:'flash',flashes:[{start:-1,end:2,intensity:3}]}),/Flash #1 needs a start/);
  assert.throws(()=>lighting({illumination:'flash',flashes:[{start:2,end:2,intensity:3}]}),/Flash #1 needs an end/);
  assert.throws(()=>lighting({illumination:'flash',flashes:[{start:1,end:2,intensity:-3}]}),/Flash #1 needs a nonnegative/);
  assert.throws(()=>lighting({illumination:'flash',flashes:[]}),/at least one flash/);
});
test('flash ignores a contact that only touches the gate edge',()=>{
  assert.deepEqual(flashWindows(0,6,[{start:6,end:6.1,intensity:1}]),[]);
  assert.deepEqual(flashWindows(5,10,[{start:0,end:5,intensity:1},{start:10,end:12,intensity:1}]),[]);
  assert.ok(flashWindows(6,12,[{start:5.9,end:6.1,intensity:1}]).length===1);
});
test('flash clips every flash to its row gate and keeps the true duration',()=>{
  const hit=flashWindows(0,6,[{start:2.25,end:2.35,intensity:32},{start:4,end:5,intensity:5}]);
  assert.equal(hit.length,2);
  near(hit[0].start,2.25); near(hit[0].end,2.35); near(hit[1].start,4); near(hit[1].end,5);
  const edge=flashWindows(0,6,[{start:5.9,end:6.1,intensity:30}])[0];
  near(edge.start,5.9); near(edge.end,6); near(edge.duration,.1);
});
test('flash divides real exposure by the full row window, not the flash duration',()=>{
  const scene=flashScene({left:20,speed:1.5,barWidth:4});
  const camera=flashCam({illumination:'flash',flashes:[{start:2.25,end:2.35,intensity:32}]});
  const row=develop(scene,camera).rows[0];
  near(row.area,32*.1*4/6); near(row.flashes[0].duration,.1); near(row.flashes[0].area,row.area);
  near(row.centroid,25.45);
});
test('flash lets two flashes light the same row and reports each one',()=>{
  const scene=flashScene({left:20,speed:1.5,barWidth:4});
  const camera=flashCam({illumination:'flash',flashes:[{start:2.25,end:2.35,intensity:32},{start:4,end:4.1,intensity:10}]});
  const row=develop(scene,camera).rows[0];
  assert.equal(row.flashes.length,2);
  assert.deepEqual(row.flashes.map(flash=>flash.id),[1,2]);
  near(row.flashes[0].area,32*.1*4/6); near(row.flashes[1].area,10*.1*4/6);
  near(row.flashes[0].centroid,25.45); near(row.flashes[1].centroid,28.075);
  near(row.area,row.flashes[0].area+row.flashes[1].area);
});
test('flash rolling single flash lights early rows and leaves later rows black',()=>{
  const scene=flashScene({left:20,speed:1.5,barWidth:4});
  const camera=flashCam({illumination:'flash',flashes:[{start:2.25,end:2.35,intensity:32}]});
  const image=develop(scene,camera);
  for(let row=0;row<5;row++) assert.ok(image.rows[row].area>1e-9);
  for(let row=5;row<48;row++) {near(image.rows[row].area,0); near(image.rows[row].peak,0);}
  assert.equal(image.rows[5].flashes.length,0);
});
test('flash train gives each row group the bar at its real flash time',()=>{
  const scene=flashScene({left:20,speed:1.5,barWidth:4});
  const flashes=Array.from({length:5},(_,index)=>({start:2.25+index*6,end:2.35+index*6,intensity:32}));
  const image=develop(scene,flashCam({illumination:'flash',flashes}));
  const centers=[image.rows[0].centroid,image.rows[8].centroid,image.rows[20].centroid,image.rows[32].centroid,image.rows[44].centroid];
  assert.deepEqual(centers.map(value=>Math.round(value)),[25,34,43,52,61]);
  assert.notEqual(centers[0],centers[4]);
  assert.equal(image.rows[0].flashes[0].id,1);
  assert.equal(image.rows[44].flashes[0].id,5);
  for(const row of image.rows) assert.equal(row.flashes.length,1);
});
test('flash that straddles row 0 at 6 ms is half seen by row 0 only',()=>{
  const scene=flashScene({left:20,speed:1.5,barWidth:4});
  const camera=flashCam({illumination:'flash',flashes:[{start:5.9,end:6.1,intensity:30}]});
  const image=develop(scene,camera);
  near(image.rows[0].flashes[0].duration,.1);
  near(image.rows[1].flashes[0].duration,.2);
  near(image.rows[0].area,image.rows[1].area/2);
  near(image.rows[0].flashes[0].meanTime,5.95);
  near(image.rows[1].flashes[0].meanTime,6);
});
test('flash midpoint sampling would differ from the integrated real light',()=>{
  const scene=flashScene({left:20,speed:1.5,barWidth:4});
  const camera=flashCam({illumination:'flash',flashes:[{start:2.25,end:2.35,intensity:32}]});
  const row=develop(scene,camera).rows[0];
  // A naive midpoint sampler at 2.3 ms would report full coverage at columns
  // 23.45-27.45; the integrated flash carries the actual 0.1 ms of motion.
  near(row.area,2.1333333333333333);
  near(row.flashes[0].peak,.5333333333333333);
});
test('flash setup round-trips through the stored configuration',()=>{
  const values=flashStudy({illumination:'flash',flashes:[{start:2.25,end:2.35,intensity:32},{start:8.25,end:8.35,intensity:11}]});
  assert.deepEqual(loadStudy(storeStudy(values)),values);
});
test('flash saved setup recomputes the same field',()=>{
  const values=flashStudy({illumination:'flash',flashes:[{start:2.25,end:2.35,intensity:32}]});
  const {scene,camera}=compose(values);
  const again=compose(loadStudy(storeStudy(values)));
  const a=develop(scene,camera),b=develop(again.scene,again.camera);
  assert.deepEqual(a.rows.map(row=>row.flashes),b.rows.map(row=>row.flashes));
  near(a.field[25],b.field[25]);
});
