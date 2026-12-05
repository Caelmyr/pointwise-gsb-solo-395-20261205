// Demonstrates the rebind rule from the brief:
//   "After changing the white-reference region or the code-delta requirement,
//    the old palette must not be used to sign this image."
//
// Steps:
//   1. Mutate the canonical contract: move the designated white-reference ROI
//      (row 24 x76-77 -> x75-76) and tighten the degradable ruler / edge-pair
//      code-delta requirements (R2 8 -> 14; near-edge 6 -> 10).
//   2. Persist the mutated contract as quant/study-spec.rebind-demo.json.
//   3. Verify the CANONICAL deliverables/ palette against the MUTATED spec:
//      must fail with code 'fingerprint-mismatch' (old palette rejected).
//   4. Build a fresh deliverable set for the mutated contract into
//      deliverables/rebind-alt/ and verify it: must pass with the new fingerprint.
//   5. Write deliverables/rebind-demo.json with the recorded evidence.
//
// Run: node quant/rebind-demo.mjs
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildAll, verifyDir} from './studio.mjs';
import {contractFingerprint} from './spec.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const CANON_SPEC = path.join(HERE, 'study-spec.json');
const ALT_SPEC = path.join(HERE, 'study-spec.rebind-demo.json');
const CANON_DIR = path.join(REPO, 'deliverables');
const ALT_DIR = path.join(CANON_DIR, 'rebind-alt');
const RECORD = path.join(CANON_DIR, 'rebind-demo.json');

const canon = JSON.parse(await readFile(CANON_SPEC, 'utf8'));
const alt = structuredClone(canon);
alt.name = 'Shutter Study — REBIND DEMO contract (mutated white ROI + tighter code deltas)';
alt.description = 'Mutation of the canonical contract used only to prove palette/contract binding: the white-reference ROI moves from row 24 x76-77 to x75-76, R2 minCodeDelta tightens 8->14 and the near-edge pair 6->10. The canonical palette must fail verification against this spec; a rebuild produces a new bound palette.';
alt.whiteReference = {
  ...alt.whiteReference,
  id: 'white-crest-r24x75-76-MUTATED',
  note: 'MUTATED white reference region (was x76-77): now the rising crest pixels x75 (e~0.6198) and x76 (e=0.6667); max statistic still anchors code 255 at 2/3 but the contract region/fingerprint changed.',
  region: {x0: 75, y0: 24, x1: 76, y1: 24},
};
const r2 = alt.rulers.find(r => r.id === 'R2-near-code-edge');
r2.minCodeDelta = 14;
r2.note = 'MUTATED requirement: tightened from 8 to 14 code difference.';
alt.featureProbes.edgePairs[0].minCodeDelta = 10;
alt.featureProbes.edgePairs[0].id = 'near-code-bright-edge-r24x76-77-tighter';

await writeFile(ALT_SPEC, JSON.stringify(alt, null, 2) + '\n');
await mkdir(ALT_DIR, {recursive: true});

const canonFp = contractFingerprint(canon);
const altFp = contractFingerprint(alt);

// 3. Old palette vs new contract -> must be rejected on fingerprint.
const stale = await verifyDir({specPath: ALT_SPEC, dir: CANON_DIR});
const staleRejected = stale.ok === false && stale.code === 'fingerprint-mismatch';

// 4. Rebuild for the mutated contract and verify the new set.
const built = await buildAll({specPath: ALT_SPEC, outDir: ALT_DIR});
const fresh = await verifyDir({specPath: ALT_SPEC, dir: ALT_DIR});

const record = {
  kind: 'palette-rebind-demo/v1',
  generatedBy: 'quant/rebind-demo.mjs',
  mutations: [
    {field: 'whiteReference.region', from: canon.whiteReference.region, to: alt.whiteReference.region},
    {field: 'rulers[R2-near-code-edge].minCodeDelta', from: canon.rulers.find(r => r.id === 'R2-near-code-edge').minCodeDelta, to: 14},
    {field: 'featureProbes.edgePairs[0].minCodeDelta', from: canon.featureProbes.edgePairs[0].minCodeDelta, to: 10},
  ],
  canonicalSpecFingerprint: canonFp,
  mutatedSpecFingerprint: altFp,
  fingerprintsDiffer: canonFp !== altFp,
  stalePaletteCheck: {
    command: 'node quant/studio.mjs verify --spec quant/study-spec.rebind-demo.json --dir deliverables',
    resultCode: stale.code,
    rejected: staleRejected,
    message: stale.message ?? null,
    exitCodeWouldBe: 3,
  },
  rebuiltForMutatedContract: {
    dir: path.relative(REPO, ALT_DIR),
    verdict: built.report.verdict,
    newPaletteFingerprint: built.palette.specFingerprint,
    verifyOk: fresh.ok,
    verifyCode: fresh.code,
    rulers: built.report.rulerResults.map(r => ({id: r.id, policy: r.policy, status: r.status,
      required: r.requiredMinCodeDelta, achieved: r.achievedCodeDelta})),
    edgePairs: built.report.featureResults.edgePairs.map(e => ({id: e.id, status: e.status, codeDelta: e.codeDelta, required: e.requiredMinCodeDelta})),
  },
  conclusion: staleRejected && fresh.ok
    ? 'PASS: the old palette is rejected for the mutated contract; the rebuilt palette is bound to the new fingerprint and signs the new image.'
    : 'FAIL: rebind mechanism did not behave as expected.',
};
await writeFile(RECORD, JSON.stringify(record, null, 2) + '\n');

console.log(JSON.stringify(record, null, 2));
if (!record.conclusion.startsWith('PASS')) process.exit(1);
