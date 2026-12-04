export const width=96;
export const height=48;

export function motion({left,speed,barWidth}) {
  if(!Number.isFinite(left)||left<-96||left>192||!Number.isFinite(speed)||Math.abs(speed)>12||!Number.isFinite(barWidth)||barWidth<.25||barWidth>32) {
    throw new Error('Use a finite start, a signed speed up to 12 px/ms, and a bar width of 0.25 to 32 px.');
  }
  return {left,speed,barWidth};
}

export function edges(scene,time) {
  const a=scene.left+time*scene.speed;
  return [a,a+scene.barWidth];
}

export function coverage(scene,time,column) {
  const [left,right]=edges(scene,time);
  return Math.max(0,Math.min(column+1,right)-Math.max(column,left));
}
