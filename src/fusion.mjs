import {height,width} from './scene.mjs';

export const PROJECTION_TOLERANCE=1e-6;

// Move a row's measured centroid from its light-weighted evidence time to t0
// using the same known signed speed. Returns null when the row has no light evidence.
export function projectCentroid(row,t0,speed) {
  if(row.centroid===null||row.evidenceTime===null) return null;
  return row.centroid+speed*(t0-row.evidenceTime);
}

function sourceOf(frameRow,t0,speed) {
  if(!frameRow) return null;
  return {
    state:frameRow.state,
    cropped:frameRow.cropped,
    truncated:frameRow.truncated,
    area:frameRow.area,
    centroid:frameRow.centroid,
    evidenceTime:frameRow.evidenceTime,
    start:frameRow.start,
    end:frameRow.end,
    projectedCentroid:projectCentroid(frameRow,t0,speed)
  };
}

// Align two lamp-aware frames of the same motion to one reference time and cross-check every row.
export function fuse(frameA,frameB,scene,t0,tolerance=PROJECTION_TOLERANCE) {
  if(frameA.height!==height||frameB.height!==height) throw new Error('Both frames must cover the same sensor.');
  const rows=[];
  for(let row=0;row<height;row++) {
    const a=frameA.rows[row],b=frameB.rows[row];
    const sourceA=sourceOf(a,t0,scene.speed);
    const sourceB=sourceOf(b,t0,scene.speed);
    const aLit=a.state!=='unlit',bLit=b.state!=='unlit';
    const sources=[];
    if(aLit) sources.push('A');
    if(bLit) sources.push('B');
    let status,residual=null;
    const xA=sourceA.projectedCentroid,xB=sourceB.projectedCentroid;
    if(!aLit&&!bLit) status='unproven';
    else if(a.area===0&&b.area===0) {
      // Both windows were lamp-lit and both saw nothing: genuine mutually proven darkness.
      status=(aLit&&bLit)?'proven-dark':'dark-single';
    }
    else if(aLit&&bLit&&xA!==null&&xB!==null) {
      if(a.cropped||b.cropped||a.truncated||b.truncated) status='cropped';
      else {
        residual=Math.abs(xA-xB);
        status=residual>tolerance?'conflict':'confirmed';
      }
    } else {
      // Only one frame carries a light centroid; a dark-on-lit neighbor gives no position to check.
      const lit=aLit?a:b;
      status=(lit.cropped||lit.truncated)?'cropped':'single-lit';
    }
    // The projected field is rebuilt from the readings themselves, not from hidden truth.
    let centroidAtT0=null;
    if(xA!==null&&xB!==null) centroidAtT0=(xA+xB)/2;
    else if(xA!==null) centroidAtT0=xA;
    else if(xB!==null) centroidAtT0=xB;
    rows.push({row,status,sources,residual,sourceA,sourceB,centroidAtT0});
  }
  return {t0,speed:scene.speed,barWidth:scene.barWidth,width,height,rows};
}

// Re-checking after a reference-time change is simply a fresh fuse; readings are untouched.
export function recheck(frameA,frameB,scene,t0,tolerance=PROJECTION_TOLERANCE) {
  return fuse(frameA,frameB,scene,t0,tolerance);
}

const EVIDENCE=new Set(['confirmed','single-lit','cropped','proven-dark','dark-single','conflict']);

function longestRun(rows) {
  let best={from:0,to:-1,length:0},cur={from:0,to:-1,length:0};
  for(const r of rows) {
    if(EVIDENCE.has(r.status)) {
      if(cur.length===0) cur={from:r.row,to:r.row,length:1};
      else {cur.to=r.row;cur.length++;}
      if(cur.length>best.length) best={...cur};
    } else cur={from:0,to:-1,length:0};
  }
  return best;
}

// Decide whether a short reshoot range is worth spending. Unproven rows outrank rows only
// one frame can support; a contiguous range that bridges the widest gap is preferred.
export function reshootPlan(fused,{budgetRows=6,minSpan=12}={}) {
  const scoreOf=r=>r.status==='unproven'?2:r.sources.length===1?1:0;
  const run=longestRun(fused.rows);
  let best={from:null,to:null,score:-1,distance:Infinity,gain:[]};
  for(let from=0;from+budgetRows<=height;from++) {
    const window=fused.rows.slice(from,from+budgetRows);
    const gain=window.map(r=>({row:r.row,status:r.status,score:scoreOf(r)}));
    const score=gain.reduce((sum,g)=>sum+g.score,0);
    // Tie-break toward the window nearest the widest usable run.
    const distance=run.length?Math.min(Math.abs(from-run.to-1),Math.abs((from+budgetRows-1)-run.from+1)):0;
    if(score>best.score||(score===best.score&&distance<best.distance)) best={from,to:from+budgetRows-1,score,distance,gain};
  }
  const decision=run.length>=minSpan?'deliver-partial':'reshoot';
  return {
    decision,
    budgetRows,
    minSpan,
    widestEvidenceRun:run,
    recommendedWindow:{from:best.from,to:best.to,score:best.score,gain:best.gain.filter(g=>g.score>0)},
    reason:decision==='deliver-partial'
      ?`A ${run.length}-row evidence run already meets the ${minSpan}-row span; deliver the partial result first and keep the reshoot window advisory.`
      :`No ${minSpan}-row evidence run exists (widest is ${run.length}); spend the short reshoot range on rows ${best.from}–${best.to}.`
  };
}

// Reference-time field reconstructed purely from projected readings, for the annotated PNG.
export function referenceField(fused) {
  const field=new Float64Array(width*height);
  for(const r of fused.rows) {
    if(r.centroidAtT0===null) continue;
    const half=fused.barWidth/2;
    const [left,right]=[r.centroidAtT0-half,r.centroidAtT0+half];
    const keys=field.subarray(r.row*width,(r.row+1)*width);
    for(let x=0;x<width;x++) keys[x]=Math.max(0,Math.min(x+1,right)-Math.max(x,left));
  }
  return field;
}
