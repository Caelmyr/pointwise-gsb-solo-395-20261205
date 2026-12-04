import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverage,edges,motion,pieces,positionAt,height,width} from '../src/scene.mjs';
import {rowWindow,settings} from '../src/timing.mjs';
import {breakdown,integrated} from '../src/aperture.mjs';
import {develop,rowReadings} from '../src/frame.mjs';
import {gray,rgba} from '../src/raster.mjs';
import {criteria,defaultCriteria,judge,measurementsCsv} from '../src/report.mjs';
import {loadStudy,practice,readStudy,storeStudy} from '../src/session.mjs';
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,`${a} versus ${b}`);
const m=(left,speed,barWidth=4)=>motion({kind:'uniform',left,speed,barWidth});
const t=(mode,exposure=6,stride=.5,start=0)=>settings({mode,exposure,stride,start});

// Fold-back track from the calibration request: width-4 bar, left edge given
// at (0,.5) (1.5,-5.5) (3,.5) (4.5,4.5) (6,.5) (15.5,110.5) (24,110.5).
const foldPoints=[
  {t:0,x:0.5},{t:1.5,x:-5.5},{t:3,x:0.5},{t:4.5,x:4.5},
  {t:6,x:0.5},{t:15.5,x:110.5},{t:24,x:110.5},
];
const fold=motion({kind:'waypoints',points:foldPoints,barWidth:4});
const foldScene=extra=>({kind:'waypoints',points:foldPoints,barWidth:4,...extra});

test('scene keeps the uniform model working with signed speed',()=>{
  assert.deepEqual(edges(m(20,1.5),2),[23,27]);
  assert.deepEqual(edges(m(20,-2,3),2.5),[15,18]);
  near(coverage(m(10.8,0,1),0,10),.2);
  near(coverage(m(10.8,0,1),0,11),.8);
  assert.equal(coverage(m(20,0),0,19),0);
  assert.equal(coverage(m(20,0),0,21),1);
});
test('scene rejects a degenerate width or nonfinite uniform speed',()=>{
  assert.throws(()=>m(20,0,0),/bar width/);
  assert.throws(()=>m(20,Infinity),/signed speed/);
  assert.throws(()=>m(Infinity,0),/finite start/);
});

