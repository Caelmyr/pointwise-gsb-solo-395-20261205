#!/usr/bin/env node
// End-to-end report against the *shipped PNG files* in practice/:
// decodes the real grayscale PNGs, feeds them to the calibration engine and
// prints the A-only -> A+B -> C check / C-down conflict story.
//
//   node tools/calibrate-report.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRACTICE_SHEETS, PRACTICE_STAGES } from '../src/calibrate/practice-spec.mjs';
import { DEFAULT_OPTIONS, evaluateStudy, formatCandidate } from '../src/calibrate/engine.mjs';
import { decodeGrayPng } from './png-codec.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function loadSheet(spec) {
  const png = readFileSync(join(root, 'practice', spec.fileName));
  const decoded = decodeGrayPng(png);
  if (decoded.width !== 96 || decoded.height !== 48) {
    throw new Error(`${spec.fileName}: expected 96x48, got ${decoded.width}x${decoded.height}`);
  }
  return {
    id: spec.id,
    label: spec.label,
    role: spec.role,
    fileName: spec.fileName,
    width: decoded.width,
    height: decoded.height,
    codes: decoded.codes,
    scene: { ...spec.scene },
    rowsText: spec.rows.join(', '),
  };
}

const allSheets = Object.fromEntries(PRACTICE_SHEETS.map(spec => [spec.id, loadSheet(spec)]));

function runStage(stageIds, { verifyIds = [], title } = {}) {
  const sheets = stageIds.map(id => ({ ...allSheets[id], role: 'screen' }));
  for (const id of verifyIds) sheets.push({ ...allSheets[id], role: 'verify' });
  const report = evaluateStudy({ options: { ...DEFAULT_OPTIONS }, sheets });
  console.log(`\n${'='.repeat(78)}\n${title}\n${'='.repeat(78)}`);
  console.log(`candidates tried: ${report.candidates.length} | tolerance: ±${report.tolerance} code`);
  console.log(`status: ${report.status}`);
  for (const survivor of report.survivors) {
    const parts = report.fitSheets.map(s => {
      const ev = survivor.perSheet[s.id];
      const rows = ev.rowReports.map(r => `r${r.row}:max${r.maxDiff}/n${r.samples}`).join(' ');
      return `  ${s.id}: worst=${ev.worst} ${ev.passed ? 'PASS' : 'FAIL'}  [${rows}]`;
    });
    console.log(` survivor ${formatCandidate(survivor.candidate)}`);
    console.log(parts.join('\n'));
  }
  if (report.status === 'undetermined' || report.status === 'unique') {
    // Show what each additional sheet would do to the A-only survivors.
    for (const entry of report.ledger) {
      if (entry.passes) continue;
    }
  }
  for (const check of report.checkReports) {
    const ev = check.evaluation;
    if (!ev) { console.log(` check ${check.label}: (no unique set yet)`); continue; }
    console.log(` check ${check.label}: ${ev.passed ? 'PASS' : 'FAIL'} worst=${ev.worst} failingRows=[${ev.failedRows.join(', ')}]`);
    for (const r of ev.rowReports) {
      console.log(`    row ${String(r.row).padStart(2)} samples=${r.samples} maxΔ=${String(r.maxDiff).padStart(3)} differing=${r.mismatched} mean|Δ|=${r.meanAbs.toFixed(3)} ${r.maxDiff <= report.tolerance ? 'ok' : 'OUT'}`);
    }
  }
  if (report.reasons.length) console.log(' gate:\n  - ' + report.reasons.join('\n  - '));
  console.log(` canApply=${report.canApply} fingerprint=${report.fingerprint}`);
  return report;
}

const aOnly = runStage(PRACTICE_STAGES.A, { title: 'STAGE 1 — read only A' });
const ab = runStage(PRACTICE_STAGES.AB, { title: 'STAGE 2 — add B (B distinguishes the A-only sets)' });
const abc = runStage(PRACTICE_STAGES.ABC, { verifyIds: ['C'], title: 'STAGE 3 — A+B screen, held-out C checks the unique set' });
const conflict = runStage(PRACTICE_STAGES.AB, { verifyIds: ['Cdown'], title: 'CONFLICT EXERCISE — same A+B set checked against C shot downward' });
const bothChecks = runStage(PRACTICE_STAGES.AB, { verifyIds: ['C', 'Cdown'], title: 'BOTH validation sheets loaded (C passes, C-down conflicts → apply blocked)' });

// Machine-checkable expectations for the exercise design.
const assert = (cond, message) => {
  if (!cond) { console.error(`\nASSERTION FAILED: ${message}`); process.exitCode = 1; }
  else console.log(`\nassert ok: ${message}`);
};
assert(aOnly.survivors.length === 3, 'A alone leaves exactly 3 candidate sets');
assert(ab.survivors.length === 1 && ab.unique && ab.unique.mode === 'up' && ab.unique.start === 1 && ab.unique.stride === 0.375 && ab.unique.exposure === 4, 'A+B leaves exactly up/1/0.375/4');
assert(abc.canApply === true, 'A+B+C happy path is applicable');
assert(abc.checkReports[0].evaluation.passed && abc.checkReports[0].evaluation.worst === 0, 'C-up residuals are exactly zero');
assert(conflict.canApply === false && conflict.checkReports[0].evaluation.failedRows.join(',') === '1,8,21,36,46', 'C-down fails exactly its five read rows');
assert(bothChecks.canApply === false, 'loading the conflict variant blocks application');
