import {develop} from './frame.mjs';
import {paint} from './raster.mjs';
import {key, loadStudy, practice, compose, storeStudy} from './session.mjs';
import {comparison} from './study.mjs';
const read=id=>document.getElementById(id);
const canvas=read('image');
let current=null;

function formValues() {
  const flashes=[...read('flash-rows').querySelectorAll('.flash-item')].map(item=>({
    start:item.querySelector('[data-field=start]').valueAsNumber,
    end:item.querySelector('[data-field=end]').valueAsNumber,
    intensity:item.querySelector('[data-field=intensity]').valueAsNumber
  }));
  return {
    mode:read('mode').value,
    illumination:read('illumination').value,
    exposure:read('exposure').valueAsNumber,
    stride:read('stride').valueAsNumber,
    start:read('start').valueAsNumber,
    left:read('left').valueAsNumber,
    speed:read('speed').valueAsNumber,
    barWidth:read('barWidth').valueAsNumber,
    flashes
  };
}

function flashRow(flash,index) {
  const item=document.createElement('div');
  item.className='flash-item';
  item.dataset.index=String(index);
  const label=document.createElement('span'); label.className='flash-tag'; label.textContent=`#${index+1}`;
  item.append(label);
  for(const [field,name,step] of [['start','Start',.001],['end','End',.001],['intensity','Strength',.1]]) {
    const wrap=document.createElement('label');
    wrap.className='flash-field';
    const caption=document.createElement('span'); caption.textContent=name;
    const input=document.createElement('input');
    input.type='number'; input.min='0'; input.step=String(step); input.required=true;
    input.value=String(flash[field]); input.dataset.field=field;
    input.setAttribute('aria-label',`Flash #${index+1} ${name.toLowerCase()} (${field==='intensity'?'strength':'ms'})`);
    wrap.append(caption,input); item.append(wrap);
  }
  const remove=document.createElement('button'); remove.type='button'; remove.className='compact remove'; remove.textContent='Remove';
  remove.addEventListener('click',()=>{item.remove(); renumberFlashes(); updateFlashVisibility(); invalidate();});
  item.append(remove);
  return item;
}

function renumberFlashes() {
  [...read('flash-rows').querySelectorAll('.flash-item')].forEach((item,index)=>{
    item.querySelector('.flash-tag').textContent=`#${index+1}`;
    item.querySelectorAll('input').forEach(input=>input.setAttribute('aria-label',`Flash #${index+1} ${input.dataset.field==='intensity'?'strength':'time'}`));
  });
}

function setFlashes(flashes) {
  read('flash-rows').replaceChildren(...flashes.map(flashRow));
  renumberFlashes(); updateFlashVisibility();
}

function addFlash(flash) {
  const container=read('flash-rows');
  const fallbackStart=Number.isFinite(read('start').valueAsNumber)?read('start').valueAsNumber:0;
  const fallbackEnd=fallbackStart+(Number.isFinite(read('exposure').valueAsNumber)?read('exposure').valueAsNumber:1);
  container.append(flashRow(flash??{start:fallbackStart,end:fallbackEnd,intensity:1},container.children.length));
  renumberFlashes(); updateFlashVisibility();
}

function updateFlashVisibility() {
  const active=read('illumination').value==='flash';
  read('flash-panel').dataset.active=String(active);
  read('flash-empty').hidden=!active||read('flash-rows').children.length>0;
  for(const input of read('flash-rows').querySelectorAll('input')) input.disabled=!active;
  read('add-flash').disabled=!active;
}

function fill(values) {
  read('mode').value=values.mode;
  read('illumination').value=values.illumination??'constant';
  for(const id of ['exposure','stride','start','left','speed','barWidth']) read(id).value=String(values[id]);
  setFlashes(values.flashes??[]);
}

function message(text,error=false) {
  const status=read('status'); status.textContent=text; status.dataset.error=String(error);
}

function format(value,digits,unit) {
  return value===null||value===undefined||!Number.isFinite(value)?'—':`${value.toFixed(digits)}${unit??''}`;
}

