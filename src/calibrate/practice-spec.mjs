// Single source of truth for the ready-made exercise set.
// The Node generator (tools/make-practice.mjs), the CLI report
// (tools/calibrate-report.mjs) and the browser panel all import this,
// so the downloaded/loaded PNGs and the panel presets can never drift.

export const SENSOR_WIDTH = 96;
export const SENSOR_HEIGHT = 48;

// Every canonical practice shot uses the same forgotten readout.
export const PRACTICE_READOUT = { mode: 'up', start: 1, stride: 0.375, exposure: 4 };

export const PRACTICE_SHEETS = [
  {
    id: 'A',
    label: 'A — slow bar',
    fileName: 'A.png',
    role: 'screen', // calibration sheet that participates in candidate screening
    scene: { left: 20.1, speed: 0.035, barWidth: 4 },
    rows: [0, 5, 12, 22, 33, 47],
    capture: { ...PRACTICE_READOUT },
    note: 'Upward scroll, opens at 1 ms, 0.375 ms row interval, 4 ms exposure.',
  },
  {
    id: 'B',
    label: 'B — fast reverse bar',
    fileName: 'B.png',
    role: 'screen',
    scene: { left: 29, speed: -1.65, barWidth: 3.5 },
    rows: [0, 5, 13, 23, 35, 47],
    capture: { ...PRACTICE_READOUT },
    note: 'Same forgotten readout as A; the fast negative speed separates candidates A cannot.',
  },
  {
    id: 'C',
    label: 'C — held-out check',
    fileName: 'C.png',
    role: 'verify', // never used while screening candidates
    scene: { left: 24, speed: 1.3, barWidth: 5 },
    rows: [1, 8, 21, 36, 46],
    capture: { ...PRACTICE_READOUT },
    note: 'Independent validation sheet: checked only after A+B leave one setting.',
  },
  {
    id: 'Cdown',
    label: 'C↓ — conflict variant',
    fileName: 'C-down.png',
    role: 'verify',
    scene: { left: 24, speed: 1.3, barWidth: 5 },
    rows: [1, 8, 21, 36, 46],
    capture: { mode: 'down', start: 1, stride: 0.375, exposure: 4 },
    note: 'The C bar re-shot with top-to-bottom rolling: the correct up-readout must fail it.',
  },
];

// Staged loading mirrors the requested A-only → +B → +C workflow.
export const PRACTICE_STAGES = {
  A: ['A'],
  AB: ['A', 'B'],
  ABC: ['A', 'B', 'C'],
};

export function practiceSheetById(id) {
  return PRACTICE_SHEETS.find(sheet => sheet.id === id);
}
