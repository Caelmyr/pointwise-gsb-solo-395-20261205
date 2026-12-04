import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motion} from '../src/scene.mjs';
import {settings} from '../src/timing.mjs';
import {
  buildPlate,
  plateSettings,
  computeIncident,
  simulateFlowRow,
  simulateReferenceRow,
  cellLedger,
} from '../src/plate.mjs';
import {rgba, gray} from '../src/raster.mjs';
import {loadStudy, storeStudy, practice} from '../src/session.mjs';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} versus ${b}`);
const W = 96;

// The three handed-down check setups from the task brief.
const scenarioA = {
  left: 0, speed: 0.5, barWidth: 1.5, start: 0, exposure: 2, stride: 1, mode: 'down',
  intensity: 2, well: 2, drain: 3,
};
const scenarioC = {
  ...scenarioA, mode: 'global', left: 93.5, barWidth: 2.5, intensity: 4, drain: -1,
};

function plateOf(cfg) {
  const {scene, camera} = {scene: motion(cfg), camera: settings(cfg)};
  return buildPlate(scene, camera, plateSettings(cfg));
}

test('plate settings normalize drain -1 to null and validate inputs', () => {
  assert.deepEqual(plateSettings({intensity: 2, well: 2, drain: 3}), {intensity: 2, well: 2, drain: 3});
  assert.equal(plateSettings({intensity: 2, well: 2, drain: -1}).drain, null);
  assert.equal(plateSettings({intensity: 2, well: 2, drain: ''}).drain, null);
  assert.throws(() => plateSettings({intensity: 2, well: 0, drain: 3}), /满阱/);
  assert.throws(() => plateSettings({intensity: NaN, well: 2, drain: 3}), /光强/);
  assert.throws(() => plateSettings({intensity: 2, well: 2, drain: 96}), /排漏列/);
  assert.throws(() => plateSettings({intensity: 2, well: 2, drain: -2}), /排漏列/);
});

test('scenario A row 0 receives unclipped incident charges 2, 3.5, 0.5', () => {
  const frame = plateOf(scenarioA);
  for (const [x, expected] of [[0, 2], [1, 3.5], [2, 0.5]]) {
    near(frame.incident[0 * W + x], expected);
  }
  // Charge is intensity times integrated gate area, never divided by exposure.
  near(frame.rowWindows[0].start, 0);
  near(frame.rowWindows[0].end, 2);
});

test('scenario A row 1 (gate 1-3 ms) receives 0.5, 3.5, 2', () => {
  const frame = plateOf(scenarioA);
  for (const [x, expected] of [[0, 0.5], [1, 3.5], [2, 2]]) {
    near(frame.incident[1 * W + x], expected);
  }
  near(frame.rowWindows[1].start, 1);
  near(frame.rowWindows[1].end, 3);
});

test('scenario A row 0 right flow retains exactly 2, 2, 2 in columns 0-2', () => {
  const frame = plateOf(scenarioA);
  const row = frame.variants.right.rows[0];
  assert.deepEqual([row.retained[0], row.retained[1], row.retained[2]].map(v => Number(v.toFixed(9))), [2, 2, 2]);
  near(row.totals.retained, 6);
  near(row.totals.drained, 0);
  near(row.totals.boundary, 0);
  near(row.totals.balance, 0);
  // The 1.5 excess of column 1 reaches column 2 and is absorbed by its spare well.
  assert.deepEqual(row.events.filter(e => e.kind === 'flow').map(e => [e.from, e.to, Number(e.amount.toFixed(9))]),
    [[1, 2, 1.5]]);
});

test('scenario A row 0 left flow pushes 1.5 out of the camera boundary', () => {
  const frame = plateOf(scenarioA);
  const row = frame.variants.left.rows[0];
  assert.deepEqual([row.retained[0], row.retained[1], row.retained[2]].map(v => Number(v.toFixed(9))), [2, 2, 0.5]);
  near(row.totals.boundary, 1.5);
  near(row.totals.drained, 0);
  near(row.totals.retained, 4.5);
  near(row.totals.balance, 0);
  const boundary = row.events.find(e => e.kind === 'boundary');
  assert.equal(boundary.from, 0);
  assert.equal(boundary.side, 'left');
  near(boundary.amount, 1.5);
  // Evidence chain: col1 spills 1.5 into col0, col0 then spills 1.5 off the edge.
  assert.deepEqual(row.events.map(e => [e.kind, e.from, e.to ?? e.side ?? e.column, Number(e.amount.toFixed(9))]),
    [['flow', 1, 0, 1.5], ['boundary', 0, 'left', 1.5]]);
});

test('scenario A row 1 right flow delivers 1.5 to drain column 3', () => {
  const frame = plateOf(scenarioA);
  const row = frame.variants.right.rows[1];
  near(row.totals.drained, 1.5);
  near(row.totals.retained, 4.5);
  near(row.totals.boundary, 0);
  near(row.totals.balance, 0);
  const drainEvent = row.events.find(e => e.kind === 'drain');
  assert.equal(drainEvent.column, 3);
  near(drainEvent.amount, 1.5);
  near(drainEvent.own, 0);
  near(drainEvent.incoming, 1.5);
  // The drain cell itself keeps nothing and passes nothing onward.
  assert.equal(row.retained[3], 0);
  assert.equal(row.fate[3], 'drain');
  assert.equal(row.incoming[3], 1.5);
  // Chain 1 -> 2 -> drain 3.
  assert.deepEqual(row.events.filter(e => e.kind === 'flow').map(e => [e.from, e.to]), [[1, 2], [2, 3]]);
});

test('scenario C global plate sends exactly 11 units out of the last column right', () => {
  const frame = plateOf(scenarioC);
  // Global shutter freezes every row at the same 0-2 ms gate.
  assert.deepEqual(frame.incident.slice(0, W), frame.incident.slice(W, 2 * W));
  for (const [x, expected] of [[93, 1], [94, 7], [95, 8]]) {
    near(frame.incident[x], expected);
  }
  const row = frame.variants.right.rows[0];
  near(row.retained[93], 1);
  near(row.retained[94], 2);
  near(row.retained[95], 2);
  near(row.totals.boundary, 11);
  assert.equal(row.totals.drained, 0);
  near(row.totals.balance, 0);
  const exit = row.events.find(e => e.kind === 'boundary');
  assert.equal(exit.from, 95);
  assert.equal(exit.side, 'right');
  near(exit.amount, 11);
  assert.deepEqual(row.events.map(e => [e.kind, e.from, e.to ?? e.side, Number(e.amount.toFixed(9))]),
    [['flow', 94, 95, 5], ['boundary', 95, 'right', 11]]);
  // Every one of the 48 global rows behaves identically.
  for (let r = 0; r < 48; r++) near(frame.variants.right.rows[r].totals.boundary, 11);
});

test('reference map only clips at the well and never transports charge', () => {
  const frame = plateOf(scenarioA);
  const ref = frame.variants.reference.rows[0];
  assert.deepEqual([ref.retained[0], ref.retained[1], ref.retained[2]].map(v => Number(v.toFixed(9))), [2, 2, 0.5]);
  near(ref.totals.clipped, 1.5); // column 1's 3.5 clips to 2
  near(ref.totals.retained, 4.5);
  assert.equal(ref.events.length, 1);
  assert.equal(ref.events[0].kind, 'clip');
  // The drain setting has no effect on the reference image.
  const noDrain = plateOf({...scenarioA, drain: -1});
  for (let x = 0; x < W; x++) near(frame.variants.reference.retained[x], noDrain.variants.reference.retained[x]);
});

test('color field is retained divided by the shared well and matches gray PNG samples', () => {
  const frame = plateOf(scenarioA);
  const right = frame.variants.right;
  // Row 0 right colors: columns 0-2 are full well -> 1 -> gray 255; drain 3 -> 0.
  assert.deepEqual([...right.color.subarray(0, 4)].map(v => Number(v.toFixed(9))), [1, 1, 1, 0]);
  const rgbaData = rgba(right.color, W, 48);
  const grayAt = (r, x) => rgbaData[(r * W + x) * 4];
  assert.equal(grayAt(0, 0), 255);
  assert.equal(grayAt(0, 1), 255);
  assert.equal(grayAt(0, 2), 255);
  assert.equal(grayAt(0, 3), 0); // drain renders black
  // Scenario C col 93 retains 1 of well 2 -> 0.5 -> 128, cols 94/95 full -> 255.
  const cFrame = plateOf(scenarioC);
  const cRgba = rgba(cFrame.variants.right.color, W, 48);
  const cg = (x) => cRgba[(x) * 4]; // row 0
  assert.equal(cg(93), 128);
  assert.equal(cg(94), 255);
  assert.equal(cg(95), 255);
  // gray() is the exact mapping used by canvas paint and PNG export.
  assert.equal(gray(0.5), 128);
});

test('charge chains through multiple cells until it finds spare well or an exit', () => {
  // A 4-charge pool at column 0 with well 1 feeds a chain: each cell keeps 1
  // and passes the remainder (3 -> 2 -> 1) until column 3 absorbs the last unit.
  const inc = new Float64Array(W);
  inc[0] = 4;
  const row = simulateFlowRow(inc, {well: 1, drain: null}, 'right');
  for (const x of [0, 1, 2, 3]) near(row.retained[x], 1);
  near(row.retained[4], 0);
  near(row.outgoing[3], 0);
  near(row.totals.retained, 4);
  near(row.totals.boundary, 0);
  const chain = row.events.filter(e => e.kind === 'flow').map(e => [e.from, e.to, Number(e.amount.toFixed(9))]);
  assert.deepEqual(chain, [[0, 1, 3], [1, 2, 2], [2, 3, 1]]);
});

test('a long chain exits the far edge and the row ledger still balances', () => {
  const inc = new Float64Array(W);
  inc[0] = W * 2 + 3.5; // huge pool at the left edge, well 2, right flow
  const row = simulateFlowRow(inc, {well: 2, drain: null}, 'right');
  // Every cell fills to 2; the excess after filling all 96 cells exits right.
  for (let x = 0; x < W; x++) near(row.retained[x], 2);
  near(row.totals.retained, W * 2);
  near(row.totals.boundary, 3.5);
  near(row.totals.balance, 0);
  const exit = row.events.at(-1);
  assert.equal(exit.kind, 'boundary');
  assert.equal(exit.from, W - 1);
  near(exit.amount, 3.5);
});

test('drain absorbs its own incident plus carry and blocks all onward flow', () => {
  const inc = new Float64Array(W);
  inc[1] = 5; inc[3] = 4; // col1 spills into drain col3 via col2; drain has own charge
  const row = simulateFlowRow(inc, {well: 2, drain: 3}, 'right');
  near(row.retained[1], 2);
  near(row.outgoing[1], 3);
  near(row.incoming[2], 3);
  near(row.retained[2], 2); // 0 own + 3 in -> keep 2, spill 1
  near(row.outgoing[2], 1);
  near(row.incoming[3], 1);
  near(row.retained[3], 0);
  near(row.outgoing[3], 5); // own 4 + carry 1, all drained
  near(row.totals.drained, 5);
  near(row.totals.boundary, 0);
  near(row.totals.balance, 0);
  // Nothing leaves the drain toward column 4.
  near(row.incoming[4], 0);
  assert.equal(row.fate[4], 'keep');
});

test('left flow with a drain to the right intercepts upstream (higher-column) spill', () => {
  const inc = new Float64Array(W);
  inc[5] = 5; // flows left: 3 excess moves through col4 into drain col3
  const row = simulateFlowRow(inc, {well: 2, drain: 3}, 'left');
  near(row.retained[5], 2);
  near(row.outgoing[5], 3);
  near(row.retained[4], 2); // 3 carried -> keep 2, pass 1
  near(row.outgoing[4], 1);
  near(row.incoming[3], 1);
  near(row.totals.drained, 1);
  near(row.totals.boundary, 0);
  near(row.totals.balance, 0);
});

test('rows never mix: a row is simulated only from its own incident gate', () => {
  const frame = plateOf(scenarioA);
  // Row 2 opens at 2-4 ms under the down scan; its ledger must not contain
  // row 0/1 transport and every row balances independently.
  for (let r = 0; r < 48; r++) {
    for (const id of ['reference', 'left', 'right']) {
      const t = frame.variants[id].rows[r].totals;
      near(t.balance, 0, 1e-8);
    }
  }
  // The flat incident field has exactly width*height finite samples.
  assert.equal(frame.incident.length, W * 48);
  assert.ok([...frame.incident].every(Number.isFinite));
});

test('cellLedger reports the four requested quantities for a clicked cell', () => {
  const frame = plateOf(scenarioA);
  // Row 0, col 2: own 0.5 + 1.5 carried from col 1 exactly fills the well.
  const cell = cellLedger(frame, 'right', 0, 2);
  near(cell.incident, 0.5);
  near(cell.incoming, 1.5); // from col1
  near(cell.retained, 2);
  near(cell.outgoing, 0);
  assert.equal(cell.fate, 'keep');
  // Row 1, col 2 overflows its 1.5 carry onward into drain column 3.
  const spilling = cellLedger(frame, 'right', 1, 2);
  near(spilling.incident, 2);
  near(spilling.incoming, 1.5);
  near(spilling.retained, 2);
  near(spilling.outgoing, 1.5);
  assert.equal(spilling.fate, 'to-drain');
  assert.equal(spilling.target, 3);
  const drainCell = cellLedger(frame, 'right', 1, 3);
  assert.equal(drainCell.fate, 'drain');
  near(drainCell.outgoing, 1.5);
  const leftEdge = cellLedger(frame, 'left', 0, 0);
  assert.equal(leftEdge.fate, 'boundary');
  assert.equal(leftEdge.side, 'left');
  near(leftEdge.outgoing, 1.5);
  assert.throws(() => cellLedger(frame, 'right', 99, 0), /outside/);
});

test('session round-trips every plate control including drain off', () => {
  const cfg = {...practice, ...scenarioC, bench: 'plate'};
  const restored = loadStudy(storeStudy(cfg));
  assert.equal(restored.bench, 'plate');
  near(restored.intensity, 4);
  near(restored.well, 2);
  assert.equal(restored.drain, -1);
  assert.equal(restored.mode, 'global');
  near(restored.left, 93.5);
  near(restored.barWidth, 2.5);
});

test('saved plate setup keeps the scenario A drain column 3', () => {
  const restored = loadStudy(storeStudy({...practice, ...scenarioA}));
  assert.equal(restored.drain, 3);
  near(restored.intensity, 2);
  near(restored.well, 2);
});
