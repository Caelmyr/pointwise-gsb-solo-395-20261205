import {height as sensorHeight,width as sensorWidth} from './scene.mjs';
import {referenceField} from './fusion.mjs';
import {gray} from './raster.mjs';

const GUTTER=3;
const SEP=2;
const HEADER=4;
const PANEL=HEADER+sensorHeight;
export const atlasWidth=GUTTER+sensorWidth;

const COLOR={
  black:[3,3,6],
  unproven:[80,124,210],       // blue: no real light evidence
  single:[224,160,64],         // amber: only one frame supports the row
  confirmed:[96,190,120],      // green: both frames agree
  cropped:[196,196,96],        // yellow: evidence exists but bar leaves the field
  dark:[150,150,160],          // gray: genuinely dark while lit
  darkSingle:[96,98,112],      // dim gray: only one lamp-lit frame saw darkness
  truncated:[206,128,214],     // purple: lamp filled only part of the exposure window
  conflict:[230,92,92],        // red: the two frames disagree at t0
  separator:[38,42,54],
  header:[54,60,78],
  white:[224,224,230]
};

export const LEGEND=[
  ['unproven','No coverage: lamp was off in both frames, not proven darkness'],
  ['confirmed','Both frames carry full light evidence and agree at the reference time'],
  ['single','Only one frame carries light evidence for this row'],
  ['cropped','Bar left the field: centroid/area are cropped, not full-width'],
  ['truncated','Lamp filled only part of the exposure: reading is a partial-window average'],
  ['dark','Lamp on in both frames and bar genuinely absent: a real zero-area measurement'],
  ['darkSingle','Only one lamp-lit frame saw darkness; the other frame was lamp-off'],
  ['conflict','Frames cannot be reconciled at the reference time within tolerance']
];

function gutterColor(status) {
  switch(status) {
    case 'unproven':return COLOR.unproven;
    case 'confirmed':return COLOR.confirmed;
    case 'single-lit':return COLOR.single;
    case 'cropped':return COLOR.cropped;
    case 'proven-dark':return COLOR.dark;
    case 'dark-single':return COLOR.darkSingle;
    case 'conflict':return COLOR.conflict;
    default:return COLOR.black;
  }
}

function setPixel(data,w,x,y,rgb) {
  const i=(y*w+x)*4;
  data.set([...rgb,255],i);
}

function frameGutter(row) {
  if(row.state==='unlit') return COLOR.unproven;
  if(row.state==='dark') return COLOR.dark;
  if(row.truncated) return COLOR.truncated;
  if(row.cropped) return COLOR.cropped;
  return COLOR.confirmed;
}

function paintPanel(data,panelY,title,field,frameRows,fusedRows,mode) {
  for(let x=0;x<atlasWidth;x++) for(let y=0;y<HEADER;y++) setPixel(data,atlasWidth,x,panelY+y,COLOR.header);
  // Title marker: a fixed-width white run so the panel reads as labeled even without font rendering.
  const titleWidth=Math.min(atlasWidth,12+title.length*4);
  for(let x=0;x<titleWidth;x++) setPixel(data,atlasWidth,x,panelY+1,COLOR.white);
  for(let row=0;row<sensorHeight;row++) {
    const y=panelY+HEADER+row;
    const gColor=mode==='fused'?gutterColor(fusedRows[row].status):frameGutter(frameRows[row]);
    const unproven=mode==='fused'?fusedRows[row].status==='unproven':frameRows[row].state==='unlit';
    for(let gx=0;gx<GUTTER;gx++) setPixel(data,atlasWidth,gx,y,gColor);
    for(let x=0;x<sensorWidth;x++) {
      const v=gray(field[row*sensorWidth+x]);
      let rgb=[v,v,v];
      if(unproven) rgb=[Math.round(v*.25+COLOR.unproven[0]*.75),Math.round(v*.25+COLOR.unproven[1]*.75),Math.round(v*.25+COLOR.unproven[2]*.75)];
      setPixel(data,atlasWidth,GUTTER+x,y,rgb);
    }
  }
}

// Three stacked panels (frame A, frame B, reference-time fusion) plus a legend strip.
export function buildAtlas(frameA,frameB,fused) {
  const legendRows=LEGEND.length+1;
  const atlasHeight=PANEL*3+SEP*2+legendRows;
  const data=new Uint8ClampedArray(atlasWidth*atlasHeight*4);
  for(let y=0;y<atlasHeight;y++) for(let x=0;x<atlasWidth;x++) setPixel(data,atlasWidth,x,y,COLOR.black);
  const panels=[
    {y:0,title:'Frame A down',field:frameA.field,frameRows:frameA.rows,mode:'frame'},
    {y:PANEL+SEP,title:'Frame B up',field:frameB.field,frameRows:frameB.rows,mode:'frame'},
    {y:2*(PANEL+SEP),title:`Fusion t0=${fused.t0}ms`,field:referenceField(fused),frameRows:null,mode:'fused'}
  ];
  for(const s of [PANEL,2*PANEL+SEP]) for(let y=s;y<s+SEP;y++) for(let x=0;x<atlasWidth;x++) setPixel(data,atlasWidth,x,y,COLOR.separator);
  for(const panel of panels) paintPanel(data,panel.y,panel.title,panel.field,panel.frameRows,fused.rows,panel.mode);
  let ly=PANEL*3+SEP*2;
  for(let x=0;x<atlasWidth;x++) setPixel(data,atlasWidth,x,ly,COLOR.separator);
  ly++;
  for(const [key] of LEGEND) {
    for(let gx=0;gx<GUTTER;gx++) setPixel(data,atlasWidth,gx,ly,COLOR[key]);
    for(let x=GUTTER;x<atlasWidth;x++) setPixel(data,atlasWidth,x,ly,COLOR.header);
    ly++;
  }
  return {width:atlasWidth,height:atlasHeight,data,legend:LEGEND};
}
