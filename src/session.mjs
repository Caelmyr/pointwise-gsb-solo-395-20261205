import {motion} from './scene.mjs';
import {settings} from './timing.mjs';

export const key='shutter-study/session';
export const practice={left:20,speed:1.5,barWidth:4,start:0,exposure:6,stride:.5,mode:'down'};

export function readStudy(form) {
  return {scene:motion(form),camera:settings(form)};
}

export function storeStudy(form) {
  const {scene,camera}=readStudy(form);
  return JSON.stringify({version:1,configuration:{...scene,...camera}});
}

export function loadStudy(text) {
  if(text===null) return {...practice};
  const saved=JSON.parse(text);
  if(saved?.version!==1||!saved.configuration) throw new Error('This setup uses a different format.');
  const {scene,camera}=readStudy(saved.configuration);
  return {...scene,...camera};
}
