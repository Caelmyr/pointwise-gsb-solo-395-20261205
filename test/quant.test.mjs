// Acceptance tests for the Shutter Study 8-bit quantization delivery.
// Run with: node --test --test-reporter=tap
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateSpec, contractFingerprint} from '../quant/spec.mjs';
import {buildSource} from '../quant/source.mjs';
import {designAllocatedLut, nativeLevelMapping} from '../quant/allocate.mjs';
import {encodeGray8Png, decodeGray8Png} from '../quant/png.mjs';
import {buildAll, verifyDir} from '../quant/studio.mjs';
import {deriveVerdict} from '../quant/accept.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const SPEC = path.join(REPO, 'quant', 'study-spec.json');
const DELIV = path.join(REPO, 'deliverables');
const loadSpec = () => JSON.parse(readFileSync(SPEC, 'utf8'));
const freshDir = () => mkdtempSync(path.join(tmpdir(), 'shutter-quant-'));

test('canonical study spec is valid and has a stable contract fingerprint', () => {
  const spec = loadSpec();
  assert.doesNotThrow(() => validateSpec(spec));
  const fp1 = contractFingerprint(spec);
  const fp2 = contractFingerprint(JSON.parse(JSON.stringify(spec)));
  assert.equal(fp1, fp2);
  assert.match(fp1, /^[0-9a-f]{64}$/);
  assert.equal(spec.rulers.length, 2);
  assert.deepEqual(spec.rulers.map(r => r.policy), ['critical', 'degradable']);
});

test('fingerprint binds the white-reference region and code-delta requirements', () => {
  const base = loadSpec();
  const fp0 = contractFingerprint(base);
  const movedWhite = structuredClone(base);
  movedWhite.whiteReference.region = {...movedWhite.whiteReference.region, x0: 75, x1: 76};
  assert.notEqual(contractFingerprint(movedWhite), fp0);
  const tighterDelta = structuredClone(base);
  tighterDelta.rulers[1].minCodeDelta = base.rulers[1].minCodeDelta + 4;
  assert.notEqual(contractFingerprint(tighterDelta), fp0);
  const changedEdgeDelta = structuredClone(base);
  changedEdgeDelta.featureProbes.edgePairs[0].minCodeDelta += 2;
  assert.notEqual(contractFingerprint(changedEdgeDelta), fp0);
  // Non-contract wording must not change the fingerprint.
  const renamed = structuredClone(base);
  renamed.name = `${base.name} (comment)`;
  assert.equal(contractFingerprint(renamed), fp0);
});

test('engine source reproduces the preserved Float64 evidence byte-for-byte', () => {
  const spec = loadSpec();
  const source = buildSource(spec);
  const evidencePath = path.join(DELIV, 'source-linear.f64');
  if (!existsSync(evidencePath)) return; // artifacts are produced by `npm run build:delivery`
  const onDisk = readFileSync(evidencePath);
  assert.equal(onDisk.length, source.fieldBytes.length);
  assert.ok(onDisk.equals(source.fieldBytes));
  const meta = JSON.parse(readFileSync(path.join(DELIV, 'source-meta.json'), 'utf8'));
  assert.equal(meta.sha256, source.fieldSha256);
});

test('allocated LUT is monotone, endpoints are 0 and 255, and contracts are met', () => {
  const spec = loadSpec();
  const source = buildSource(spec);
  const alloc = designAllocatedLut(spec, source);
  assert.equal(alloc.eBlack, 0);
  assert.ok(Math.abs(alloc.eWhite - 2 / 3) < 1e-12);
  assert.equal(alloc.knots[0].code, 0);
  assert.equal(alloc.knots.at(-1).code, 255);
  for (let i = 1; i < alloc.knots.length; i++) {
    assert.ok(alloc.knots[i].e >= alloc.knots[i - 1].e);
    assert.ok(alloc.knots[i].code >= alloc.knots[i - 1].code);
  }
  assert.equal(alloc.design.thresholdSelfMismatches, 0);
  for (const m of alloc.measured) assert.ok(m.met, `${m.id} gap ${m.measured} < ${m.need}`);
  const levels = nativeLevelMapping(source.field, alloc.codes);
  for (let i = 1; i < levels.length; i++)
    assert.ok(levels[i].dominantCode >= levels[i - 1].dominantCode, 'native levels stay ordered');
});

test('PNG codec round-trips 8-bit grayscale codes including endpoints', () => {
  const codes = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 42]);
  const png = encodeGray8Png(codes, 4, 2);
  assert.ok(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
  const decoded = decodeGray8Png(png);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 2);
  assert.deepEqual([...decoded.codes], [...codes]);
});

