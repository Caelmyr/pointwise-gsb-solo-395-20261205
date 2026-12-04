// Full-well test plate: unclipped incident charge per cell, then directional
// horizontal spill through finite wells toward a drain column or the array edge.
// Rows are independent; nothing ever crosses between rows.

import { width, height } from './scene.mjs';
import { rowWindow } from './timing.mjs';
import { integrated } from './aperture.mjs';

export const VARIANTS = ['reference', 'left', 'right'];
export const EPS = 1e-10;

/**
 * Validate the plate-only controls. `drain` may be -1/''/null (off) or a
 * column index in [0, width-1]. Returns the normalized settings, where
 * `drain` is `null` when the drain is switched off.
 */
export function plateSettings(form = {}) {
  const intensity = Number(form.intensity);
  const well = Number(form.well);
  let drain = form.drain;
  if (drain === '' || drain === null || drain === undefined) drain = -1;
  drain = Number(drain);

  if (!Number.isFinite(intensity) || intensity < 0 || intensity > 1e9) {
    throw new Error('光强必须是 0 到 1e9 之间的有限数值（每毫秒电荷）。');
  }
  if (!Number.isFinite(well) || well <= 0 || well > 1e12) {
    throw new Error('满阱量必须是大于 0 的有限电荷数。');
  }
  if (!Number.isInteger(drain) || drain < -1 || drain >= width) {
    throw new Error(`排漏列编号需为 -1（关闭）或 0 到 ${width - 1} 之间的列号。`);
  }
  return { intensity, well, drain: drain === -1 ? null : drain };
}

/**
 * Integrate the real open gate of every row against the moving bar and
 * multiply by the supplied charge-per-millisecond intensity. The result is
 * the UNCLIPPED incident charge: never divided by exposure and never gray-clipped.
 */
export function computeIncident(scene, camera, intensity) {
  const incident = new Float64Array(width * height);
  const rowWindows = new Array(height);
  for (let row = 0; row < height; row++) {
    const { start, end } = rowWindow(camera, row);
    let total = 0;
    const base = row * width;
    for (let x = 0; x < width; x++) {
      const charge = integrated(scene, x, start, end) * intensity;
      incident[base + x] = charge;
      total += charge;
    }
    rowWindows[row] = { row, start, end, exposure: end - start, total };
  }
  return { incident, rowWindows };
}

function totalsOf(incidentTotal, retainedTotal, extra) {
  return {
    incident: incidentTotal,
    retained: retainedTotal,
    clipped: extra.clipped ?? 0,
    drained: extra.drained ?? 0,
    boundary: extra.boundary ?? 0,
    balance:
      incidentTotal -
      retainedTotal -
      (extra.clipped ?? 0) -
      (extra.drained ?? 0) -
      (extra.boundary ?? 0),
  };
}

/**
 * Reference map: no horizontal flow at all. Each cell only clips its own
 * incident charge at the full well. The drain column is intentionally ignored
 * here because this plate has no transport.
 */
export function simulateReferenceRow(incident, well) {
  const n = incident.length;
  const incoming = new Float64Array(n);
  const retained = new Float64Array(n);
  const outgoing = new Float64Array(n);
  const fate = new Array(n).fill('keep');
  const target = new Array(n).fill(null);
  const side = new Array(n).fill(null);
  const events = [];
  let incidentTotal = 0;
  let retainedTotal = 0;
  let clipped = 0;

  for (let x = 0; x < n; x++) {
    const value = incident[x];
    incidentTotal += value;
    const kept = Math.min(value, well);
    retained[x] = kept;
    retainedTotal += kept;
    const excess = Math.max(0, value - well);
    outgoing[x] = excess;
    clipped += excess;
    if (excess > EPS) {
      fate[x] = 'clip';
      events.push({ kind: 'clip', from: x, amount: excess });
    }
  }

  return {
    direction: 'reference',
    incoming,
    retained,
    outgoing,
    fate,
    target,
    side,
    events,
    totals: totalsOf(incidentTotal, retainedTotal, { clipped }),
  };
}

/**
 * Directional spill for one row.
 *
 * The sweep runs in the flow direction. A cell pools its own incident charge
 * with the carry arriving from its upstream neighbour (`available`), keeps at
 * most `well`, and passes the excess to the next cell. The drain column is a
 * terminal sink: every charge there (its own incident plus arriving carry)
 * disappears and is never passed on. Spill past the array edge is counted as
 * boundary outflow, a separate ledger category.
 */
