import {coverage} from './scene.mjs';
import {flashWindows} from './flash.mjs';

function accumulate(scene,column,start,end) {
  if(end<=start) return 0;
  if(scene.speed===0) return (end-start)*coverage(scene,start,column);
  const {left,speed,barWidth}=scene;
  const crossing=[column,column+1].flatMap(edge=>[(edge-left)/speed,(edge-left-barWidth)/speed]);
  const knots=[start,...crossing.filter(t=>t>start&&t<end).sort((a,b)=>a-b),end];
  let area=0;
  for(let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    area+=(b-a)*(coverage(scene,a,column)+coverage(scene,b,column))/2;
  }
  return Math.min(end-start,Math.max(0,area));
}

export function integrated(scene,column,start,end) {
  return accumulate(scene,column,start,end);
}

// The native exposure of one pixel is the strength-weighted motion integral over
// each lit sub-interval that truly lies inside the row's own open-to-close gate.
export function exposed(scene,column,open,close,flashes) {
  const contributions=flashWindows(open,close,flashes).map(flash=>{
    const native=accumulate(scene,column,flash.start,flash.end);
    return {...flash,native,value:native*flash.intensity};
  });
  const value=contributions.reduce((sum,item)=>sum+item.value,0);
  return {value,area:value,contributions};
}
