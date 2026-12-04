import {develop} from './frame.mjs';
import {paint} from './raster.mjs';
import {buildPlate, plateSettings, cellLedger, VARIANTS} from './plate.mjs';
import {key,loadStudy,practice,readStudy,storeStudy} from './session.mjs';

const W=96,H=48;
const read=id=>document.getElementById(id);
const inputIds=Object.keys(practice);
const averageCanvas=read('image');
const plateCanvases={};
document.querySelectorAll('.plate-canvas').forEach(canvas=>{plateCanvases[canvas.dataset.variant]=canvas;});

let averageFrame=null;
let plateFrame=null;
const selection={row:0,col:0};

// The two handed-down acceptance setups from the brief, used as one-click presets
// and as the factory first frame.
const SCENARIO_A={bench:'plate',mode:'down',exposure:2,stride:1,start:0,left:0,speed:0.5,barWidth:1.5,intensity:2,well:2,drain:3};
const SCENARIO_C={bench:'plate',mode:'global',exposure:2,stride:1,start:0,left:93.5,speed:0.5,barWidth:2.5,intensity:4,well:2,drain:-1};

const VARIANT_META={
  reference:{name:'参考图 · 无横流只截满阱',dot:'dot-reference'},
  left:{name:'向左横流 ←',dot:'dot-left'},
  right:{name:'向右横流 →',dot:'dot-right'},
};

function config() {
  return Object.fromEntries(inputIds.map(id=>{
    const el=read(id);
    return [id,el.tagName==='SELECT'?el.value:el.valueAsNumber];
  }));
}
function fill(values) {
  for(const [id,value] of Object.entries(values)) {
    const el=read(id);
    if(el && value!==undefined && value!==null) el.value=value;
  }
}
function message(text,error=false) {
  const status=read('status');
  status.textContent=text;
  status.dataset.error=String(error);
}
function fmt(n) {
  if(!Number.isFinite(n)) return '—';
  if(Math.abs(n)<5e-13) return '0';
  return n.toFixed(4).replace(/\.?0+$/,'');
}

/* ---------------- original average-brightness bench ---------------- */

function inspectAverage() {
  const row=Number(read('row').value);
  read('row-number').value=row;
  const data=averageFrame?.rows[row];
  const format=(n,unit)=>n===null||n===undefined?'—':`${n.toFixed(3)} ${unit}`;
  for(const [id,property,unit] of [['open-ms','start','ms'],['close-ms','end','ms'],['area','area','px'],['centroid','centroid','px']]) {
    read(id).textContent=format(data?.[property],unit);
  }
  read('scanline').style.top=`${(row+.5)*100/H}%`;
  read('scanline').hidden=!data;
  read('download').disabled=!averageFrame;
}
function invalidateAverage() {
  averageFrame=null;
  averageCanvas.getContext('2d').clearRect(0,0,averageCanvas.width,averageCanvas.height);
  inspectAverage();
}

/* ---------------- full-well plate bench ---------------- */

