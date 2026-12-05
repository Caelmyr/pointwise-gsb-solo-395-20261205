// Shutter Study quantization studio.
//
//   node quant/studio.mjs build  [--spec quant/study-spec.json] [--out deliverables]
//   node quant/studio.mjs verify [--spec quant/study-spec.json] [--dir deliverables]
//
// build  : reproduce the linear field with the shipped engine, allocate the
//          8-bit code LUT, export the grayscale PNG plus all evidence and the
//          acceptance report / sign-off.
// verify : re-derive the contract fingerprint, rebuild the source, decode the
//          PNG and re-run every acceptance check. A palette bound to a changed
//          white-reference region or code-delta requirement fails immediately
//          with a fingerprint mismatch (the old palette cannot sign the new
//          image).
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import {encodeGray8Png} from './png.mjs';
import {buildSource, fieldEvidenceMeta, WIDTH, HEIGHT} from './source.mjs';
import {designAllocatedLut, designUniformBaseline, designNativeBaseline} from './allocate.mjs';
import {validateSpec, contractFingerprint, sha256Text} from './spec.mjs';
import {evaluateAcceptance, renderSignoffMarkdown, sha256Buffer} from './accept.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DEFAULT_SPEC = path.join(HERE, 'study-spec.json');
const DEFAULT_OUT = path.join(REPO_ROOT, 'deliverables');

function parseArgs(argv) {
  const args = {_: []};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--spec' || a === '--out' || a === '--dir') args[a.slice(2)] = argv[++i];
    else if (a.startsWith('--')) args[a.slice(2)] = true;
    else args._.push(a);
  }
  return args;
}

async function loadSpec(specPath) {
  const resolved = path.resolve(process.cwd(), specPath || DEFAULT_SPEC);
  const spec = JSON.parse(await readFile(resolved, 'utf8'));
  validateSpec(spec);
  return {spec, specPath: resolved};
}

function clockCsv(clock) {
  const rows = ['row,order,mode,start_ms,end_ms,exposure_ms'];
  for (const c of clock) rows.push([c.row, c.order, c.mode, c.startMs, c.endMs, c.exposureMs].join(','));
  return rows.join('\n') + '\n';
}

export async function buildAll({specPath = DEFAULT_SPEC, outDir = DEFAULT_OUT} = {}) {
  const {spec} = await loadSpec(specPath);
  await mkdir(outDir, {recursive: true});

  const source = buildSource(spec);
  const alloc = designAllocatedLut(spec, source);
  const codes = alloc.codes;
  const png = encodeGray8Png(codes, WIDTH, HEIGHT);
  const pngSha = sha256Buffer(png);

  const uniform = designUniformBaseline(spec, source);
  const native = designNativeBaseline(source);
  const uniformPng = encodeGray8Png(uniform.codes, WIDTH, HEIGHT);
  const nativePng = encodeGray8Png(native.codes, WIDTH, HEIGHT);

  const fp = contractFingerprint(spec);
  const palette = {
    format: 'shutter-study-gray8-lut/v1',
    codeDepth: 8,
    grayCodes: [0, 255],
    design: alloc.design,
    specFingerprint: fp,
    specName: spec.name,
    sourceSha256: source.fieldSha256,
    image: {
      file: 'shutter-study-gray8.png', width: WIDTH, height: HEIGHT,
      colorType: 0, bitDepth: 8, encoding: 'png-grayscale', sha256: pngSha,
    },
    imageSha256: pngSha,
    mapRule: 'For exposure e: c = clamp(round(F(e)),0,255), F piecewise linear through knots; thresholds[c] is the minimum e mapping to code >= c.',
    eBlack: alloc.eBlack,
    eWhite: alloc.eWhite,
    blackReferenceLevel: alloc.blackStats,
    whiteReferenceLevel: alloc.whiteStats,
    knots: alloc.knots,
    thresholds: alloc.thresholds,
    budgetSegments: alloc.budgetSegments,
    measuredConstraints: alloc.measured,
    generator: 'quant/studio.mjs',
  };

  const report = evaluateAcceptance(spec, {
    source, codes, pngBuffer: png, palette,
    baselines: {
      'uniform-calibrated-linear': uniform,
      'native-app-round-255e': native,
    },
  });

  const files = {
    'shutter-study-gray8.png': png,
    'shutter-study-uniform8.png': uniformPng,
    'shutter-study-native8.png': nativePng,
    'source-linear.f64': source.fieldBytes,
    'source-meta.json': Buffer.from(JSON.stringify(fieldEvidenceMeta(source, spec), null, 2) + '\n'),
    'clock.json': Buffer.from(JSON.stringify({
      kind: 'shutter-study-row-clock-evidence/v1',
      capture: {...spec.capture},
      mode: spec.capture.mode,
      note: 'Per-row exposure gate windows reproduced by src/timing.mjs rowWindow. order is the readout order index (down: row; up: 47-row; global: 0).',
      clock: source.clock,
    }, null, 2) + '\n'),
    'clock.csv': Buffer.from(clockCsv(source.clock)),
    'palette.json': Buffer.from(JSON.stringify(palette, null, 2) + '\n'),
    'acceptance.json': Buffer.from(JSON.stringify(report, null, 2) + '\n'),
    'SIGNOFF.md': Buffer.from(renderSignoffMarkdown(report)),
  };

  const manifestFiles = [];
  for (const [name, bytes] of Object.entries(files)) {
    await writeFile(path.join(outDir, name), bytes);
    manifestFiles.push({name, bytes: bytes.length, sha256: sha256Buffer(bytes)});
  }
  const manifest = {
    manifestVersion: 1,
    specName: spec.name,
    specPath: path.relative(REPO_ROOT, specPath) || specPath,
    specFingerprint: fp,
    verdict: report.verdict,
    criticalRulers: report.summary.rulers.filter(r => spec.rulers.some(s => s.id === r.id && s.policy === 'critical')),
    degradableRulers: report.summary.degradedRulers,
    sourceSha256: source.fieldSha256,
    primaryImageSha256: pngSha,
    files: manifestFiles,
    rebindRule: 'If the white-reference region or any minCodeDelta changes, contractFingerprint changes; palette.json (bound to the old fingerprint) fails verify against the new spec and must be rebuilt.',
  };
  await writeFile(path.join(outDir, 'manifest.json'), Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));

  return {spec, specPath, source, alloc, palette, report, manifest, outDir};
}