test('build then verify succeeds in an isolated directory and writes the signed set', async () => {
  const dir = freshDir();
  const result = await buildAll({specPath: SPEC, outDir: dir});
  assert.equal(result.report.verdict, 'accepted');
  const r1 = result.report.rulerResults.find(r => r.id === 'R1-strip-contrast');
  const r2 = result.report.rulerResults.find(r => r.id === 'R2-near-code-edge');
  assert.equal(r1.status, 'pass');
  assert.ok(r1.achievedCodeDelta >= 128);
  assert.equal(r2.status, 'pass');
  assert.ok(r2.achievedCodeDelta >= 8);
  assert.equal(result.report.orderingAudit.inversions, 0);
  for (const name of ['shutter-study-gray8.png', 'palette.json', 'acceptance.json', 'SIGNOFF.md',
    'source-linear.f64', 'clock.json', 'clock.csv', 'manifest.json']) {
    assert.ok(existsSync(path.join(dir, name)), `missing ${name}`);
  }
  const verified = await verifyDir({specPath: SPEC, dir});
  assert.equal(verified.ok, true, verified.report ? JSON.stringify(verified.report.checks.filter(c => c.status !== 'pass')) : verified.message);
});

test('a changed white region or delta makes the old palette fail verification', async () => {
  const dir = freshDir();
  await buildAll({specPath: SPEC, outDir: dir});

  const mutated = structuredClone(loadSpec());
  mutated.whiteReference.region = {x0: 75, y0: 24, x1: 76, y1: 24};
  mutated.rulers[1].minCodeDelta = 14;
  const altSpecPath = path.join(dir, 'mutated-spec.json');
  writeFileSync(altSpecPath, JSON.stringify(mutated, null, 2));

  const stale = await verifyDir({specPath: altSpecPath, dir});
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'fingerprint-mismatch');
  assert.notEqual(stale.fp, stale.paletteFingerprint);

  // Rebuilding against the mutated contract produces a fresh bound palette.
  const altDir = freshDir();
  const rebuilt = await buildAll({specPath: altSpecPath, outDir: altDir});
  assert.equal(rebuilt.palette.specFingerprint, contractFingerprint(mutated));
  const fresh = await verifyDir({specPath: altSpecPath, dir: altDir});
  assert.equal(fresh.ok, true, fresh.message || 'rebuilt alt set must verify');
});

test('verdict policy rejects hard failures but reports soft-ruler degradation', () => {
  const spec = loadSpec();
  const checksAllPass = [{id: 'ruler:R1-strip-contrast', status: 'pass'}, {id: 'ruler:R2-near-code-edge', status: 'pass'}, {id: 'ordering:x', status: 'pass'}];
  const rulersPass = [{id: 'R1-strip-contrast', status: 'pass'}, {id: 'R2-near-code-edge', status: 'pass'}];
  assert.equal(deriveVerdict(checksAllPass, rulersPass, spec), 'accepted');

  const softDegradedChecks = [{id: 'ruler:R1-strip-contrast', status: 'pass'}, {id: 'ruler:R2-near-code-edge', status: 'fail'}, {id: 'ordering:x', status: 'pass'}];
  // Note: evaluateAcceptance marks a soft-ruler miss as status 'degraded' on the
  // ruler result while the check record keeps status 'fail'; deriveVerdict only
  // treats hard-gated ruler failures and non-ruler checks as rejecting.
  const rulersDegraded = [{id: 'R1-strip-contrast', status: 'pass'}, {id: 'R2-near-code-edge', status: 'degraded'}];
  assert.equal(deriveVerdict(softDegradedChecks, rulersDegraded, spec), 'accepted-with-degradation');

  const hardFailedChecks = [{id: 'ruler:R1-strip-contrast', status: 'fail'}, {id: 'ruler:R2-near-code-edge', status: 'pass'}];
  assert.equal(deriveVerdict(hardFailedChecks, rulersPass, spec), 'rejected');

  const integrityFailed = [{id: 'png-matches-designed-lut', status: 'fail'}];
  assert.equal(deriveVerdict(integrityFailed, rulersPass, spec), 'rejected');
});

test('shipped deliverables in /workspace/deliverables verify against the canonical spec', async () => {
  if (!existsSync(path.join(DELIV, 'palette.json'))) {
    // Deliverables are generated artifacts; CI can run `npm run build:delivery`.
    return;
  }
  const result = await verifyDir({specPath: SPEC, dir: DELIV});
  assert.equal(result.ok, true, result.message || JSON.stringify(result.report?.checks?.filter(c => c.status !== 'pass'), null, 2));
  assert.equal(result.report.verdict, 'accepted');
});
