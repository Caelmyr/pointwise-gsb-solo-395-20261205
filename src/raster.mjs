export function gray(value) {
  if(!Number.isFinite(value)) throw new Error('Cannot display a nonfinite sensor sample.');
  return Math.round(Math.max(0,Math.min(1,value))*255);
}

export function rgba(field,width,height) {
  if(!Number.isInteger(width)||width<1||!Number.isInteger(height)||height<1||field.length!==width*height) throw new Error('Image dimensions do not match the field.');
  const data=new Uint8ClampedArray(field.length*4);
  for(let i=0;i<field.length;i++) {
    const value=gray(field[i]);
    data.set([value,value,value,255],i*4);
  }
  return data;
}

export function paint(canvas,frame) {
  canvas.width=frame.width; canvas.height=frame.height;
  const image=new ImageData(rgba(frame.field,frame.width,frame.height),frame.width,frame.height);
  canvas.getContext('2d').putImageData(image,0,0);
}
