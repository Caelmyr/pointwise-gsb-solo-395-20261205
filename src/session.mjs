import {motion} from './scene.mjs';
import {settings} from './timing.mjs';
import {lighting} from './flash.mjs';

export const key='shutter-study/session';

export const practice={left:20,speed:1.5,barWidth:4,start:0,exposure:6,stride:.5,mode:'down',illumination:'constant',flashes:[]};

export function readStudy(form) {
  return {scene:motion(form),camera:settings(form)};
}

export function compose(form) {
  const {scene,camera}=readStudy(form);
  const light=lighting(form);
  return {scene,camera:{...camera,illumination:light.illumination,flashes:light.flashes}};
}

export function storeStudy(form) {
  const {scene,camera}=compose(form);
  return JSON.stringify({version:1,configuration:{...scene,...camera}});
}

export function loadStudy(text) {
  if(text===null) return {...practice,flashes:[]};
  const saved=JSON.parse(text);
  if(saved?.version!==1||!saved.configuration) throw new Error('This setup uses a different format.');
  const {scene,camera}=compose(saved.configuration);
  return {...scene,...camera};
}