test('waypoints interpolate at constant speed and clamp beyond the ends',()=>{
  near(positionAt(fold,0),.5);
  near(positionAt(fold,.75),-2.5);
  near(positionAt(fold,1.5),-5.5);
  near(positionAt(fold,3.75),2.5);
  near(positionAt(fold,-4),.5);
  near(positionAt(fold,30),110.5);
  const held=pieces(fold).at(-1);
  assert.equal(held.v,0);
  assert.equal(held.from,24);
  assert.equal(held.to,Infinity);
});
test('waypoint times must be finite and strictly increasing',()=>{
  assert.throws(()=>motion({kind:'waypoints',barWidth:4,
    points:[{t:0,x:0},{t:0,x:1}]}),/strictly increasing/);
  assert.throws(()=>motion({kind:'waypoints',barWidth:4,
    points:[{t:0,x:0},{t:NaN,x:1}]}),/finite/);
  assert.throws(()=>motion({kind:'waypoints',barWidth:4,
    points:[{t:0,x:0}]}),/at least two/);
  assert.throws(()=>motion({kind:'waypoints',barWidth:4,
    points:[{t:0,x:0},{t:1,x:1e9}]}),/positions/);
});
test('waypoint pieces cover the whole time line in order',()=>{
  const list=pieces(fold);
  assert.equal(list.length,foldPoints.length+1);
  assert.equal(list[0].from,-Infinity);
  assert.equal(list.at(-1).to,Infinity);
  for(let i=0;i<list.length-1;i++) assert.equal(list[i].to,list[i+1].from);
  near(list[1].v,(-5.5-.5)/1.5);
  near(list[2].v,(.5+5.5)/1.5);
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

test('fold-back counts a twice-swept pixel in both passes',()=>{
  // Column 0 is swept on segment 1 (0→1.5) and again on segment 2 (1.5→3),
  // and briefly on the next two passes as well. All passes add together.
  const value=integrated(fold,0,0,6)/6;
  near(value,2.03125/6,1e-9);
  const parts=breakdown(fold,0,0,6);
  assert.equal(parts.length,4); // hold + segments 1..3 within the window
  const total=parts.reduce((sum,p)=>sum+p.exposure,0);
  near(total,2.03125);
  const sweeps=parts.filter(p=>p.exposure>0);
  assert.equal(sweeps.length,4);
  // Chronological order with real overlap windows.
  for(let i=1;i<sweeps.length;i++) assert.ok(sweeps[i-1].overlapStart<sweeps[i].overlapStart);
  // On the first fold-back the bar's left edge sweeps column 0 from t=0
  // until its right edge leaves at t=1.125; exposure time is shorter because
  // the bar only partially covers the column near that boundary.
  near(sweeps[0].overlapEnd-sweeps[0].overlapStart,1.125);
  near(sweeps[1].overlapEnd-sweeps[1].overlapStart,1.125);
  near(sweeps[0].exposure,.96875);
  near(sweeps[1].exposure,.96875);
  near(parts.reduce((sum,p)=>sum+p.share,0),2.03125/6);
});
test('fold-back bar outside the sensor adds no light, but time is never topped up',()=>{
  // The bar crosses column 95 only while traveling 0→94 between 0 and 2 ms;
  // the rest of the 4 ms exposure stays dark and is never compensated.
  const held=motion({kind:'waypoints',points:[{t:0,x:0},{t:2,x:94}],barWidth:4});
  near(integrated(held,95,0,4)/4,.5132978723404256);
  assert.equal(integrated(held,0,3,5),0);
});
test('fold-back breakdown lists non-overlapping segments with zero exposure',()=>{
  const parts=breakdown(fold,50,0,6);
  assert.ok(parts.length>=3);
  assert.ok(parts.every(p=>p.exposure===0&&p.overlapStart===null));
});
test('fold-back endpoint hold behaves as a stationary bar',()=>{
  const held=motion({kind:'waypoints',points:[{t:0,x:0},{t:1,x:0}],barWidth:4});
  near(integrated(held,0,2,5),3);
  near(integrated(held,1,2,5),3);
  // A bar resting at a fractional edge keeps its fractional coverage.
  const half=motion({kind:'waypoints',points:[{t:0,x:.5},{t:1,x:.5}],barWidth:4});
  near(integrated(half,0,2,5),1.5);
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

test('calibration fold-back global frame differs from the stationary bar',()=>{
  const camera=t('global',6,.375,0);
  const moving=develop(fold,camera);
  const still=develop(m(.5,0,4),camera);
  // At open (t=0), midpoint (t=3) and close (t=6) the bars coincide...
  for(const time of [0,3,6]) {
    assert.deepEqual(edges(fold,time),edges(m(.5,0,4),time));
  }
  // ...yet the integrated PNGs are different images.
  let differing=0;
  for(let i=0;i<moving.field.length;i++) if(Math.abs(moving.field[i]-still.field[i])>1e-12) differing++;
  assert.ok(differing>0,'the fold-back and stationary PNGs must differ');
  // The fold-back bar spends time off the sensor, so it collects less light
  // than the stationary bar, which is fully inside the sensor the whole time.
  near(moving.rows[0].area,2.8333333333333335,1e-9);
  assert.ok(moving.rows[0].area<still.rows[0].area);
  assert.ok(moving.rows[0].area<4,'time spent off the sensor lowers the in-sensor width');
});
test('rolling directions give the same pixels at mirrored original rows',()=>{
  const cameraDown=t('down',6,.375,0);
  const cameraUp=t('up',6,.375,0);
  const down=develop(fold,cameraDown);
  const up=develop(fold,cameraUp);
  for(let row=0;row<height;row++) {
    const mirrored=height-1-row;
    assert.deepEqual([...down.field.subarray(row*width,(row+1)*width)],
      [...up.field.subarray(mirrored*width,(mirrored+1)*width)]);
    near(down.rows[row].start,up.rows[mirrored].start);
  }
});
test('later rolling rows see the bar leave the sensor instead of a centroid at zero',()=>{
  const frame=develop(fold,t('down',6,.375,0));
  const first=frame.rows[0];
  const late=frame.rows[30]; // window 11.25–17.25 ms, bar already departing
  assert.ok(late.area<first.area);
  assert.ok(late.centroid>0,'no centroid is ever invented at the origin');
  // The last rows are fully black: the bar has run past the sensor edge.
  const darkest=frame.rows.find(row=>row.area===0);
  assert.ok(darkest&&darkest.row>0);
  assert.equal(darkest.centroid,null);
});

test('acceptance lists passing rows and concrete failure reasons',()=>{
  const frame=develop(fold,t('down',6,.375,0));
  const verdict=judge(frame.rows,defaultCriteria);
  assert.ok(verdict.accepted.length>0,'some rows satisfy the requested thresholds');
  assert.ok(verdict.rejected.some(item=>/centroid/.test(item.reason)));
  assert.ok(verdict.rejected.every(item=>item.row.area>0));
  const counts=verdict.accepted.length+verdict.rejected.length+verdict.black.length;
  assert.equal(counts,height);
});
test('acceptance separates black rows without a remembered centroid',()=>{
  const scene=motion({kind:'waypoints',points:[{t:0,x:0},{t:1,x:110.5}],barWidth:4});
  const frame=develop(scene,t('down',6,.375,10));
  const verdict=judge(frame.rows,defaultCriteria);
  assert.ok(verdict.black.length>0);
  assert.ok(verdict.black.every(({row})=>row.area===0&&row.centroid===null));
  assert.ok(verdict.black[0].reason.includes('black row'));
});
test('acceptance thresholds are editable and re-judge without touching pixels',()=>{
  const frame=develop(fold,t('down',6,.375,0));
  const strict=judge(frame.rows,criteria({minWidth:3.2,centroidMin:6,centroidMax:24}));
  const relaxed=judge(frame.rows,criteria({minWidth:0,centroidMin:-96,centroidMax:192}));
  assert.ok(relaxed.accepted.length>=strict.accepted.length);
  assert.equal(relaxed.rejected.length+relaxed.black.length,strict.black.length);
  assert.throws(()=>criteria({minWidth:-1,centroidMin:0,centroidMax:1}),/cannot be negative/);
  assert.throws(()=>criteria({minWidth:1,centroidMin:9,centroidMax:9}),/positive width/);
});
test('measurements CSV keeps original row numbers and verdicts',()=>{
  const frame=develop(fold,t('down',6,.375,0));
  const verdict=judge(frame.rows,defaultCriteria);
  const csv=measurementsCsv(frame.rows,verdict);
  const lines=csv.trim().split('\n');
  assert.equal(lines.length,height+1);
  assert.equal(lines[0],'row,open_ms,close_ms,average_bar_width_px,centroid_x_px,peak,status,reason');
  assert.equal(lines[1].split(',')[0],'0');
  assert.ok(lines.some(line=>line.includes(',pass')));
  assert.ok(lines.some(line=>line.includes(',black,')));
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
  const bad={version:2,configuration:{...practice,exposure:0}};
  assert.throws(()=>loadStudy(JSON.stringify(bad)),/exposure/);
});
test('session round-trips the fold-back track, exposure and conditions',()=>{
  const restored=loadStudy(storeStudy(practice));
  assert.deepEqual(restored,practice);
  const {scene,camera,thresholds}=readStudy(practice);
  assert.equal(scene.kind,'waypoints');
  assert.deepEqual(scene.points,foldPoints);
  assert.deepEqual(camera,{mode:'global',exposure:6,stride:.375,start:0});
  assert.deepEqual(thresholds,defaultCriteria);
});
test('session reproduces the factory setup on first use',()=>{
  assert.deepEqual(loadStudy(null),practice);
});
test('session does not restore unknown formats or missing settings',()=>{
  assert.throws(()=>loadStudy('{"version":3}'),/different format/);
  assert.throws(()=>loadStudy('{"version":2}'),/different format/);
  assert.throws(()=>loadStudy('{"version":1}'),/different format/);
});
test('session recomputes the identical frame after save and reopen',()=>{
  const restored=loadStudy(storeStudy(practice));
  const {scene,camera}=readStudy(practice);
  const again=readStudy(restored);
  const a=develop(scene,camera);
  const b=develop(again.scene,again.camera);
  assert.deepEqual([...a.field],[...b.field]);
});