export async function verifyDir({specPath = DEFAULT_SPEC, dir = DEFAULT_OUT} = {}) {
  const {spec} = await loadSpec(specPath);
  const fp = contractFingerprint(spec);
  const dirResolved = path.resolve(process.cwd(), dir);
  const palettePath = path.join(dirResolved, 'palette.json');
  let palette;
  try {
    palette = JSON.parse(await readFile(palettePath, 'utf8'));
  } catch (error) {
    return {ok: false, code: 'no-palette', message: `Cannot read ${palettePath}: ${error.message}`, fp};
  }
  if (palette.specFingerprint !== fp) {
    return {
      ok: false, code: 'fingerprint-mismatch', fp,
      paletteFingerprint: palette.specFingerprint,
      message: [
        'STALE PALETTE / CONTRACT MISMATCH:',
        `  spec (${specPath}) fingerprint  ${fp}`,
        `  palette (${palettePath}) bound to ${palette.specFingerprint}`,
        'The white-reference region or a code-delta requirement changed (or the palette came from another spec).',
        'The old palette must NOT sign this image. Rebuild with: node quant/studio.mjs build --spec <new-spec> --out <dir>',
      ].join('\n'),
    };
  }
  const source = buildSource(spec);
  const png = await readFile(path.join(dirResolved, 'shutter-study-gray8.png'));
  // Reconstruct codes strictly from the shipped thresholds table.
  const codes = new Uint8Array(source.field.length);
  for (let i = 0; i < source.field.length; i++) {
    const e = source.field[i];
    let c = 0;
    for (let k = 0; k <= 255; k++) if (e + 1e-12 >= palette.thresholds[k]) c = k;
    codes[i] = c;
  }
  const report = evaluateAcceptance(spec, {source, codes, pngBuffer: png, palette, baselines: {}});
  const failed = report.checks.filter(c => c.status === 'fail');
  return {ok: report.verdict !== 'rejected' && failed.length === 0, code: report.verdict, report, fp, failed};
}

function printReport(report) {
  console.log(`\n=== Acceptance verdict: ${report.verdict} ===`);
  for (const r of report.rulerResults) {
    console.log(`  [${r.status.padEnd(9)}] ${r.id} (${r.policy}): Δcode=${r.achievedCodeDelta} required≥${r.requiredMinCodeDelta} margin=${r.marginCodes}`);
  }
  const s = report.summary;
  console.log(`  checks ${s.checksPassed}/${s.checksTotal} passed; ordering inversions=${s.orderingAudit.inversions}/${s.orderingAudit.pairs}`);
  if (s.degradedRulers.length) console.log(`  degraded (reported, allowed): ${s.degradedRulers.join(', ')}`);
  for (const c of report.checks.filter(c => c.status !== 'pass')) console.log(`  FAIL ${c.id}: ${JSON.stringify(c.detail)}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] ?? 'build';
  try {
    if (command === 'build') {
      const result = await buildAll({specPath: args.spec, outDir: args.out});
      console.log(`Built deliverables in ${result.outDir}`);
      console.log(`  spec fingerprint  ${result.manifest.specFingerprint}`);
      console.log(`  source sha256     ${result.source.fieldSha256}`);
      console.log(`  PNG sha256        ${result.manifest.primaryImageSha256}`);
      printReport(result.report);
      if (result.report.verdict === 'rejected') process.exitCode = 2;
    } else if (command === 'verify') {
      const result = await verifyDir({specPath: args.spec, dir: args.dir});
      if (!result.ok && result.code === 'fingerprint-mismatch') {
        console.error(result.message);
        process.exit(3);
      } else if (!result.ok && result.code === 'no-palette') {
        console.error(result.message);
        process.exit(4);
      } else {
        printReport(result.report);
        console.log(result.ok ? '\nVERIFY OK — palette, PNG, source and contract are consistent and the acceptance holds.'
          : `\nVERIFY ${result.code.toUpperCase()} — see failed checks above.`);
        if (!result.ok) process.exit(1);
      }
    } else {
      console.error(`Unknown command "${command}". Use build or verify.`);
      process.exit(64);
    }
  } catch (error) {
    console.error(`studio failed: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
  }
}

const invokedDirectly = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invokedDirectly) main();

export {sha256Text};
