import {coverage,overlapWidth,pieces} from './scene.mjs';

function integratePiece(piece,barWidth,column,start,end) {
  if(end<=start) return 0;
  const leftAt=t=>piece.x0+(t-piece.anchor)*piece.v;
  if(piece.v===0) return (end-start)*overlapWidth(leftAt(start),leftAt(start)+barWidth,column);
  // Crossing times of the bar's two edges with the two edges of the pixel.
  // Within this piece the left edge follows left(t)=x0+v*(t-anchor).
  const crossing=[column,column+1].flatMap(edge=>[
    piece.anchor+(edge-piece.x0)/piece.v,
    piece.anchor+(edge-piece.x0-barWidth)/piece.v,
  ]);
  const knots=[start,...crossing.filter(t=>t>start&&t<end).sort((a,b)=>a-b),end];
  let area=0;
  for(let i=1;i<knots.length;i++) {
    const a=knots[i-1],b=knots[i];
    const leftA=leftAt(a),leftB=leftAt(b);
    const coverA=overlapWidth(leftA,leftA+barWidth,column);
    const coverB=overlapWidth(leftB,leftB+barWidth,column);
    area+=(b-a)*(coverA+coverB)/2;
  }
  return Math.min(end-start,Math.max(0,area));
}

function clippedPieces(scene,start,end) {
  const out=[];
  for(const piece of pieces(scene)) {
    const from=Math.max(start,piece.from);
    const to=Math.min(end,piece.to);
    if(to>from) out.push({piece,from,to});
  }
  return out;
}

// Total time within [start,end] during which the source pixel column is
// covered by the bar. Repeated sweeps (fold-backs) all count; portions of
// the bar outside the sensor simply contribute zero.
export function integrated(scene,column,start,end) {
  if(end<=start) return 0;
  let area=0;
  for(const {piece,from,to} of clippedPieces(scene,start,end)) {
    area+=integratePiece(piece,scene.barWidth,column,from,to);
  }
  return Math.min(end-start,Math.max(0,area));
}

// Times within [start,end] at which the bar overlaps the pixel column,
// for one constant-velocity piece.
function overlapInterval(piece,barWidth,column,start,end) {
  const leftAt=t=>piece.x0+(t-piece.from)*piece.v;
  if(piece.v===0) {
    const left=leftAt(start);
    return overlapWidth(left,left+barWidth,column)>0?[start,end]:[null,null];
  }
  // The bar covers the column while its left edge lies in (column-w, column+1).
  const r1=piece.anchor+(column-barWidth-piece.x0)/piece.v;
  const r2=piece.anchor+(column+1-piece.x0)/piece.v;
  const lower=Math.max(start,Math.min(r1,r2));
  const upper=Math.min(end,Math.max(r1,r2));
  return upper>lower?[lower,upper]:[null,null];
}

// Per-trajectory-segment contribution of one source pixel, in chronological
// order. Every segment that touches the shutter window is listed, including
// ones that never overlap this pixel.
export function breakdown(scene,column,start,end) {
  if(end<=start) return [];
  return clippedPieces(scene,start,end).map(({piece,from,to})=>{
    const exposure=integratePiece(piece,scene.barWidth,column,from,to);
    const [overlapStart,overlapEnd]=overlapInterval(piece,scene.barWidth,column,from,to);
    return {
      label:piece.label,
      index:piece.index,
      from,to,
      leftFrom:piece.x0+(from-piece.anchor)*piece.v,
      leftTo:piece.x0+(to-piece.anchor)*piece.v,
      speed:piece.v,
      exposure,
      share:exposure/(end-start),
      overlapStart,
      overlapEnd,
    };
  });
}

export {coverage};
