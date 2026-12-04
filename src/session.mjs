import {motion} from './scene.mjs';
import {settings} from './timing.mjs';
import {criteria,defaultCriteria} from './report.mjs';

export const key='shutter-study/session';
export const practice={
  kind:'waypoints',
  left:0.5,
  speed:0,
  barWidth:4,
  points:[
    {t:0,x:0.5},{t:1.5,x:-5.5},{t:3,x:0.5},{t:4.5,x:4.5},
    {t:6,x:0.5},{t:15.5,x:110.5},{t:24,x:110.5},
  ],
  start:0,
  exposure:6,
  stride:0.375,
  mode:'global',
  minWidth:defaultCriteria.minWidth,
  centroidMin:defaultCriteria.centroidMin,
  centroidMax:defaultCriteria.centroidMax,
};

export function readStudy(form) {
  const scene=motion(form);
  const camera=settings(form);
  const thresholds=criteria(form);
  return {scene,camera,thresholds};
}

export function storeStudy(form) {
  const {scene,camera,thresholds}=readStudy(form);
  // Keep the uniform-mode fields too, so the same document round-trips exactly
  // even while the active motion model is the waypoint track.
  const configuration={
    kind:scene.kind,
    left:Number(form.left),
    speed:Number(form.speed),
    barWidth:scene.barWidth,
    ...(scene.kind==='waypoints'?{points:scene.points}:{}),
    ...camera,
    ...thresholds,
  };
  return JSON.stringify({version:2,configuration});
}

export function loadStudy(text) {
  if(text===null) return {...practice};
  const saved=JSON.parse(text);
  if(saved?.version!==2||!saved.configuration) throw new Error('This setup uses a different format.');
  const config=saved.configuration;
  readStudy(config); // validates the full document before refilling the form
  return {
    kind:config.kind,
    left:config.left,
    speed:config.speed,
    barWidth:config.barWidth,
    ...(config.kind==='waypoints'?{points:config.points}:{}),
    start:config.start,
    exposure:config.exposure,
    stride:config.stride,
    mode:config.mode,
    minWidth:config.minWidth,
    centroidMin:config.centroidMin,
    centroidMax:config.centroidMax,
  };
}