export function simulateFlowRow(incident, plate, direction) {
  if (direction !== 'left' && direction !== 'right') {
    throw new Error('横流方向只能是 left 或 right。');
  }
  const { well, drain } = plate;
  const n = incident.length;
  const incoming = new Float64Array(n);
  const retained = new Float64Array(n);
  const outgoing = new Float64Array(n);
  const fate = new Array(n).fill('keep');
  const target = new Array(n).fill(null);
  const side = new Array(n).fill(null);
  const events = [];

  let incidentTotal = 0;
  for (let x = 0; x < n; x++) incidentTotal += incident[x];
  let retainedTotal = 0;
  let drained = 0;
  let boundary = 0;

  const order =
    direction === 'right'
      ? Array.from({ length: n }, (_, i) => i)
      : Array.from({ length: n }, (_, i) => n - 1 - i);

  let carry = 0;
  for (const x of order) {
    incoming[x] = carry;
    const available = incident[x] + carry;

    if (drain !== null && x === drain) {
      // The drain swallows its own incident charge and everything arriving.
      retained[x] = 0;
      outgoing[x] = available;
      fate[x] = 'drain';
      drained += available;
      if (available > EPS) {
        events.push({
          kind: 'drain',
          column: x,
          amount: available,
          own: incident[x],
          incoming: carry,
        });
      }
      carry = 0;
      continue;
    }

    const kept = Math.min(available, well);
    retained[x] = kept;
    retainedTotal += kept;
    const spill = Math.max(0, available - well);
    outgoing[x] = spill;

    if (spill <= EPS) {
      carry = 0;
      continue;
    }

    if (direction === 'right' && x + 1 < n) {
      const y = x + 1;
      target[x] = y;
      fate[x] = drain === y ? 'to-drain' : 'move';
      events.push({ kind: 'flow', from: x, to: y, amount: spill });
      carry = spill;
    } else if (direction === 'left' && x - 1 >= 0) {
      const y = x - 1;
      target[x] = y;
      fate[x] = drain === y ? 'to-drain' : 'move';
      events.push({ kind: 'flow', from: x, to: y, amount: spill });
      carry = spill;
    } else {
      const edgeSide = direction === 'right' ? 'right' : 'left';
      side[x] = edgeSide;
      fate[x] = 'boundary';
      boundary += spill;
      events.push({ kind: 'boundary', from: x, side: edgeSide, amount: spill });
      carry = 0;
    }
  }

  return {
    direction,
    incoming,
    retained,
    outgoing,
    fate,
    target,
    side,
    events,
    totals: totalsOf(incidentTotal, retainedTotal, { drained, boundary }),
  };
}

function paintColor(retained, well, out) {
  for (let i = 0; i < retained.length; i++) {
    // Coloring is retained charge divided by the single shared full well;
    // there is no per-row normalization or contrast stretch.
    out[i] = Math.max(0, Math.min(1, retained[i] / well));
  }
  return out;
}

/**
 * Develop the full plate: raw incident field plus the reference clip map and
 * the left/right true cross-talk maps, each with per-row ledgers.
 */
export function buildPlate(scene, camera, plateInput) {
  const plate = plateSettings(plateInput);
  const { incident, rowWindows } = computeIncident(scene, camera, plate.intensity);

  const variants = {};
  for (const id of VARIANTS) {
    const rows = new Array(height);
    const retainedField = new Float64Array(width * height);
    const color = new Float64Array(width * height);
    for (let row = 0; row < height; row++) {
      const rowIncident = incident.subarray(row * width, (row + 1) * width);
      const ledger =
        id === 'reference'
          ? simulateReferenceRow(rowIncident, plate.well)
          : simulateFlowRow(rowIncident, plate, id);
      ledger.row = row;
      ledger.window = rowWindows[row];
      rows[row] = ledger;
      const base = row * width;
      for (let x = 0; x < width; x++) retainedField[base + x] = ledger.retained[x];
      paintColor(ledger.retained, plate.well, color.subarray(base, base + width));
    }
    variants[id] = {
      id,
      rows,
      retained: retainedField,
      color,
    };
  }

  return { width, height, plate, incident, rowWindows, variants };
}

/** Convenience accessor for one cell's full ledger across a variant. */
export function cellLedger(frame, variantId, row, col) {
  const variant = frame.variants[variantId];
  if (!variant || !Number.isInteger(row) || row < 0 || row >= height ||
      !Number.isInteger(col) || col < 0 || col >= width) {
    throw new Error('Cell coordinates are outside the 96 × 48 plate.');
  }
  const ledger = variant.rows[row];
  return {
    variant: variantId,
    row,
    col,
    incident: frame.incident[row * width + col],
    incoming: ledger.incoming[col],
    retained: ledger.retained[col],
    outgoing: ledger.outgoing[col],
    fate: ledger.fate[col],
    target: ledger.target[col],
    side: ledger.side[col],
    drain: frame.plate.drain,
    totals: ledger.totals,
  };
}
