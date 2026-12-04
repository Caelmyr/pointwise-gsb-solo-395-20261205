import {height,width} from './scene.mjs';
import {rowWindow} from './timing.mjs';
import {integrated} from './aperture.mjs';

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
  const field=new Float64Array(width*height);
  const rows=[];
  for(let row=0;row<height;row++) {
    const {start,end}=rowWindow(camera,row);
    const keys=field.subarray(row*width,(row+1)*width);
    for(let x=0;x<width;x++) keys[x]=integrated(scene,x,start,end)/(end-start);
    rows.push({row,start,end,...rowReadings(keys)});
  }
  return {width,height,rows,field};
}
