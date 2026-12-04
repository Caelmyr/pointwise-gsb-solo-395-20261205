// Pure calibration engine.
//
// Candidate expected pixels are produced with the *original workbench*
// exposure path (src/frame.mjs -> timing.rowWindow + aperture.integrated)
// and quantized with the same 8-bit gray mapping the workbench PNG export
// uses (src/raster.mjs gray()).  Comparison is integer code-for-code on
// the native 96x48 samples of the selected original rows only.  No display
// scaling and no interpolation ever enter here.

import { develop } from '../frame.mjs';
import { gray } from '../raster.mjs';
import { SENSOR_WIDTH, SENSOR_HEIGHT } from './practice-spec.mjs';

export const MODE_LABELS = {
  global: 'Global shutter',
  down: 'Rolling ↓ (row 0 opens first)',
  up: 'Rolling ↑ (row 47 opens first)',
};

export const DEFAULT_OPTIONS = {
  modes: ['global', 'down', 'up'],
  starts: [0, 1, 2],
  strides: [0.25, 0.375, 0.5],
  exposures: [2, 4, 6],
  tolerance: 1, // one 8-bit gray code per pixel
};

export function candidateKey(candidate) {
  return `${candidate.mode}|${candidate.start}|${candidate.stride}|${candidate.exposure}`;
}

export function formatCandidate(candidate) {
  return `${MODE_LABELS[candidate.mode] ?? candidate.mode} · open ${candidate.start} ms · interval ${candidate.stride} ms · exposure ${candidate.exposure} ms`;
}

// ---------------------------------------------------------------------------
// Candidate list parsing ("let me list the directions / times / intervals /
// exposure lengths to try").  Accepts commas, semicolons, whitespace and
// simple integer ranges such as 0-47 for rows.
// ---------------------------------------------------------------------------

export function parseNumberList(text, { name = 'Value', min = -Infinity, max = Infinity, integer = false } = {}) {
  if (typeof text !== 'string' || !text.trim()) throw new Error(`${name}: enter at least one value.`);
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  const values = [];
  const seen = new Set();
  const push = (n, raw) => {
    if (!Number.isFinite(n)) throw new Error(`${name}: “${raw}” is not a number.`);
    if (integer && !Number.isInteger(n)) throw new Error(`${name}: “${raw}” must be a whole number.`);
    if (n < min || n > max) throw new Error(`${name}: ${n} is outside the allowed range ${min}–${max}.`);
    if (!seen.has(n)) { seen.add(n); values.push(n); }
  };
  for (const token of tokens) {
    const range = /^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/.exec(token);
    if (range) {
      let a = Number(range[1]);
      let b = Number(range[2]);
      if (integer) {
        if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error(`${name}: range “${token}” must use whole numbers.`);
        if (a > b) [a, b] = [b, a];
        for (let n = a; n <= b; n++) push(n, String(n));
      } else {
        // Numeric ranges are only meaningful for integer row indices; keep
        // fractional lists literal so "0.25-0.5" is not silently expanded.
        push(Number(token), token);
      }
    } else {
      push(Number(token), token);
    }
  }
  if (!values.length) throw new Error(`${name}: list is empty.`);
  return values;
}

export function parseRowList(text, height = SENSOR_HEIGHT) {
  return parseNumberList(text, { name: 'Read rows', integer: true, min: 0, max: height - 1 });
}

export function normalizeOptions(input = {}) {
  const modes = Array.isArray(input.modes)
    ? input.modes
    : parseNumberList(String(input.modesText ?? ''), { name: 'Readout directions' });
  for (const mode of modes) {
    if (!['global', 'down', 'up'].includes(mode)) throw new Error(`Unknown readout direction “${mode}”.`);
  }
  if (!modes.length) throw new Error('Readout directions: choose at least one.');
  const starts = Array.isArray(input.starts) ? input.starts : parseNumberList(input.startsText ?? '', { name: 'Opening times', min: 0, max: 50 });
  const strides = Array.isArray(input.strides) ? input.strides : parseNumberList(input.stridesText ?? '', { name: 'Row intervals', min: 0, max: 5 });
  const exposures = Array.isArray(input.exposures) ? input.exposures : parseNumberList(input.exposuresText ?? '', { name: 'Exposure lengths', min: 0.0001, max: 50 });
  const tolerance = input.tolerance ?? DEFAULT_OPTIONS.tolerance;
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 255) {
    throw new Error('Pixel tolerance must be a gray-code count between 0 and 255.');
  }
  return { modes, starts, strides, exposures, tolerance };
}

export function candidateGrid(options) {
  const { modes, starts, strides, exposures } = normalizeOptions(options);
  const grid = [];
  for (const mode of modes)
    for (const start of starts)
      for (const stride of strides)
        for (const exposure of exposures)
          grid.push({ mode, start, stride, exposure });
  return grid;
}

// ---------------------------------------------------------------------------
// Native-pixel comparison
// ---------------------------------------------------------------------------

export function quantizeField(field) {
  return Uint8Array.from(field, value => gray(value));
}

