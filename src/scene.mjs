export const width=96;
export const height=48;
const MIN_X=-96;
const MAX_X=192;

export function overlapWidth(left,right,column) {
  return Math.max(0,Math.min(column+1,right)-Math.max(column,left));
}

export function motion(config={}) {
  const barWidth=Number(config.barWidth);
  if(!Number.isFinite(barWidth)||barWidth<.25||barWidth>32) {
    throw new Error('Use a bar width of 0.25 to 32 px.');
  }
  if(config.kind==='waypoints') {
    const raw=Array.isArray(config.points)?config.points:[];
    if(raw.length<2) throw new Error('Add at least two waypoints.');
    const points=raw.map(p=>Array.isArray(p)
      ?{t:Number(p[0]),x:Number(p[1])}
      :{t:Number(p?.t),x:Number(p?.x)});
    for(const {t,x} of points) {
      if(!Number.isFinite(t)||!Number.isFinite(x)) {
        throw new Error('Waypoint times and positions must be finite numbers.');
      }
      if(x<MIN_X||x>MAX_X) {
        throw new Error(`Waypoint positions must stay between ${MIN_X} and ${MAX_X} px.`);
      }
    }
    for(let i=1;i<points.length;i++) {
      if(!(points[i].t>points[i-1].t)) {
        throw new Error('Waypoint times must be finite and strictly increasing.');
      }
    }
    return {kind:'waypoints',points,barWidth};
  }
  const left=Number(config.left);
  const speed=Number(config.speed);
  if(!Number.isFinite(left)||left<MIN_X||left>MAX_X) {
    throw new Error(`Use a finite start position between ${MIN_X} and ${MAX_X} px.`);
  }
  if(!Number.isFinite(speed)||Math.abs(speed)>12) {
    throw new Error('Use a signed speed up to 12 px/ms.');
  }
  return {kind:'uniform',left,speed,barWidth};
}

export function positionAt(scene,time) {
  if(scene.kind==='uniform') return scene.left+time*scene.speed;
  const {points}=scene;
  if(time<=points[0].t) return points[0].x;
  const last=points[points.length-1];
  if(time>=last.t) return last.x;
  for(let i=0;i<points.length-1;i++) {
    const a=points[i],b=points[i+1];
    if(time>=a.t&&time<=b.t) {
      return a.x+(b.x-a.x)*(time-a.t)/(b.t-a.t);
    }
  }
}

// Ordered constant-velocity pieces. Outside the waypoint span the bar
// holds at the nearest endpoint; the uniform model is one infinite piece.
export function pieces(scene) {
  if(scene.kind==='uniform') {
    // x0 is the left edge at anchor time 0; the window itself is infinite.
    return [{label:'Uniform motion',index:0,from:-Infinity,to:Infinity,anchor:0,x0:scene.left,v:scene.speed}];
  }
  const {points}=scene;
  const out=[{
    label:`Hold before ${points[0].t} ms at ${points[0].x} px`,
    index:-1,from:-Infinity,to:points[0].t,anchor:points[0].t,x0:points[0].x,v:0,
  }];
  for(let i=0;i<points.length-1;i++) {
    const a=points[i],b=points[i+1];
    out.push({
      label:`Segment ${i+1}: ${a.t} ms → ${b.t} ms`,
      index:i,from:a.t,to:b.t,anchor:a.t,x0:a.x,v:(b.x-a.x)/(b.t-a.t),
    });
  }
  const last=points[points.length-1];
  out.push({
    label:`Hold after ${last.t} ms at ${last.x} px`,
    index:points.length-1,from:last.t,to:Infinity,anchor:last.t,x0:last.x,v:0,
  });
  return out;
}

export function edges(scene,time) {
  const left=positionAt(scene,time);
  return [left,left+scene.barWidth];
}

export function coverage(scene,time,column) {
  const [left,right]=edges(scene,time);
  return overlapWidth(left,right,column);
}
