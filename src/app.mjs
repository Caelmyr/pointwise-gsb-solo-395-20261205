import {develop} from './frame.mjs';
import {paint} from './raster.mjs';
import {key,loadStudy,practice,readStudy,storeStudy} from './session.mjs';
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
