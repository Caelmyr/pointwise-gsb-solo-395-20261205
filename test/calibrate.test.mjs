import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { develop } from '../src/frame.mjs';
import { gray } from '../src/raster.mjs';
import { PRACTICE_SHEETS } from '../src/calibrate/practice-spec.mjs';
import {
  DEFAULT_OPTIONS,
  candidateGrid,
  candidateKey,
  evaluateStudy,
  parseNumberList,
  parseRowList,
  serializeStudy,
  deserializeStudy,
  fingerprintStudy,
  codesToBase64,
  base64ToCodes,
} from '../src/calibrate/engine.mjs';
import { encodeGrayPng, decodeGrayPng } from '../tools/png-codec.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const quantize = field => Uint8Array.from(field, value => gray(value));

function specById(id) {
  return PRACTICE_SHEETS.find(s => s.id === id);
}

// Build a panel sheet exactly like the generator: workbench develop() then the
// same 8-bit gray quantization the PNG exporter uses.
function makeSheet(id, roleOverride) {
  const spec = specById(id);
  const frame = develop(spec.scene, spec.capture);
  return {
    id: spec.id,
    label: spec.label,
    role: roleOverride ?? spec.role,
    fileName: spec.fileName,
    width: 96,
    height: 48,
    codes: quantize(frame.field),
    scene: { ...spec.scene },
    rowsText: spec.rows.join(', '),
  };
}

function studyFor(ids, { verify = [], options = { ...DEFAULT_OPTIONS } } = {}) {
  return {
    options,
    sheets: [...ids.map(id => makeSheet(id, 'screen')), ...verify.map(id => makeSheet(id, 'verify'))],
  };
}

test('candidate lists parse commas, whitespace and integer ranges', () => {
  assert.deepEqual(parseRowList('0, 5,12, 22'), [0, 5, 12, 22]);
  assert.deepEqual(parseRowList('0-3, 47'), [0, 1, 2, 3, 47]);
  assert.deepEqual(parseNumberList('0.25, .375, 0.5', { name: 'x' }), [0.25, 0.375, 0.5]);
  assert.throws(() => parseRowList('48'), /Read rows/);
  assert.throws(() => parseRowList('3.5'), /whole number/);
  assert.throws(() => parseNumberList('1, nope', { name: 'times' }), /times/);
  assert.throws(() => parseNumberList(''), /at least one/);
});

test('default grid is the 81-set Cartesian product and contains the truth', () => {
  const grid = candidateGrid(DEFAULT_OPTIONS);
  assert.equal(grid.length, 3 * 3 * 3 * 3);
  assert.ok(grid.some(c => candidateKey(c) === 'up|1|0.375|4'));
  assert.deepEqual(grid.filter(c => c.mode === 'up').length, 27);
});

test('A alone leaves exactly the three start/exposure trade-off sets', () => {
  const report = evaluateStudy(studyFor(['A']));
  assert.equal(report.status, 'undetermined');
  assert.equal(report.survivors.length, 3);
  assert.deepEqual(report.survivors.map(e => candidateKey(e.candidate)).sort(),
    ['up|0|0.375|6', 'up|1|0.375|4', 'up|2|0.375|2'].sort());
  for (const entry of report.survivors) assert.equal(entry.perSheet.A.worst, 0);
  assert.equal(report.canApply, false); // no validation sheet
});

test('adding B separates the two A-only impostors and leaves the true set', () => {
  const report = evaluateStudy(studyFor(['A', 'B']));
  assert.equal(report.status, 'unique');
  assert.equal(report.survivors.length, 1);
  assert.deepEqual(report.unique, { mode: 'up', start: 1, stride: 0.375, exposure: 4 });
  // The killed A-only candidates carry the discriminating B residuals.
  const byKey = Object.fromEntries(report.ledger.map(e => [e.key, e]));
  assert.equal(byKey['up|0|0.375|6'].perSheet.B.worst, 45);
  assert.equal(byKey['up|2|0.375|2'].perSheet.B.worst, 106);
  assert.equal(byKey['up|1|0.375|4'].perSheet.B.worst, 0);
  assert.equal(report.canApply, false); // C still missing
  assert.ok(report.reasons.some(r => /held-out validation sheet/.test(r)));
});

test('held-out C checks the unique set with zero residual and opens the apply gate', () => {
  const report = evaluateStudy(studyFor(['A', 'B'], { verify: ['C'] }));
  assert.equal(report.status, 'unique');
  assert.equal(report.canApply, true);
  assert.equal(report.checkReports.length, 1);
  const check = report.checkReports[0].evaluation;
  assert.equal(check.passed, true);
  assert.equal(check.worst, 0);
  assert.deepEqual(check.failedRows, []);
  assert.deepEqual(check.rowReports.map(r => r.row), [1, 8, 21, 36, 46]);
  for (const row of check.rowReports) {
    assert.equal(row.samples, 96);
    assert.equal(row.maxDiff, 0);
    assert.equal(row.mismatched, 0);
  }
});

test('the C-down conflict image fails every read row and blocks applying', () => {
  const report = evaluateStudy(studyFor(['A', 'B'], { verify: ['Cdown'] }));
  assert.equal(report.canApply, false);
  const check = report.checkReports[0].evaluation;
  assert.equal(check.passed, false);
  assert.deepEqual(check.failedRows, [1, 8, 21, 36, 46]);
  assert.deepEqual(check.rowReports.map(r => r.maxDiff), [232, 237, 119, 234, 232]);
  assert.ok(report.reasons.some(r => /conflicts/.test(r) && /1, 8, 21, 36, 46/.test(r)));
});

