import {height,width,edges} from './scene.mjs';
import {rowWindow} from './timing.mjs';
import {integrated} from './aperture.mjs';
import {rowReadings} from './frame.mjs';
import {lampSchedule,litPortions} from './lamp.mjs';

const CROP_TOLERANCE=1e-7;
// Rows whose full-width area falls under this fraction are treated as edge cropping even
// when the geometric edge sits a few thousandths of a pixel inside the sensor.
const CROP_AREA_FRACTION=.999;

// Spatial cropping means a bar with real signal crosses a sensor edge at the evidence time.
// A dark row carries no bar to crop. When the lamp truncated the window, a small area is
// expected even fully on-screen, so only the geometric edge test applies there.
function barIsCropped(scene,evidenceTime,area,truncated) {
  if(evidenceTime===null||area===0) return false;
  const [left,right]=edges(scene,evidenceTime);
  const geometric=left<CROP_TOLERANCE||right>width-CROP_TOLERANCE;
  if(truncated) return geometric;
  return geometric||area<scene.barWidth*CROP_AREA_FRACTION;
}

// Develop one real frame with an explicit lamp schedule. Rows that never saw light
// stay at zero and are marked unlit, so a black pixel is never mistaken for proof.
export function capture(scene,camera,lamp=[]) {
  const schedule=lampSchedule(lamp);
  const field=new Float64Array(width*height);
  const rows=[];
  for(let row=0;row<height;row++) {
    const {start,end}=rowWindow(camera,row);
    const portions=litPortions(schedule,start,end);
    const litDuration=portions.reduce((sum,[a,b])=>sum+(b-a),0);
    const keys=field.subarray(row*width,(row+1)*width);
    for(let x=0;x<width;x++) {
      let area=0;
      for(const [a,b] of portions) area+=integrated(scene,x,a,b);
      keys[x]=end>start?area/(end-start):0;
    }
    const reading=rowReadings(keys);
    // Light-weighted mid-time of the window: where the measured centroid effectively belongs.
    const evidenceTime=litDuration===0?null:portions.reduce((sum,[a,b])=>sum+(a+b)*(b-a)/2,0)/litDuration;
    const truncated=litDuration>0&&litDuration<(end-start)-CROP_TOLERANCE;
    const cropped=barIsCropped(scene,evidenceTime,reading.area,truncated);
    const state=litDuration===0?'unlit':reading.area===0?'dark':'lit';
    rows.push({row,start,end,litDuration,state,cropped,truncated,...reading,evidenceTime});
  }
  return {width,height,mode:camera.mode,field,rows};
}
