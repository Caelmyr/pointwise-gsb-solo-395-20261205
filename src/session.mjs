import {motion} from './scene.mjs';
import {settings} from './timing.mjs';
import {plateSettings} from './plate.mjs';

export const key='shutter-study/session';
// Factory form values. The scene/camera keys stay the original bench demo so
// the documented factory contract is unchanged; the plate keys ship the
// full-well workbench defaults (the supplied row-0/row-1 check setup).
export const practice={left:20,speed:1.5,barWidth:4,start:0,exposure:6,stride:.5,mode:'down',
  bench:'plate',intensity:2,well:2,drain:3};

export function readStudy(form) {
  return {scene:motion(form),camera:settings(form)};
}

export function readPlate(form) {
  return plateSettings(form);
}

export function storeStudy(form) {
  const {scene,camera}=readStudy(form);
  // Validate plate values too so a saved setup always reopens into a runnable plate.
  const plate=plateSettings(form);
  return JSON.stringify({version:1,configuration:{
    ...scene,...camera,
    bench:form.bench==='average'?'average':'plate',
    intensity:plate.intensity,
    well:plate.well,
    drain:plate.drain===null?-1:plate.drain,
  }});
}

export function loadStudy(text) {
  if(text===null) return {...practice};
  const saved=JSON.parse(text);
  if(saved?.version!==1||!saved.configuration) throw new Error('This setup uses a different format.');
  const {scene,camera}=readStudy(saved.configuration);
  const c=saved.configuration;
  const finite=(v,fallback)=>Number.isFinite(Number(v))?Number(v):fallback;
  return {
    ...practice,...scene,...camera,
    bench:c.bench==='average'?'average':'plate',
    intensity:finite(c.intensity,practice.intensity),
    well:finite(c.well,practice.well),
    drain:Number.isInteger(Number(c.drain))?Number(c.drain):practice.drain,
  };
}