export function expectedCodes(sheet, candidate) {
  const { left, speed, barWidth } = sheet.scene;
  const frame = develop({ left, speed, barWidth }, candidate);
  return quantizeField(frame.field);
}

export function validScene(scene) {
  return scene &&
    Number.isFinite(scene.left) && scene.left >= -96 && scene.left <= 192 &&
    Number.isFinite(scene.speed) && Math.abs(scene.speed) <= 12 &&
    Number.isFinite(scene.barWidth) && scene.barWidth >= 0.25 && scene.barWidth <= 32;
}

export function compareRows(actual, expected, rows, width = SENSOR_WIDTH) {
  return rows.map(row => {
    let maxDiff = 0;
    let mismatched = 0;
    let sumAbs = 0;
    const diffs = new Uint8Array(width);
    const base = row * width;
    for (let x = 0; x < width; x++) {
      const d = Math.abs(actual[base + x] - expected[base + x]);
      diffs[x] = d;
      if (d > maxDiff) maxDiff = d;
      if (d > 0) mismatched++;
      sumAbs += d;
    }
    return {
      row,
      samples: width,
      maxDiff,
      mismatched,
      meanAbs: sumAbs / width,
      diffs,
    };
  });
}

// Evaluate one sheet against one candidate. Never throws for data problems:
// callers render `ready`/`error` and treat a not-ready sheet as non-passing.
export function evaluateSheet(sheet, candidate, tolerance) {
  const fail = error => ({ ready: false, passed: false, error, rowReports: [], worst: null, failedRows: [] });
  if (!sheet) return fail('Missing sheet.');
  if (!sheet.codes || !(sheet.codes instanceof Uint8Array) || sheet.codes.length !== SENSOR_WIDTH * SENSOR_HEIGHT) {
    return fail(`No native ${SENSOR_WIDTH}×${SENSOR_HEIGHT} grayscale samples loaded.`);
  }
  if (sheet.width !== SENSOR_WIDTH || sheet.height !== SENSOR_HEIGHT) {
    return fail(`PNG is ${sheet.width}×${sheet.height}; this panel only reads ${SENSOR_WIDTH}×${SENSOR_HEIGHT} native pixels.`);
  }
  let rows;
  try {
    rows = parseRowList(sheet.rowsText ?? (Array.isArray(sheet.rows) ? sheet.rows.join(',') : ''));
  } catch (error) {
    return fail(error.message);
  }
  if (!validScene(sheet.scene)) {
    return fail('Bar width, start x and signed speed are missing or outside the workbench limits.');
  }
  let expected;
  try {
    expected = expectedCodes(sheet, candidate);
  } catch (error) {
    return fail(error.message);
  }
  const rowReports = compareRows(sheet.codes, expected, rows);
  const worst = rowReports.reduce((m, r) => Math.max(m, r.maxDiff), 0);
  const failedRows = rowReports.filter(r => r.maxDiff > tolerance).map(r => r.row);
  return {
    ready: true,
    passed: failedRows.length === 0,
    tolerance,
    rowReports,
    worst,
    failedRows,
    expected,
  };
}

// ---------------------------------------------------------------------------
// Whole-study screening + independent verification + apply gate
// ---------------------------------------------------------------------------

export function evaluateStudy(study) {
  const options = normalizeOptions(study.options);
  const candidates = candidateGrid(options);
  const tolerance = options.tolerance;
  const sheets = Array.isArray(study.sheets) ? study.sheets : [];
  const fitSheets = sheets.filter(s => s.role === 'screen');
  const checkSheets = sheets.filter(s => s.role === 'verify');

  const ledger = candidates.map(candidate => {
    const perSheet = {};
    let ready = true;
    let passes = true;
    for (const sheet of fitSheets) {
      const evaluation = evaluateSheet(sheet, candidate, tolerance);
      perSheet[sheet.id] = evaluation;
      if (!evaluation.ready) ready = false;
      else if (!evaluation.passed) passes = false;
    }
    // With no calibration sheets there is nothing to screen.
    if (fitSheets.length === 0) passes = false;
    return { key: candidateKey(candidate), candidate, perSheet, passes: ready && passes, ready };
  });

  const survivors = ledger.filter(entry => entry.passes);
  let status;
  const reasons = [];
  if (fitSheets.length === 0) {
    status = 'no-fit';
    reasons.push('Load at least one calibration PNG with its bar parameters and read rows (practice A, or import your own).');
  } else if (fitSheets.some(s => !sheetReady(s))) {
    status = 'incomplete';
    reasons.push('A calibration sheet is missing its image, valid scene parameters or read rows.');
  } else if (survivors.length === 0) {
    status = 'none';
    reasons.push(`No candidate keeps every read row of every calibration sheet within ±${tolerance} gray code.`);
  } else if (survivors.length > 1) {
    status = 'undetermined';
    reasons.push(`${survivors.length} candidate sets still pass; add another calibration sheet (for example B) or narrow the candidate lists. Multiple sets cannot be applied.`);
  } else {
    status = 'unique';
  }

  const uniqueEntry = survivors.length === 1 ? survivors[0] : null;
  const unique = uniqueEntry ? uniqueEntry.candidate : null;

  // Held-out sheets are evaluated only against the unique screened set; they
  // never feed the survivor filter (C must stay independent).
  const checkReports = checkSheets.map(sheet => ({
    sheetId: sheet.id,
    label: sheet.label,
    fileName: sheet.fileName,
    evaluation: unique ? evaluateSheet(sheet, unique, tolerance) : null,
  }));

  if (status === 'unique') {
    if (checkSheets.length === 0) {
      reasons.push('No held-out validation sheet is loaded. Load practice C (or import an independent check image) before applying.');
    }
    for (const report of checkReports) {
      const ev = report.evaluation;
      if (!ev || !ev.ready) {
        reasons.push(`Validation sheet “${report.label}” cannot be evaluated: ${ev?.error ?? 'missing report'}.`);
      } else if (!ev.passed) {
        reasons.push(`Validation sheet “${report.label}” conflicts with the unique set: failing original rows ${ev.failedRows.join(', ')}. Do not apply or replace the workbench setup.`);
      }
    }
  }

  const checksPass = checkReports.length > 0 && checkReports.every(r => r.evaluation?.ready && r.evaluation.passed);
  const canApply = status === 'unique' && checksPass;
  if (canApply) reasons.length = 0;

  return {
    options,
    candidates,
    tolerance,
    ledger,
    survivors,
    status,
    unique,
    uniqueKey: unique ? candidateKey(unique) : null,
    fitSheets,
    checkSheets,
    checkReports,
    canApply,
    reasons,
    fingerprint: fingerprintStudy(study),
  };
}

