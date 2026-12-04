export const defaultCriteria={minWidth:3.2,centroidMin:6,centroidMax:24};

export function criteria(form={}) {
  const minWidth=Number(form.minWidth);
  const centroidMin=Number(form.centroidMin);
  const centroidMax=Number(form.centroidMax);
  for(const value of [minWidth,centroidMin,centroidMax]) {
    if(!Number.isFinite(value)) throw new Error('Acceptance thresholds must be finite numbers.');
  }
  if(minWidth<0) throw new Error('The minimum average width cannot be negative.');
  if(!(centroidMax>centroidMin)) throw new Error('The centroid range must have a positive width.');
  return {minWidth,centroidMin,centroidMax};
}

// Acceptance is evaluated against the developed pixels only. Black rows are
// listed separately; a dark row never keeps an old centroid at the origin.
export function judge(rows,thresholds) {
  const accepted=[],rejected=[],black=[];
  for(const row of rows) {
    if(row.area===0) {
      black.push({row,reason:'black row: the bar never covered the sensor during this exposure'});
      continue;
    }
    const reasons=[];
    if(row.area<thresholds.minWidth) {
      reasons.push(`average width ${row.area.toFixed(3)} px < ${thresholds.minWidth} px`);
    }
    if(row.centroid<thresholds.centroidMin||row.centroid>thresholds.centroidMax) {
      reasons.push(`centroid ${row.centroid.toFixed(3)} px outside [${thresholds.centroidMin}, ${thresholds.centroidMax}] px`);
    }
    if(reasons.length) rejected.push({row,reason:reasons.join('; ')});
    else accepted.push({row,reason:''});
  }
  return {accepted,rejected,black};
}

function csvCell(value) {
  const text=String(value);
  return /[",\n]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;
}

export function measurementsCsv(rows,verdict) {
  const header=['row','open_ms','close_ms','average_bar_width_px','centroid_x_px','peak','status','reason'];
  const lines=[header.join(',')];
  const status=new Map();
  for(const item of verdict.accepted) status.set(item.row.row,['pass','']);
  for(const item of verdict.rejected) status.set(item.row.row,['fail',item.reason]);
  for(const item of verdict.black) status.set(item.row.row,['black',item.reason]);
  for(const row of rows) {
    const [state,reason]=status.get(row.row)??['',''];
    lines.push([
      row.row,
      row.start,
      row.end,
      row.area,
      row.centroid===null?'':row.centroid,
      row.peak,
      state,
      reason,
    ].map(csvCell).join(','));
  }
  return lines.join('\n')+'\n';
}