test('loading C and C-down together keeps the gate closed on the conflict', () => {
  const report = evaluateStudy(studyFor(['A', 'B'], { verify: ['C', 'Cdown'] }));
  assert.equal(report.canApply, false);
  assert.equal(report.checkReports[0].evaluation.passed, true);
  assert.equal(report.checkReports[1].evaluation.passed, false);
});

test('tolerance is a code bound and a one-code perturbation passes only at limit 1', () => {
  const study = studyFor(['A']);
  const trueEntry = evaluateStudy(study).ledger.find(e => e.key === 'up|1|0.375|4');
  assert.ok(trueEntry.passes);
  // Perturb one native code on A row 0 by exactly one gray code.
  study.sheets[0].codes[0] = Math.min(255, study.sheets[0].codes[0] + 1);
  const rep1 = evaluateStudy({ options: { ...DEFAULT_OPTIONS, tolerance: 1 }, sheets: study.sheets });
  const true1 = rep1.ledger.find(e => e.key === 'up|1|0.375|4');
  assert.ok(true1.perSheet.A.passed, 'one-code difference is allowed at tolerance 1');
  const rep0 = evaluateStudy({ options: { ...DEFAULT_OPTIONS, tolerance: 0 }, sheets: study.sheets });
  const true0 = rep0.ledger.find(e => e.key === 'up|1|0.375|4');
  assert.equal(true0.perSheet.A.passed, false);
  assert.deepEqual(true0.perSheet.A.failedRows, [0]);
});

test('excluded and validation sheets do not feed screening; missing images make it incomplete', () => {
  const excluded = studyFor(['A']);
  excluded.sheets[0].role = 'off';
  let report = evaluateStudy(excluded);
  assert.equal(report.status, 'no-fit');
  assert.equal(report.survivors.length, 0);

  const broken = studyFor(['A', 'B']);
  broken.sheets[0].codes = null;
  report = evaluateStudy(broken);
  assert.equal(report.status, 'incomplete');
  assert.ok(report.reasons.some(r => /missing its image/.test(r)));

  const wrongSize = studyFor(['A']);
  wrongSize.sheets[0].width = 64;
  report = evaluateStudy(wrongSize);
  assert.equal(report.status, 'incomplete');
});

test('fingerprint changes with image, scene, rows or candidates and stays stable otherwise', () => {
  const study = studyFor(['A', 'B'], { verify: ['C'] });
  const fp0 = fingerprintStudy(study);
  assert.equal(fingerprintStudy(structuredClone(study)), fp0);
  const changedCode = structuredClone(study);
  changedCode.sheets[0].codes[100] ^= 0xff;
  assert.notEqual(fingerprintStudy(changedCode), fp0);
  const changedRows = structuredClone(study);
  changedRows.sheets[0].rowsText = '0, 5, 12';
  assert.notEqual(fingerprintStudy(changedRows), fp0);
  const changedScene = structuredClone(study);
  changedScene.sheets[0].scene.speed = 0.1;
  assert.notEqual(fingerprintStudy(changedScene), fp0);
  const changedOptions = structuredClone(study);
  changedOptions.options = { ...DEFAULT_OPTIONS, tolerance: 2 };
  assert.notEqual(fingerprintStudy(changedOptions), fp0);
});

test('study serialization round-trips embedded grayscale and re-evaluates identically', () => {
  const study = studyFor(['A', 'B'], { verify: ['C'] });
  const text = serializeStudy(study, { savedAt: '2026-12-04T00:00:00.000Z' });
  const restored = deserializeStudy(text);
  assert.equal(restored.savedAt, '2026-12-04T00:00:00.000Z');
  assert.deepEqual(restored.sheets.map(s => s.id), ['A', 'B', 'C']);
  for (const original of study.sheets) {
    const back = restored.sheets.find(s => s.id === original.id);
    assert.ok(back.codes instanceof Uint8Array);
    assert.deepEqual([...back.codes], [...original.codes]);
    assert.equal(back.rowsText, original.rowsText);
    assert.deepEqual(back.scene, original.scene);
  }
  const before = evaluateStudy(study);
  const after = evaluateStudy(restored);
  assert.equal(after.status, before.status);
  assert.equal(after.canApply, before.canApply);
  assert.equal(after.fingerprint, before.fingerprint);
});

test('base64 code helper round-trips', () => {
  const codes = new Uint8Array([0, 1, 127, 128, 255, 42, 9]);
  assert.deepEqual([...base64ToCodes(codesToBase64(codes))], [...codes]);
});

test('PNG codec encodes and decodes the native gray buffer exactly', () => {
  const spec = specById('A');
  const codes = quantize(develop(spec.scene, spec.capture).field);
  const png = encodeGrayPng(codes, 96, 48);
  assert.ok(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
  const decoded = decodeGrayPng(png);
  assert.equal(decoded.width, 96);
  assert.equal(decoded.height, 48);
  assert.equal(decoded.image.channels, 1);
  assert.deepEqual([...decoded.codes], [...codes]);
});

test('shipped practice PNG files decode and match the canonical spec pixels', { skip: !existsSync(join(root, 'practice', 'A.png')) }, () => {
  for (const spec of PRACTICE_SHEETS) {
    const path = join(root, 'practice', spec.fileName);
    assert.ok(existsSync(path), `${spec.fileName} should exist`);
    const decoded = decodeGrayPng(readFileSync(path));
    assert.equal(decoded.width, 96, spec.fileName);
    assert.equal(decoded.height, 48, spec.fileName);
    const expected = quantize(develop(spec.scene, spec.capture).field);
    assert.deepEqual([...decoded.codes], [...expected], `${spec.fileName} must be the canonical render`);
  }
});
