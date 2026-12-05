// Lamp schedule: the lamp emits light only while time lies inside an on-interval.
// An empty schedule means the lamp is always on. Intervals are half-open [from,to).

export function lampSchedule(intervals) {
  if(intervals===undefined||intervals===null) return [];
  if(!Array.isArray(intervals)) throw new Error('A lamp schedule is a list of on-intervals.');
  const norm=intervals.map(([from,to])=>{
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from) throw new Error('Each lamp interval needs a finite [from,to) range.');
    return [from,to];
  }).sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<norm.length;i++) {
    if(norm[i][0]<norm[i-1][1]) throw new Error('Lamp intervals must not overlap.');
  }
  return norm;
}

// Clip an exposure window [start,end) against the lamp schedule. Always-on returns the whole window.
export function litPortions(schedule,start,end) {
  if(!schedule.length) return [[start,end]];
  const cuts=[];
  for(const [from,to] of schedule) {
    const a=Math.max(from,start),b=Math.min(to,end);
    if(b>a) cuts.push([a,b]);
  }
  return cuts;
}

export function litFraction(schedule,start,end) {
  const total=litPortions(schedule,start,end).reduce((sum,[a,b])=>sum+(b-a),0);
  return end>start?total/(end-start):0;
}