function populateDrainOptions() {
  const select=read('drain');
  for(let x=0;x<W;x++) {
    const option=document.createElement('option');
    option.value=String(x);
    option.textContent=`第 ${x} 列`;
    select.appendChild(option);
  }
}
function syncBenchViews() {
  const plateOn=read('bench').value==='plate';
  read('average-view').hidden=plateOn;
  read('plate-view').hidden=!plateOn;
  read('plate-fields').hidden=!plateOn;
}
function paintPlateMaps() {
  for(const id of VARIANTS) paint(plateCanvases[id],{width:W,height:H,field:plateFrame.variants[id].color});
}
function updateMarkers() {
  document.querySelectorAll('.map-card').forEach(card=>{
    const mark=card.querySelector('.cell-mark');
    mark.hidden=false;
    mark.style.left=`${selection.col/W*100}%`;
    mark.style.top=`${selection.row/H*100}%`;
    mark.style.width=`${100/W}%`;
    mark.style.height=`${100/H}%`;
  });
}
function selectCell(row,col) {
  selection.row=Math.max(0,Math.min(H-1,Math.round(Number(row)||0)));
  selection.col=Math.max(0,Math.min(W-1,Math.round(Number(col)||0)));
  read('plate-row').value=selection.row;
  read('plate-col').value=selection.col;
  read('plate-row-number').textContent=selection.row;
  read('plate-col-number').textContent=selection.col;
  updateMarkers();
  renderPlateInspection();
}
function fateDescription(c) {
  const well=plateFrame?.plate.well;
  switch(c.fate) {
    case 'keep': return {main:'留在本格',sub:'没有超过满阱'};
    case 'clip': return {main:'满阱截顶丢弃',sub:`超过满阱 ${fmt(well)} 的部分不参与横流`};
    case 'move': return {main:`移给第 ${c.target} 格`,sub:'下一格把移入与自己的入射一起算'};
    case 'to-drain': return {main:`移向排漏列第 ${c.drain} 格`,sub:'到达排漏列即消失，不再后传'};
    case 'drain': return {main:`排漏列第 ${c.drain} 格吸收`,sub:`本格入射 ${fmt(c.incident)} ＋ 前格流入 ${fmt(c.incoming)}`};
    case 'boundary': return {main:`流出相机${c.side==='left'?'左':'右'}边界`,sub:'边界外流单独计一列'};
    default: return {main:'—',sub:''};
  }
}
function renderCellLedger() {
  const body=read('cell-ledger-body');
  body.innerHTML=VARIANTS.map(id=>{
    const c=cellLedger(plateFrame,id,selection.row,selection.col);
    const fate=fateDescription(c);
    const meta=VARIANT_META[id];
    return `<tr data-variant="${id}">`+
      `<td class="variant-name"><span class="dot ${meta.dot}"></span>${meta.name}</td>`+
      `<td>${fmt(c.incident)}</td>`+
      `<td>${fmt(c.incoming)}</td>`+
      `<td><b>${fmt(c.retained)}</b></td>`+
      `<td class="fate-cell">${fate.main}${fate.sub?`<span class="sub">${fate.sub}</span>`:''}</td>`+
      `<td>${fmt(c.outgoing)}</td></tr>`;
  }).join('');
}
function renderBalance() {
  const body=read('balance-body');
  body.innerHTML=VARIANTS.map(id=>{
    const t=plateFrame.variants[id].rows[selection.row].totals;
    const diff=id==='reference'
      ? t.incident-t.retained-t.clipped
      : t.incident-t.retained-t.drained-t.boundary;
    const tol=1e-9*Math.max(1,Math.abs(t.incident),Math.abs(t.retained))+1e-9;
    const status=Math.abs(diff)<=tol
      ? '<span class="ok-badge">四数对得上 ✓</span>'
      : `<span class="bad-badge">差额 ${fmt(diff)}</span>`;
    const meta=VARIANT_META[id];
    return `<tr data-variant="${id}">`+
      `<td class="variant-name"><span class="dot ${meta.dot}"></span>${meta.name}</td>`+
      `<td>${fmt(t.incident)}</td><td>${fmt(t.retained)}</td><td>${fmt(t.clipped)}</td>`+
      `<td>${fmt(t.drained)}</td><td>${fmt(t.boundary)}</td><td>${status}</td></tr>`;
  }).join('');
}
function eventText(ev) {
  switch(ev.kind) {
    case 'flow':
      return `第 ${ev.from} 格 → 第 ${ev.to} 格：<b>${fmt(ev.amount)}</b> 电荷`;
    case 'drain':
      return `排漏列第 ${ev.column} 格消失：<b>${fmt(ev.amount)}</b> 电荷（本格入射 ${fmt(ev.own)} ＋ 前格流入 ${fmt(ev.incoming)}）`;
    case 'boundary':
      return `第 ${ev.from} 格 → 相机${ev.side==='left'?'左':'右'}边界外（单列）：<b>${fmt(ev.amount)}</b> 电荷`;
    case 'clip':
      return `第 ${ev.from} 格超过满阱截顶：<b>${fmt(ev.amount)}</b> 电荷`;
    default:
      return '';
  }
}
function renderTrace() {
  for(const id of ['left','right']) {
    const ol=read(`trace-${id}`);
    const events=plateFrame.variants[id].rows[selection.row].events;
    ol.innerHTML=events.length
      ? events.map(ev=>`<li>${eventText(ev)}</li>`).join('')
      : '<li class="empty">该行没有电荷移动、排漏或边界流出。</li>';
  }
}
function renderMapTags() {
  for(const id of VARIANTS) {
    const v=plateFrame.variants[id];
    let incident=0,retained=0,drained=0,boundary=0,clipped=0;
    for(const row of v.rows) {
      const t=row.totals;
      incident+=t.incident; retained+=t.retained; drained+=t.drained; boundary+=t.boundary; clipped+=t.clipped;
    }
    const tag=document.querySelector(`[data-map-tag="${id}"]`);
    if(id==='reference') tag.textContent=`全片 留下 ${fmt(retained)} · 截顶 ${fmt(clipped)}`;
    else tag.textContent=`全片 留下 ${fmt(retained)} · 排漏 ${fmt(drained)} · 界外 ${fmt(boundary)}`;
  }
}
function renderPlateInspection() {
  read('cell-coord').textContent=`第 ${selection.row} 行 · 第 ${selection.col} 列（编号从 0 起）`;
  read('balance-row').textContent=selection.row;
  read('trace-row').textContent=selection.row;
  read('plate-row-number').textContent=selection.row;
  read('plate-col-number').textContent=selection.col;
  if(!plateFrame) {
    read('cell-ledger-body').innerHTML='<tr><td colspan="6" class="empty-cell">Develop the plate to inspect a cell.</td></tr>';
    read('balance-body').innerHTML='<tr><td colspan="7" class="empty-cell">Develop the plate to reconcile a row.</td></tr>';
    read('trace-left').innerHTML='<li class="empty">—</li>';
    read('trace-right').innerHTML='<li class="empty">—</li>';
    document.querySelectorAll('[data-map-tag]').forEach(tag=>{tag.textContent='—';});
    document.querySelectorAll('.cell-mark').forEach(mark=>{mark.hidden=true;});
    return;
  }
  renderCellLedger();
  renderBalance();
  renderTrace();
  renderMapTags();
}
function invalidatePlate() {
  plateFrame=null;
  for(const canvas of Object.values(plateCanvases)) {
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  }
  renderPlateInspection();
}

