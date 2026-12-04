#!/usr/bin/env node
// Generate the four real practice PNGs with the original workbench exposure
// model and the same 8-bit gray mapping as the browser Download PNG button.
//
//   node tools/make-practice.mjs
//
// Writes practice/A.png, practice/B.png, practice/C.png,
// practice/C-down.png and practice/manifest.json.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRACTICE_SHEETS, SENSOR_WIDTH, SENSOR_HEIGHT } from '../src/calibrate/practice-spec.mjs';
import { develop } from '../src/frame.mjs';
import { gray } from '../src/raster.mjs';
import { encodeGrayPng } from './png-codec.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'practice');
mkdirSync(outDir, { recursive: true });

const manifest = {
  kind: 'shutter-study/practice-manifest',
  sensor: { width: SENSOR_WIDTH, height: SENSOR_HEIGHT, bitDepth: 8, colorType: 'grayscale' },
  generator: 'tools/make-practice.mjs -> src/frame.mjs (develop) + src/raster.mjs (gray)',
  candidates: {
    directions: ['global', 'down', 'up'],
    startsMs: [0, 1, 2],
    rowIntervalsMs: [0.25, 0.375, 0.5],
    exposuresMs: [2, 4, 6],
    toleranceGrayCodes: 1,
  },
  sheets: [],
};

for (const spec of PRACTICE_SHEETS) {
  const frame = develop(spec.scene, spec.capture);
  if (frame.width !== SENSOR_WIDTH || frame.height !== SENSOR_HEIGHT) {
    throw new Error(`${spec.id}: unexpected frame size ${frame.width}x${frame.height}`);
  }
  const codes = Uint8Array.from(frame.field, value => gray(value));
  const png = encodeGrayPng(codes, SENSOR_WIDTH, SENSOR_HEIGHT);
  const path = join(outDir, spec.fileName);
  writeFileSync(path, png);
  manifest.sheets.push({
    id: spec.id,
    label: spec.label,
    file: `practice/${spec.fileName}`,
    role: spec.role,
    bytes: png.length,
    scene: spec.scene,
    readRows: spec.rows,
    capture: spec.capture,
    note: spec.note,
  });
  console.log(`wrote practice/${spec.fileName}  ${png.length} bytes  capture=${JSON.stringify(spec.capture)} rows=${spec.rows.join(',')}`);
}

writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('wrote practice/manifest.json');
