import {develop} from './frame.mjs';
import {paint} from './raster.mjs';
import {breakdown} from './aperture.mjs';
import {height,width} from './scene.mjs';
import {criteria,judge,measurementsCsv} from './report.mjs';
import {key,loadStudy,practice,readStudy,storeStudy} from './session.mjs';

const read=id=>document.getElementById(id);
const canvas=read('image');
let current=null; // {frame,scene,camera,thresholds,verdict}

const scalarIds=['kind','left','speed','barWidth','mode','exposure','stride','start',
  'minWidth','centroidMin','centroidMax'];

function config() {
  const base=Object.fromEntries(scalarIds.map(id=>[
    id,id==='kind'||id==='mode'?read(id).value:read(id).valueAsNumber,
  ]));
  base.points=[...document.querySelectorAll('#waypoint-list .waypoint')].map(row=>({
    t:row.querySelector('.wp-t').valueAsNumber,
    x:row.querySelector('.wp-x').valueAsNumber,
  })).filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.x));
  return base;
}

function message(text,error=false) {
  const status=read('status'); status.textContent=text; status.dataset.error=String(error);
}

function makeWaypointRow(t='',x='') {
  const row=document.createElement('div');
  row.className='waypoint';
  row.innerHTML='<input class="wp-t" type="number" step="any" placeholder="time ms" aria-label="Waypoint time ms">'
    +'<input class="wp-x" type="number" step="any" placeholder="left px" aria-label="Waypoint left edge px">'
    +'<button type="button" class="wp-del" aria-label="Remove waypoint">✕</button>';
  if(t!=='') row.querySelector('.wp-t').value=t;
  if(x!=='') row.querySelector('.wp-x').value=x;
  row.querySelector('.wp-del').addEventListener('click',()=>{
    row.remove(); invalidate(); message('Setup edited.');
  });
  row.querySelectorAll('input').forEach(input=>input.addEventListener('input',()=>{
    invalidate(); message('Setup edited.');
  }));
  return row;
}

function fillWaypoints(points) {
  const list=read('waypoint-list');
  list.replaceChildren(...points.map(p=>makeWaypointRow(p.t,p.x)));
}

function fill(values) {
  for(const id of scalarIds) if(values[id]!==undefined) read(id).value=values[id];
  fillWaypoints(values.points??[]);
  applyKind();
}

function applyKind() {
  const waypoint=read('kind').value==='waypoints';
  read('uniform-fields').hidden=waypoint;
  read('waypoint-fields').hidden=!waypoint;
}

function fmt(n,unit,digits=3) {
  return n===null||n===undefined||!Number.isFinite(n)?'—':`${Number(n).toFixed(digits)} ${unit}`;
}

function renderBreakdown(rowIndex,column) {
  const body=read('breakdown').querySelector('tbody');
  body.replaceChildren();
  if(!current) return;
  const row=current.frame.rows[rowIndex];
  const parts=breakdown(current.scene,column,row.start,row.end);
  for(const part of parts) {
    const tr=document.createElement('tr');
    const windowText=`${part.from.toFixed(3)}–${part.to.toFixed(3)}`;
    const leftText=`${part.leftFrom.toFixed(3)} → ${part.leftTo.toFixed(3)}`;
    const overlap=part.overlapStart===null?'—'
      :`${part.overlapStart.toFixed(3)}–${part.overlapEnd.toFixed(3)}`;
    for(const text of [part.label,windowText,leftText,overlap,
      part.exposure.toFixed(4),`${(part.share*100).toFixed(2)}%`]) {
      const td=document.createElement('td'); td.textContent=text; tr.append(td);
    }
    body.append(tr);
  }
}

function renderVerdict() {
  const box=read('verdict');
  box.replaceChildren();
  if(!current) {box.textContent='—'; return;}
  const {verdict}=current;
  const add=(title,items,cls)=>{
    const h=document.createElement('h4'); h.textContent=`${title} (${items.length})`; h.className=cls;
    box.append(h);
    const list=document.createElement('ul');
    if(!items.length) {
      const li=document.createElement('li'); li.className='muted'; li.textContent='none'; list.append(li);
    }
    for(const item of items) {
      const li=document.createElement('li');
      li.textContent=item.reason?`row ${item.row.row} — ${item.reason}`:`row ${item.row.row}`;
      list.append(li);
    }
    box.append(list);
  };
  add('Accepted original rows',verdict.accepted,'ok');
  add('Rejected original rows',verdict.rejected,'bad');
  add('Black rows',verdict.black,'dark');
}