function describeFlashes(row) {
  const summary=read('row-flash-summary');
  const list=read('row-flashes');
  list.replaceChildren();
  if(!row) {summary.textContent='—'; return;}
  const gate=`row ${row.row} sees light only between ${format(row.start,3,' ms')} and ${format(row.end,3,' ms')}.`;
  if(!row.flashes.length) {
    summary.textContent=`${gate} No flash overlaps, so the row is black.`;
    return;
  }
  summary.textContent=`${gate} ${row.flashes.length} flash${row.flashes.length>1?'es':''} landed inside that gate; each is listed separately below.`;
  for(const flash of row.flashes) {
    const entry=document.createElement('li');
    const heading=document.createElement('b'); heading.textContent=`Flash #${flash.id}`;
    const detail=document.createElement('span');
    detail.textContent=`overlap ${format(flash.start,3,' ms')}–${format(flash.end,3,' ms')} · ${format(flash.duration,3,' ms')} of real light · mid ${format(flash.meanTime,3,' ms')} · strength ${format(flash.intensity,1,'')} · area ${format(flash.area,2,' px')} · centroid ${format(flash.centroid,2,' px')} · peak ${format(flash.peak,3,'')}`;
    entry.append(heading,detail); list.append(entry);
  }
}

function inspect() {
  const row=Number(read('row').value);
  read('row-number').value=row;
  const data=current?.rows[row];
  read('open-ms').textContent=format(data?.start,3,' ms');
  read('close-ms').textContent=format(data?.end,3,' ms');
  read('area').textContent=format(data?.area,2,' px');
  read('peak').textContent=format(data?.peak,3,'');
  read('centroid').textContent=format(data?.centroid,2,' px');
  describeFlashes(data);
  read('scanline').style.top=`${(row+.5)*100/48}%`;
  read('scanline').hidden=!current;
  read('download').disabled=!current;
  read('rows-download').disabled=!current;
  read('ready').hidden=!current;
  read('sensor-empty').hidden=Boolean(current);
}

function clearFrame() {
  current=null;
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  inspect();
}

function invalidate() {
  clearFrame();
  message('Setup edited. The old frame is no longer current; develop a new one.');
}

function render() {
  try {
    const values=formValues();
    const {scene,camera}=compose(values);
    current=develop(scene,camera);
    paint(canvas,current); inspect();
    const light=camera.illumination==='flash'?`${camera.flashes.length} flash${camera.flashes.length>1?'es':''}`:'continuous light';
    const shutter=camera.mode==='global'?'global shutter':camera.mode==='down'?'top-to-bottom readout':'bottom-to-top readout';
    message(`Developed 48 rows · ${shutter} · ${light}.`);
  } catch(error) {clearFrame(); message(error.message,true);}
}

function pngBlob() {
  return new Promise(resolve=>{
    const frame=current;
    canvas.toBlob(blob=>resolve(blob&&current===frame?blob:null),'image/png');
  });
}

