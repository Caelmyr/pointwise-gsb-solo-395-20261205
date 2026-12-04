import {develop} from './frame.mjs';
import {paint} from './raster.mjs';
import {key,loadStudy,practice,readStudy,storeStudy} from './session.mjs';
import {APPLIED_STORAGE_KEY} from './calibrate/engine.mjs';
const read=id=>document.getElementById(id);
const inputs=Object.keys(practice);
const canvas=read('image');
let current=null;

function config() {
  return Object.fromEntries(inputs.map(id=>[id,id==='mode'?read(id).value:read(id).valueAsNumber]));
}
function fill(values) {
  for(const [id,value] of Object.entries(values)) read(id).value=value;
}
function message(text,error=false) {
  const status=read('status'); status.textContent=text; status.dataset.error=String(error);
}
function inspect() {
  const row=Number(read('row').value);
  read('row-number').value=row;
  const data=current?.rows[row];
  const format=(n,unit)=>n===null||n===undefined?'—':`${n.toFixed(3)} ${unit}`;
  for(const [id,property,unit] of [['open-ms','start','ms'],['close-ms','end','ms'],['area','area','px'],['centroid','centroid','px']]) read(id).textContent=format(data?.[property],unit);
  read('scanline').style.top=`${(row+.5)*100/48}%`;
  read('scanline').hidden=!data;
  read('download').disabled=!current;
}
function invalidate() {
  current=null; canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height); inspect();
}
function render() {
  try {
    const {scene,camera}=readStudy(config());
    current=develop(scene,camera);
    paint(canvas,current); inspect();
    message(`Developed 48 rows with ${camera.mode==='global'?'a global shutter':camera.mode==='down'?'top-to-bottom readout':'bottom-to-top readout'}.`);
  } catch(error) {invalidate(); message(error.message,true);}
}
read('settings').addEventListener('input',()=>{invalidate(); message('Setup edited.');});
read('settings').addEventListener('submit',event=>{event.preventDefault(); render();});
read('row').addEventListener('input',inspect);
read('save').addEventListener('click',()=>{
  try {localStorage.setItem(key,storeStudy(config())); message('Saved the camera setup.');}
  catch(error) {message(error.message,true);}
});
read('open').addEventListener('click',()=>{
  try {fill(loadStudy(localStorage.getItem(key))); invalidate(); message('Opened the setup. Develop it to inspect a frame.');}
  catch(error) {message(error.message,true);}
});
read('download').addEventListener('click',()=>{
  const frame=current;
  if(!frame) return;
  canvas.toBlob(blob=>{
    if(!blob||current!==frame) return;
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a'); anchor.href=url; anchor.download='shutter-study.png'; anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  },'image/png');
});
fill(practice); inspect();

// Handoff from the calibration panel: after a unique screening set passes the
// held-out C check, the panel writes the readout payload and navigates here
// with ?applied=1. We fill only the four readout fields (scene stays as in the
// form) and develop immediately so the user can keep shooting.
function consumeAppliedReadout() {
  if (!new URLSearchParams(window.location.search).has('applied')) return;
  let payload = null;
  try { payload = JSON.parse(localStorage.getItem(APPLIED_STORAGE_KEY) ?? 'null'); }
  catch (error) { message(`Applied calibration could not be read: ${error.message}`, true); return; }
  if (payload?.kind !== 'shutter-study/applied-readout' || payload.version !== 1 || !payload.camera) {
    message('No valid applied calibration payload was found; the factory setup is filled in.', true);
    return;
  }
  const {mode, exposure, stride, start} = payload.camera;
  fill({mode, exposure, stride, start});
  render();
  const labels = {global: 'a global shutter', down: 'top-to-bottom rolling ↓', up: 'bottom-to-top rolling ↑'};
  const checks = Array.isArray(payload.evidence?.validationSheets)
    ? payload.evidence.validationSheets.map(s => `${s.label} ${s.passed ? 'passed' : 'failed'}`).join(', ')
    : '';
  message(`Applied the calibrated readout — ${labels[mode] ?? mode}, opens ${start} ms, row interval ${stride} ms, exposure ${exposure} ms (${payload.fingerprint ?? 'verdict'}${checks ? `; held-out check: ${checks}` : ''}). Scene parameters are unchanged; edit the bar and develop for the next shot.`);
}
consumeAppliedReadout();