/* ---------------- develop / save / open / download ---------------- */

function render() {
  try {
    const cfg=config();
    const {scene,camera}=readStudy(cfg);
    if(cfg.bench==='plate') {
      const plate=plateSettings(cfg);
      plateFrame=buildPlate(scene,camera,plate);
      paintPlateMaps();
      updateMarkers();
      renderPlateInspection();
      message(`满阱试片已重算：${H} 行 × ${W} 格；光强 ${fmt(plate.intensity)} 电荷/ms，满阱 ${fmt(plate.well)}，排漏 ${plate.drain===null?'关闭':`第 ${plate.drain} 列`}。`);
    } else {
      averageFrame=develop(scene,camera);
      paint(averageCanvas,averageFrame);
      inspectAverage();
      message(`Developed ${H} rows with ${camera.mode==='global'?'a global shutter':camera.mode==='down'?'top-to-bottom readout':'bottom-to-top readout'}.`);
    }
  } catch(error) {
    if(read('bench').value==='plate') invalidatePlate();
    else invalidateAverage();
    message(error.message,true);
  }
}

function downloadCanvas(canvas,filename) {
  canvas.toBlob(blob=>{
    if(!blob) return;
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url; anchor.download=filename;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  },'image/png');
}

read('settings').addEventListener('submit',event=>{event.preventDefault(); render();});
read('settings').addEventListener('input',event=>{
  if(event.target.id==='bench') return; // bench switch has its own handler
  message('Setup edited. Develop a new frame. 设置已修改，点 “Develop frame · 重算”。');
  if(read('bench').value==='plate') invalidatePlate();
  else invalidateAverage();
});
read('bench').addEventListener('change',()=>{syncBenchViews(); render();});
read('row').addEventListener('input',inspectAverage);
read('plate-row').addEventListener('input',event=>selectCell(Number(event.target.value),selection.col));
read('plate-col').addEventListener('input',event=>selectCell(selection.row,Number(event.target.value)));

for(const [id,canvas] of Object.entries(plateCanvases)) {
  canvas.addEventListener('click',event=>{
    const rect=canvas.getBoundingClientRect();
    const col=Math.floor((event.clientX-rect.left)/rect.width*W);
    const row=Math.floor((event.clientY-rect.top)/rect.height*H);
    selectCell(row,col);
  });
  canvas.addEventListener('keydown',event=>{
    const moves={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]};
    const move=moves[event.key];
    if(!move) return;
    event.preventDefault();
    selectCell(selection.row+move[0],selection.col+move[1]);
  });
}
document.querySelectorAll('.map-download').forEach(button=>{
  button.addEventListener('click',()=>{
    if(!plateFrame) return;
    downloadCanvas(plateCanvases[button.dataset.download],`shutter-study-plate-${button.dataset.download}.png`);
  });
});
read('download').addEventListener('click',()=>{
  if(!averageFrame) return;
  downloadCanvas(averageCanvas,'shutter-study.png');
});
read('save').addEventListener('click',()=>{
  try {
    localStorage.setItem(key,storeStudy(config()));
    message('Saved the camera setup. 已保存当前设置，可用 Open saved 按原设置重新打开。');
  } catch(error) { message(error.message,true); }
});
read('open').addEventListener('click',()=>{
  try {
    const values=loadStudy(localStorage.getItem(key));
    fill(values);
    syncBenchViews();
    selectCell(0,0);
    render();
    message('Opened the saved setup and recomputed a frame. 已按原设置重新打开并重算。');
  } catch(error) { message(error.message,true); }
});
function applyPreset(preset) {
  fill({...practice,...preset});
  syncBenchViews();
  selectCell(0,0);
  render();
}
read('preset-a').addEventListener('click',()=>applyPreset(SCENARIO_A));
read('preset-c').addEventListener('click',()=>applyPreset(SCENARIO_C));

/* ---------------- boot: the handed-down row-check setup ---------------- */
populateDrainOptions();
fill({...practice,...SCENARIO_A});
syncBenchViews();
inspectAverage();
selectCell(0,0);
render();

// Small automation/verification surface (also handy in the browser console).
window.ShutterStudy={
  W,H,
  config,fill,render,selectCell,applyPreset,
  presets:{a:SCENARIO_A,c:SCENARIO_C},
  buildPlate:(cfg)=>{
    const {scene,camera}=readStudy(cfg);
    return buildPlate(scene,camera,plateSettings(cfg));
  },
  get plateFrame(){return plateFrame;},
  get averageFrame(){return averageFrame;},
  get selection(){return {...selection};},
};