function saveBlob(blob,name) {
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a'); anchor.href=url; anchor.download=name;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function csv() {
  const columns=['row','opens_ms','closes_ms','exposure_ms','light_area','centroid','peak','flash_count','flash_ids','flash_overlaps_ms','flash_mid_ms','flash_durations_ms','flash_strength','flash_area','flash_centroid','flash_peak'];
  const quote=value=>{const s=String(value??'');return /[",\n]/.test(s)?`"${s.replaceAll('"','""')}"`:s;};
  const lines=[columns.join(',')];
  for(const row of current.rows) lines.push([
    row.row,row.start,row.end,row.exposure,row.area,row.centroid??'',row.peak,row.flashes.length,
    row.flashes.map(flash=>flash.id).join(' '),
    row.flashes.map(flash=>`${flash.start}-${flash.end}`).join(' '),
    row.flashes.map(flash=>flash.meanTime).join(' '),
    row.flashes.map(flash=>flash.duration).join(' '),
    row.flashes.map(flash=>flash.intensity).join(' '),
    row.flashes.map(flash=>flash.area).join(' '),
    row.flashes.map(flash=>flash.centroid??'').join(' '),
    row.flashes.map(flash=>flash.peak).join(' ')
  ].map(quote).join(','));
  return lines.join('\n');
}

function exampleCard(item) {
  const card=document.createElement('article');
  card.className='example';
  const heading=document.createElement('h3'); heading.textContent=item.title;
  const note=document.createElement('p'); note.textContent=item.note;
  const frame=document.createElement('div'); frame.className='example-frame';
  const thumb=document.createElement('canvas'); thumb.width=96; thumb.height=48; thumb.setAttribute('role','img'); thumb.setAttribute('aria-label',item.title);
  frame.append(thumb); card.append(heading,note,frame);
  const {scene,camera}=compose(item.setup);
  const image=develop(scene,camera);
  paint(thumb,image);
  const facts=document.createElement('p'); facts.className='example-facts';
  const litRows=image.rows.filter(row=>row.area>1e-9).length;
  if(camera.illumination==='flash') {
    const ids=new Set(image.rows.flatMap(row=>row.flashes.map(flash=>flash.id)));
    facts.textContent=`Lit rows: ${litRows}/48 · dark rows: ${48-litRows} · flashes on frame: ${ids.size}`;
  } else {
    facts.textContent=`Lit rows: ${litRows}/48 · continuous light`;
  }
  card.append(facts);
  const actions=document.createElement('div'); actions.className='example-actions';
  const open=document.createElement('button'); open.type='button'; open.textContent='Load in workbench';
  open.addEventListener('click',()=>{
    fill(item.setup); clearFrame();
    message(`Loaded “${item.title}”. Develop it to inspect and download the frame.`);
    read('render').focus();
  });
  actions.append(open);
  const download=document.createElement('button'); download.type='button'; download.textContent='Download PNG';
  download.addEventListener('click',()=>thumb.toBlob(blob=>{if(blob) saveBlob(blob,`shutter-${item.id}.png`);},'image/png'));
  actions.append(download);
  card.append(actions);
  return card;
}

function rowFromPointer(event) {
  const rect=canvas.getBoundingClientRect();
  const fraction=Math.min(.9999,Math.max(0,(event.clientY-rect.top)/rect.height));
  return Math.floor(fraction*48);
}

read('settings').addEventListener('input',event=>{
  if(event.target.id==='illumination') {
    if(event.target.value==='flash'&&!read('flash-rows').children.length) addFlash();
    updateFlashVisibility();
  }
  if(event.target.closest('.flash-item')) updateFlashVisibility();
  invalidate();
});
read('settings').addEventListener('submit',event=>{event.preventDefault(); render();});
read('row').addEventListener('input',inspect);
read('image').addEventListener('pointerdown',event=>{
  read('row').value=String(rowFromPointer(event));
  inspect();
});
read('add-flash').addEventListener('click',()=>{addFlash(); invalidate();});
read('save').addEventListener('click',()=>{
  try {
    localStorage.setItem(key,storeStudy(formValues()));
    message('Saved the camera setup and flashes. Open saved recomputes this exact frame.');
  } catch(error) {message(error.message,true);}
});
read('open').addEventListener('click',()=>{
  try {
    const values=loadStudy(localStorage.getItem(key));
    fill(values);
    const {scene,camera}=compose(values);
    current=develop(scene,camera);
    paint(canvas,current); inspect();
    message('Opened the saved setup and recomputed the same frame.');
  } catch(error) {message(error.message,true);}
});
read('download').addEventListener('click',()=>{pngBlob().then(blob=>{if(blob) saveBlob(blob,'shutter-study.png');});});
read('rows-download').addEventListener('click',()=>{
  if(!current) return;
  saveBlob(new Blob([csv()],{type:'text/csv'}),'shutter-rows.csv');
});

for(const item of comparison) read('examples').append(exampleCard(item));
fill(practice); inspect();
