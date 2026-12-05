// Source evidence: reproduce the exact row-wise linear exposure field with the
// shipped Shutter Study engine, preserve the Float64 brightness samples and
// the per-row clock windows (opens/closes in ms).
import {readStudy} from '../src/session.mjs';
import {develop} from '../src/frame.mjs';
import {rowWindow} from '../src/timing.mjs';
import {width as W, height as H} from '../src/scene.mjs';
import {sha256Bytes} from './spec.mjs';

export const SENSOR_WIDTH = W;
export const SENSOR_HEIGHT = H;
export const WIDTH = W;
export const HEIGHT = H;

export function buildSource(spec) {
  const form = {...spec.capture};
  const {scene, camera} = readStudy(form);
  const frame = develop(scene, camera);
  if (frame.width !== W || frame.height !== H) throw new Error('unexpected sensor dimensions');
  const clock = [];
  for (let row = 0; row < H; row++) {
    const win = rowWindow(camera, row);
    clock.push({row, order: camera.mode === 'down' ? row : camera.mode === 'up' ? H - 1 - row : 0,
      mode: camera.mode, startMs: win.start, endMs: win.end, exposureMs: win.end - win.start});
  }
  const fieldBytes = Buffer.from(frame.field.buffer, frame.field.byteOffset, frame.field.byteLength);
  return {
    frame, camera, scene, clock,
    field: frame.field,
    fieldBytes,
    fieldSha256: sha256Bytes(fieldBytes),
  };
}

export function regionPixels(field, region) {
  const {x0, y0, x1, y1} = region;
  const samples = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) samples.push({x, y, e: field[y * W + x]});
  }
  return samples;
}

export function median(values) {
  const a = [...values].sort((p, q) => p - q);
  const n = a.length;
  if (n === 0) return NaN;
  const mid = n >> 1;
  return n % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

export function regionStats(field, region) {
  const px = regionPixels(field, region);
  const es = px.map(p => p.e);
  const mean = es.reduce((a, b) => a + b, 0) / es.length;
  const sorted = [...es].sort((a, b) => a - b);
  return {
    region,
    count: px.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean,
    median: median(es),
    p90: sorted[Math.min(sorted.length - 1, Math.floor(0.9 * (sorted.length - 1)))],
    pixels: px,
  };
}

// Serialize the native Float64Array as a little-endian raw evidence file.
export function fieldEvidenceMeta(source, spec) {
  return {
    kind: 'shutter-study-linear-field-float64-le',
    width: W,
    height: H,
    channels: 1,
    dtype: 'float64-le',
    count: W * H,
    sha256: source.fieldSha256,
    capture: {...spec.capture},
    engine: {modules: ['src/scene.mjs', 'src/timing.mjs', 'src/aperture.mjs', 'src/frame.mjs']},
  };
}
