import {zlib} from './zlib.mjs';

const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();

function crc32(bytes) {
  let c=0xffffffff;
  for(const b of bytes)c=CRC_TABLE[(c^b)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}

// Chunk layout: 4-byte payload length, 4-byte type, payload, 4-byte CRC over type+payload.
function chunk(type,payload) {
  const typeBytes=new TextEncoder().encode(type);
  const body=new Uint8Array(typeBytes.length+payload.length);
  body.set(typeBytes,0);body.set(payload,typeBytes.length);
  const out=new Uint8Array(4+body.length+4);
  const view=new DataView(out.buffer);
  view.setUint32(0,payload.length);
  out.set(body,4);
  view.setUint32(out.length-4,crc32(body));
  return out;
}

// Encode 8-bit RGBA pixel data as a single PNG. deflate is injected so the core stays dependency-free.
export function encodePng(width,height,rgba,deflate=zlib.deflate) {
  if(rgba.length!==width*height*4) throw new Error('PNG input does not match its dimensions.');
  const stride=width*4+1;
  const raw=new Uint8Array(height*stride);
  for(let y=0;y<height;y++) {
    raw[y*stride]=0;
    raw.set(rgba.subarray(y*width*4,(y+1)*width*4),y*stride+1);
  }
  const ihdr=new Uint8Array(13);
  const view=new DataView(ihdr.buffer);
  view.setUint32(0,width);view.setUint32(4,height);
  ihdr[8]=8;ihdr[9]=6;ihdr[10]=0;ihdr[11]=0;ihdr[12]=0;
  const parts=[
    new Uint8Array([137,80,78,71,13,10,26,10]),
    chunk('IHDR',ihdr),
    chunk('IDAT',deflate(raw)),
    chunk('IEND',new Uint8Array(0))
  ];
  const total=parts.reduce((sum,p)=>sum+p.length,0);
  const png=new Uint8Array(total);
  let offset=0;
  for(const p of parts){png.set(p,offset);offset+=p.length;}
  return png;
}
