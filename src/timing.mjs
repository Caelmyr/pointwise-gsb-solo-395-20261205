import {height} from './scene.mjs';

export function settings({mode,exposure,stride,start}) {
  if(!['global','down','up'].includes(mode)) throw new Error('Choose a shutter direction.');
  if(!Number.isFinite(exposure)||exposure<.0001||exposure>50||!Number.isFinite(stride)||stride<0||stride>5||!Number.isFinite(start)||start<0||start>50) {
    throw new Error('Enter start 0–50 ms, exposure 0.0001–50 ms and row interval 0–5 ms.');
  }
  return {mode,exposure,stride,start};
}

export function rowWindow(camera,row) {
  if(!Number.isInteger(row)||row<0||row>=height) throw new Error('This row is outside the sensor.');
  const order=camera.mode==='down'?row:camera.mode==='up'?height-1-row:0;
  const start=camera.start+order*camera.stride;
  return {start,end:start+camera.exposure};
}