function sheetReady(sheet) {
  return Boolean(
    sheet.codes instanceof Uint8Array && sheet.codes.length === SENSOR_WIDTH * SENSOR_HEIGHT &&
    sheet.width === SENSOR_WIDTH && sheet.height === SENSOR_HEIGHT &&
    validScene(sheet.scene) &&
    (() => { try { parseRowList(sheet.rowsText ?? ''); return true; } catch { return false; } })(),
  );
}

// ---------------------------------------------------------------------------
// Fingerprint + persistence.  The apply gate is always recomputed live, but
// the fingerprint records exactly which image/scene/rows/candidates the
// judgment belongs to so a saved verdict can never be mistaken for a fresh
// one after an edit.
// ---------------------------------------------------------------------------

export function fnv1aHex(input) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function hashCodes(codes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < codes.length; i++) {
    hash ^= codes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function fingerprintStudy(study) {
  const payload = {
    options: study.options ?? {},
    sheets: (study.sheets ?? []).map(s => ({
      id: s.id,
      role: s.role,
      label: s.label,
      fileName: s.fileName,
      width: s.width,
      height: s.height,
      rowsText: s.rowsText,
      scene: s.scene,
      codesHash: s.codes ? `${s.codes.length}:${hashCodes(s.codes)}` : null,
    })),
  };
  return `fp-${fnv1aHex(JSON.stringify(payload))}`;
}

export function codesToBase64(codes) {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < codes.length; i += chunk) {
      binary += String.fromCharCode(...codes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  return Buffer.from(codes).toString('base64');
}

export function base64ToCodes(base64) {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const codes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) codes[i] = binary.charCodeAt(i);
    return codes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export const STUDY_STORAGE_KEY = 'shutter-study/calibration/v1';
export const APPLIED_STORAGE_KEY = 'shutter-study/applied-readout/v1';

export function serializeStudy(study, meta = {}) {
  return JSON.stringify({
    version: 1,
    kind: 'shutter-study/calibration-study',
    savedAt: meta.savedAt ?? new Date().toISOString(),
    options: study.options,
    sheets: study.sheets.map(s => ({
      id: s.id,
      label: s.label,
      role: s.role,
      fileName: s.fileName,
      width: s.width,
      height: s.height,
      rowsText: s.rowsText,
      scene: s.scene,
      colorNote: s.colorNote ?? null,
      codesB64: s.codes ? codesToBase64(s.codes) : null,
    })),
  });
}

export function deserializeStudy(text) {
  const saved = JSON.parse(text);
  if (saved?.version !== 1 || saved.kind !== 'shutter-study/calibration-study' || !Array.isArray(saved.sheets)) {
    throw new Error('This calibration study uses a different format.');
  }
  return {
    savedAt: saved.savedAt ?? null,
    options: saved.options ?? { ...DEFAULT_OPTIONS },
    sheets: saved.sheets.map(s => ({
      id: String(s.id),
      label: s.label ?? s.fileName ?? s.id,
      role: ['screen', 'verify', 'off'].includes(s.role) ? s.role : 'screen',
      fileName: s.fileName ?? '',
      width: s.width ?? SENSOR_WIDTH,
      height: s.height ?? SENSOR_HEIGHT,
      rowsText: s.rowsText ?? '',
      scene: s.scene ?? { left: 0, speed: 0, barWidth: 4 },
      colorNote: s.colorNote ?? null,
      codes: s.codesB64 ? base64ToCodes(s.codesB64) : null,
    })),
  };
}
