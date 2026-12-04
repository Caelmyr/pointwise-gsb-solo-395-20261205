import {height, width} from './scene.mjs';
import {rowWindow} from './timing.mjs';
import {integrated, exposed} from './aperture.mjs';
import {flashWindows} from './flash.mjs';

export function rowReadings(pixels) {
  let area=0,moment=0,peak=0;
  for(const [x,value] of pixels.entries()) {
    area+=value;
    moment+=(x+.5)*value;
    peak=Math.max(peak,value);
  }
  return {area,centroid:area?moment/area:null,peak};
}

export function develop(scene,camera) {
  if(camera.illumination==='flash') return developFlash(scene,camera);
  const field=new Float64Array(width*height);
  const rows=[];
  for(let row=0;row<height;row++) {
    const {start,end}=rowWindow(camera,row);
    const keys=field.subarray(row*width,(row+1)*width);
    for(let x=0;x<width;x++) keys[x]=integrated(scene,x,start,end)/(end-start);
    rows.push({row,start,end,exposure:end-start,...rowReadings(keys),flashes:[]});
  }
  return {width,height,rows,field};
}

export function developFlash(scene,camera) {
  const field=new Float64Array(width*height);
  const rows=[];
  const window=camera.exposure;
  for(let row=0;row<height;row++) {
    const {start,end}=rowWindow(camera,row);
    const keys=field.subarray(row*width,(row+1)*width);
    const lit=flashWindows(start,end,camera.flashes);
    const samples=new Map(lit.map(flash=>[flash.id,new Float64Array(width)]));
    let area=0,moment=0,peak=0;
    for(let x=0;x<width;x++) {
      const {value,contributions}=exposed(scene,x,start,end,camera.flashes);
      keys[x]=value/window;
      area+=keys[x]; moment+=(x+.5)*keys[x]; peak=Math.max(peak,keys[x]);
      for(const item of contributions) samples.get(item.id)[x]+=item.value/window;
    }
    const flashes=lit.map(flash=>{
      const measured=rowReadings(samples.get(flash.id));
      return {
        id: flash.id,
        start: flash.start,
        end: flash.end,
        duration: flash.duration,
        meanTime: (flash.start + flash.end) / 2,
        intensity: flash.intensity,
        ...measured
      };
    });
    rows.push({row,start,end,exposure:window,area,centroid:area?moment/area:null,peak,flashes});
  }
  return {width,height,rows,field};
}