function inspect() {
  const rowIndex=Number(read('row').value);
  read('row-number').value=rowIndex;
  const column=Math.max(0,Math.min(width-1,read('column').valueAsNumber||0));
  read('column').value=column;
  read('column-number').value=column;
  const data=current?.frame.rows[rowIndex];
  for(const [id,property,unit] of [['open-ms','start','ms'],['close-ms','end','ms'],
    ['area','area','px'],['centroid','centroid','px']]) {
    read(id).textContent=fmt(data?.[property],unit);
  }
  const pixel=data?current.frame.field[rowIndex*width+column]:null;
  read('pixel-value').textContent=fmt(pixel,'',4);
  read('scanline').style.top=`${(rowIndex+.5)*100/height}%`;
  read('scanline').hidden=!data;
  read('download').disabled=!current;
  read('download-csv').disabled=!current;
  renderBreakdown(rowIndex,column);
}

function invalidate() {
  current=null;
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  read('verdict').replaceChildren();
  inspect();
}

function render() {
  try {
    const form=config();
    const {scene,camera,thresholds}=readStudy(form);
    const frame=develop(scene,camera);
    const verdict=judge(frame.rows,thresholds);
    current={frame,scene,camera,thresholds,verdict};
    paint(canvas,frame);
    renderVerdict();
    inspect();
    message(`Developed ${height} rows with ${camera.mode==='global'?'a global shutter':camera.mode==='down'?'top-to-bottom readout':'bottom-to-top readout'}.`);
  } catch(error) {invalidate(); message(error.message,true);}
}

function rejudge() {
  if(!current) return;
  try {
    current.thresholds=criteria(config());
    current.verdict=judge(current.frame.rows,current.thresholds);
    renderVerdict();
    message('Thresholds changed: the current pixels were re-judged; the PNG is unchanged.');
  } catch(error) {message(error.message,true);}
}

function download(filename,content,mime) {
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const anchor=document.createElement('a');
  anchor.href=url; anchor.download=filename; anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

read('kind').addEventListener('change',()=>{applyKind(); invalidate(); message('Setup edited.');});
read('add-waypoint').addEventListener('click',()=>{
  read('waypoint-list').append(makeWaypointRow());
  invalidate(); message('Setup edited.');
});
read('settings').addEventListener('input',()=>{
  invalidate(); message('Setup edited.');
});
read('settings').addEventListener('submit',event=>{event.preventDefault(); render();});
read('criteria-form').addEventListener('input',rejudge);
read('criteria-form').addEventListener('submit',event=>event.preventDefault());
read('row').addEventListener('input',inspect);
read('column').addEventListener('input',inspect);
canvas.addEventListener('click',event=>{
  const rect=canvas.getBoundingClientRect();
  const rowIndex=Math.max(0,Math.min(height-1,Math.floor((event.clientY-rect.top)/rect.height*height)));
  read('row').value=rowIndex; inspect();
});
read('save').addEventListener('click',()=>{
  try {localStorage.setItem(key,storeStudy(config())); message('Saved the track, exposure and acceptance conditions.');}
  catch(error) {message(error.message,true);}
});
read('open').addEventListener('click',()=>{
  try {
    fill(loadStudy(localStorage.getItem(key)));
    invalidate();
    render();
    message('Opened the saved setup and recomputed the frame from the same track and conditions.');
  } catch(error) {message(error.message,true);}
});
read('download').addEventListener('click',()=>{
  if(!current) return;
  const frame=current.frame;
  canvas.toBlob(blob=>{
    if(!blob||current?.frame!==frame) return;
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url; anchor.download='shutter-study.png'; anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  },'image/png');
});
read('download-csv').addEventListener('click',()=>{
  if(!current) return;
  download('shutter-study-measurements.csv',
    measurementsCsv(current.frame.rows,current.verdict),'text/csv');
});

fill(practice);
render();
