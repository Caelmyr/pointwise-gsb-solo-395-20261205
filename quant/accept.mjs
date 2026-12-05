// Acceptance evaluation: contracted code differences, original-exposure ordering,
// named feature probes (narrow strip / dark row / near-code bright edge) and
// artifact integrity. Produces the machine-readable report and the human sign-off.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {decodeGray8Png} from './png.mjs';
import {codeFromThresholds, orderingAudit, measureAll, nativeLevelMapping} from './allocate.mjs';
import {regionStats} from './source.mjs';
import {contractFingerprint, canonicalJson, sha256Text} from './spec.mjs';
import {WIDTH, HEIGHT} from './source.mjs';

export function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// Pure verdict policy: any failed hard check rejects; a failed degradable
// ruler is reported as degradation and still signs (accepted-with-degradation).
export function deriveVerdict(checks, rulerResults, spec) {
  const hardFailure = c => c.status === 'fail' &&
    (c.id.startsWith('ruler:')
      ? Boolean(spec.rulers.find(r => `ruler:${r.id}` === c.id)?.hardGate)
      : true);
  if (checks.some(hardFailure)) return 'rejected';
  if (rulerResults.some(r => r.status === 'degraded'))
    return spec.acceptance?.softFailureVerdict ?? 'accepted-with-degradation';
  return 'accepted';
}

// Evaluate the contract against an already-built deliverable directory state.
// `built` is the result of buildAll() (in-memory) OR artifacts loaded from disk.
export function evaluateAcceptance(spec, ctx) {
  const {source, codes, pngBuffer, palette, baselines} = ctx;
  const checks = [];
  const add = (id, label, ok, detail) => checks.push({id, label, status: ok ? 'pass' : 'fail', ...detail});

  // ---- integrity -----------------------------------------------------------
  const fp = contractFingerprint(spec);
  add('fingerprint-binding', 'Palette is bound to this exact study contract (white ROI + delta requirements)',
    palette.specFingerprint === fp,
    {paletteFingerprint: palette.specFingerprint, currentSpecFingerprint: fp,
      bound: palette.specFingerprint === fp});

  add('source-evidence-hash', 'Preserved Float64 linear field matches the engine source',
    palette.sourceSha256 === source.fieldSha256,
    {paletteSourceSha256: palette.sourceSha256, engineSourceSha256: source.fieldSha256});

  const pngDecoded = decodeGray8Png(pngBuffer);
  add('png-dimensions-depth', 'Delivered PNG is 96x48 8-bit grayscale',
    pngDecoded.width === WIDTH && pngDecoded.height === HEIGHT,
    {width: pngDecoded.width, height: pngDecoded.height});

  let lutMismatches = 0;
  for (let i = 0; i < source.field.length; i++) {
    if (pngDecoded.codes[i] !== codes[i]) lutMismatches++;
  }
  add('png-matches-designed-lut', 'Every exported PNG code equals the designed LUT applied to the linear source',
    lutMismatches === 0, {mismatchedPixels: lutMismatches, totalPixels: source.field.length});

  const pngSha = sha256Buffer(pngBuffer);
  add('png-hash-recorded', 'Palette/manifest record the exported PNG bytes',
    palette.imageSha256 === pngSha, {recorded: palette.imageSha256, actual: pngSha});

  // ---- code-difference rulers ----------------------------------------------
  const rulerResults = [];
  for (const ruler of spec.rulers) {
    const lowStats = regionStats(source.field, ruler.probes.low.region);
    const highStats = regionStats(source.field, ruler.probes.high.region);
    const lowCodes = [], highCodes = [];
    for (let y = ruler.probes.low.region.y0; y <= ruler.probes.low.region.y1; y++)
      for (let x = ruler.probes.low.region.x0; x <= ruler.probes.low.region.x1; x++)
        lowCodes.push(codes[y * WIDTH + x]);
    for (let y = ruler.probes.high.region.y0; y <= ruler.probes.high.region.y1; y++)
      for (let x = ruler.probes.high.region.x0; x <= ruler.probes.high.region.x1; x++)
        highCodes.push(codes[y * WIDTH + x]);
    const mean = a => a.reduce((p, q) => p + q, 0) / a.length;
    const lowCodeMean = mean(lowCodes), highCodeMean = mean(highCodes);
    const codeDelta = highCodeMean - lowCodeMean;
    const met = codeDelta + 1e-9 >= ruler.minCodeDelta;
    const status = met ? 'pass' : ruler.policy === 'critical' ? 'fail' : 'degraded';
    rulerResults.push({
      id: ruler.id, title: ruler.title, policy: ruler.policy, hardGate: ruler.hardGate,
      region: ruler.region, requiredMinCodeDelta: ruler.minCodeDelta,
      sourceLowMeanE: lowStats.mean, sourceHighMeanE: highStats.mean,
      sourceDeltaE: highStats.mean - lowStats.mean,
      lowZoneCodes: lowCodes, highZoneCodes: highCodes,
      lowMeanCode: round3(lowCodeMean), highMeanCode: round3(highCodeMean),
      codeDelta: round3(codeDelta), achievedCodeDelta: Math.round(codeDelta),
      status,
      marginCodes: round3(codeDelta - ruler.minCodeDelta),
      evidence: {
        lowRegion: ruler.probes.low.region, highRegion: ruler.probes.high.region,
      },
    });
    add(`ruler:${ruler.id}`, `${ruler.id} code-delta contract (${ruler.policy})`, met,
      {required: ruler.minCodeDelta, measuredCodeDelta: round3(codeDelta), status});
  }

  // ---- named feature probes -------------------------------------------------
  const fp2 = spec.featureProbes;
  // narrow strip
  const strip = fp2.narrowStrip;
  const stripRow = source.field.subarray(strip.row * WIDTH, (strip.row + 1) * WIDTH);
  let peakE = 0;
  for (let x = strip.transect.x0; x <= strip.transect.x1; x++) peakE = Math.max(peakE, stripRow[x]);
  const coreCodes = [];
  for (let y = strip.coreRegion.y0; y <= strip.coreRegion.y1; y++)
    for (let x = strip.coreRegion.x0; x <= strip.coreRegion.x1; x++)
      coreCodes.push(codes[y * WIDTH + x]);
  const coreMaxCode = Math.max(...coreCodes);
  // core width: contiguous run around the peak with code >= minCoreCode on the row
  const peakX = strip.transect.x0 + (() => {
    let bx = strip.transect.x0, bv = -1;
    for (let x = strip.transect.x0; x <= strip.transect.x1; x++) if (stripRow[x] > bv) { bv = stripRow[x]; bx = x; }
    return bx - strip.transect.x0;
  })();
  let coreWidth = 0;
  for (let x = peakX; x >= strip.transect.x0; x--) { if (codes[strip.row * WIDTH + x] >= strip.minCoreCode) coreWidth++; else break; }
  for (let x = peakX + 1; x <= strip.transect.x1; x++) { if (codes[strip.row * WIDTH + x] >= strip.minCoreCode) coreWidth++; else break; }
  const stripOk = peakE >= strip.minPeakSourceExposure && coreMaxCode >= strip.minCoreCode && coreWidth <= strip.maxCoreWidthPx && coreWidth >= 1;
  add('feature:narrow-strip', 'Same test piece shows the narrow bright strip with a bright 8-bit core',
    stripOk, {row: strip.row, peakSourceExposure: round6(peakE), coreMaxCode, coreWidthPx: coreWidth,
      thresholds: {minPeakSourceExposure: strip.minPeakSourceExposure, minCoreCode: strip.minCoreCode, maxCoreWidthPx: strip.maxCoreWidthPx}});

  // dark rows (scan all rows)
  const dr = fp2.darkRows;
  const darkRows = [];
  for (let r = 0; r < HEIGHT; r++) {
    let maxE = 0, maxCode = 0;
    for (let x = 0; x < WIDTH; x++) {
      maxE = Math.max(maxE, source.field[r * WIDTH + x]);
      maxCode = Math.max(maxCode, codes[r * WIDTH + x]);
    }
    if (maxE <= dr.maxSourceExposure && maxCode <= dr.maxDeliveredCode) darkRows.push(r);
  }
  const designatedOk = dr.designatedRows.every(r => darkRows.includes(r));
  const darkOk = darkRows.length >= dr.minCount && designatedOk;
  add('feature:dark-row', `At least ${dr.minCount} fully dark row(s) preserved as code ${dr.maxDeliveredCode}`,
    darkOk, {darkRows, count: darkRows.length, designatedRows: dr.designatedRows, designatedPresent: designatedOk});

  // adjacent near-code bright edge pairs
  const edgeResults = [];
  for (const p of fp2.edgePairs ?? []) {
    const ea = source.field[p.a.y * WIDTH + p.a.x];
    const eb = source.field[p.b.y * WIDTH + p.b.x];
    const ca = codes[p.a.y * WIDTH + p.a.x];
    const cb = codes[p.b.y * WIDTH + p.b.x];
    const ordered = (ea < eb && ca <= cb) || (ea > eb && ca >= cb) || ea === eb;
    const gap = Math.abs(cb - ca);
    const ok = ordered && gap >= p.minCodeDelta;
    edgeResults.push({id: p.id, a: p.a, b: p.b, sourceE: [round6(ea), round6(eb)], sourceDeltaE: round6(Math.abs(eb - ea)),
      codes: [ca, cb], codeDelta: gap, requiredMinCodeDelta: p.minCodeDelta, orderingPreserved: ordered, status: ok ? 'pass' : 'fail'});
    add(`feature:${p.id}`, 'Adjacent near-code bright edge keeps source order and the specified code gap',
      ok, edgeResults[edgeResults.length - 1]);
  }

  // ---- global original-exposure ordering audit -----------------------------
  const audit = orderingAudit(source.field, codes, WIDTH, HEIGHT);
  const orderOk = audit.inversions === 0;
  add('ordering:adjacent-pairs', 'No adjacent-pair code inversion against the original linear exposure',
    orderOk, {adjacentPairs: audit.pairs, inversions: audit.inversions, equalCodePairs: audit.equalCodePairs, examples: audit.examples});

  // Every distinct native linear level must survive in strict exposure order.
  const levelMap = nativeLevelMapping(source.field, codes);
  let levelInversions = 0, mergedLevels = 0;
  for (let i = 1; i < levelMap.length; i++) {
    const prev = levelMap[i - 1], cur = levelMap[i];
    if (!prev.codeConsistent || !cur.codeConsistent) mergedLevels++;
    if (cur.dominantCode < prev.dominantCode) levelInversions++;
    if (cur.dominantCode === prev.dominantCode) mergedLevels++;
  }
  const levelsOk = levelInversions === 0;
  add('ordering:native-levels', `All ${levelMap.length} native linear exposure levels keep ordered 8-bit codes`,
    levelsOk, {nativeLevels: levelMap.length, levelInversions, mergedOrSharedCodes: mergedLevels,
      levelMap: levelMap.map(l => ({e: round6(l.e), code: l.dominantCode, codes: l.codes, count: l.count}))});

  // Cross-region comparability: the LUT is a pure global function of exposure.
  // Re-derive every code from the shipped thresholds table and compare.
  let thresholdMismatch = 0;
  for (let i = 0; i < source.field.length; i++) {
    if (codeFromThresholds(palette.thresholds, source.field[i]) !== codes[i]) thresholdMismatch++;
  }
  add('comparability:single-global-lut', 'One global monotone LUT serves every region (no spatial remap)',
    thresholdMismatch === 0 && palette.design?.kind === 'contrast-allocated-monotone-pl-v1',
    {thresholdReproductionMismatches: thresholdMismatch, regionLocalRemap: false});

  // ---- baseline comparisons (design evidence) ------------------------------
  const comparison = {};
  for (const [key, base] of Object.entries(baselines ?? {})) {
    comparison[key] = measureAll(spec, source, base.codes).map(m => ({
      id: m.id, policy: m.policy, required: m.need, measuredCodeDelta: round3(m.measured), met: m.met,
    }));
  }

  // ---- verdict --------------------------------------------------------------
  const verdict = deriveVerdict(checks, rulerResults, spec);
  const hardFailures = checks.filter(c => c.status === 'fail' &&
    (c.id.startsWith('ruler:') ? spec.rulers.find(r => `ruler:${r.id}` === c.id)?.hardGate : true));
  const degraded = rulerResults.filter(r => r.status === 'degraded');

  const report = {
    reportVersion: 1,
    specName: spec.name,
    specFingerprint: fp,
    paletteFingerprint: palette.specFingerprint,
    sourceSha256: source.fieldSha256,
    pngSha256: pngSha,
    generatedBy: 'quant/studio.mjs',
    verdict,
    summary: {
      checksTotal: checks.length,
      checksPassed: checks.filter(c => c.status === 'pass').length,
      hardFailures: hardFailures.map(c => c.id),
      rulers: rulerResults.map(r => ({id: r.id, policy: r.policy, status: r.status,
        requiredMinCodeDelta: r.requiredMinCodeDelta, achievedCodeDelta: r.achievedCodeDelta, marginCodes: r.marginCodes})),
      degradedRulers: degraded.map(r => r.id),
      darkRows,
      edgeResults,
      orderingAudit: {pairs: audit.pairs, inversions: audit.inversions, equalCodePairs: audit.equalCodePairs},
    },
    rulerResults,
    nativeLevelMap: levelMap.map(l => ({e: round6(l.e), code: l.dominantCode, codes: l.codes, count: l.count, codeConsistent: l.codeConsistent})),
    featureResults: {narrowStrip: stripOk ? {status: 'pass', ...{row: strip.row, peakSourceExposure: round6(peakE), coreMaxCode, coreWidthPx: coreWidth}} : {status: 'fail'},
      darkRows: {status: darkOk ? 'pass' : 'fail', darkRows, count: darkRows.length},
      edgePairs: edgeResults},
    orderingAudit: audit,
    checks,
    baselineComparison: comparison,
    contract: {
      whiteReference: spec.whiteReference,
      blackReference: spec.blackReference,
      rulers: spec.rulers.map(r => ({id: r.id, policy: r.policy, minCodeDelta: r.minCodeDelta})),
    },
  };
  return report;
}

function round3(v) { return Math.round(v * 1000) / 1000; }
function round6(v) { return Math.round(v * 1e6) / 1e6; }

export function renderSignoffMarkdown(report) {
  const L = [];
  L.push('# Shutter Study — 8-bit 量化导出验收签认');
  L.push('');
  L.push(`- 结论（verdict）：**${report.verdict}**`);
  L.push(`- 合同指纹 specFingerprint：\`${report.specFingerprint}\``);
  L.push(`- 调色表指纹 paletteFingerprint：\`${report.paletteFingerprint}\``);
  L.push(`- 线性源证据 SHA-256：\`${report.sourceSha256}\``);
  L.push(`- 交付 PNG SHA-256：\`${report.pngSha256}\``);
  L.push('');
  L.push('## 标尺码差验收（按指定码差）');
  L.push('');
  L.push('| 标尺 | 策略 | 要求码差 | 实测码差 | 余量 | 状态 |');
  L.push('| --- | --- | ---: | ---: | ---: | --- |');
  for (const r of report.rulerResults) {
    L.push(`| ${r.id} | ${r.policy} | ${r.requiredMinCodeDelta} | ${r.achievedCodeDelta} (${r.codeDelta}) | ${r.marginCodes} | ${r.status} |`);
  }
  L.push('');
  L.push('## 同试片特征探针（原曝光排序）');
  L.push('');
  const ns = report.featureResults.narrowStrip;
  L.push(`- 狭亮条：row ${ns.row}，峰值线性曝光 ${ns.peakSourceExposure}，核心最高码 ${ns.coreMaxCode}，核心宽度 ${ns.coreWidthPx} px → **${ns.status}**`);
  const dr = report.featureResults.darkRows;
  L.push(`- 暗行：${dr.count} 行全暗（rows ${dr.darkRows?.join(', ') ?? ''}）→ **${dr.status}**`);
  for (const e of report.featureResults.edgePairs) {
    L.push(`- 相邻近码亮边 ${e.id}：e ${e.sourceE[0]}→${e.sourceE[1]}（Δe=${e.sourceDeltaE}），码 ${e.codes[0]}→${e.codes[1]}（Δ码=${e.codeDelta}，要求 ≥${e.requiredMinCodeDelta}），排序保持=${e.orderingPreserved} → **${e.status}**`);
  }
  L.push('');
  L.push(`- 全图相邻像素原曝光排序审计：${report.orderingAudit.pairs} 对，逆序 ${report.orderingAudit.inversions} 处，同码 ${report.orderingAudit.equalCodePairs} 对。`);
  L.push('');
  L.push('## 量化码分配结果（源帧全部 21 个线性曝光等级 → 8 位码）');
  L.push('');
  L.push('| 原曝光 e（线性） | 分配码 c | 样本数 |');
  L.push('| ---: | ---: | ---: |');
  for (const lv of report.nativeLevelMap ?? []) {
    L.push(`| ${lv.e.toFixed(6)} | ${lv.code} | ${lv.count} |`);
  }
  L.push('');
  L.push('分配表的连续决策阈值见 `palette.json` 的 `thresholds[0..255]` 与 `knots`；');
  L.push('映射为单一全局单调函数，不做任何区域局部重映射，因此不同场景区域的同曝光值始终同码、可比较。');
  L.push('');
  L.push('## 基线对照（同一源、同一码差要求）');
  L.push('');
  for (const [name, rows] of Object.entries(report.baselineComparison)) {
    L.push(`- **${name}**：` + rows.map(m => `${m.id} Δc=${m.measuredCodeDelta}/${m.required} ${m.met ? 'pass' : 'degrade/fail'}`).join('；'));
  }
  L.push('');
  L.push('## 签认绑定规则');
  L.push('');
  L.push('本签认仅对上述 specFingerprint、sourceSha256、pngSha256 与 palette 生效。');
  L.push('改动白参考区域或任一码差要求后，合同指纹改变，旧 palette.json 无法通过 `quant/studio.mjs verify`，');
  L.push('必须用新 spec 重新 `build` 并重新验收，旧调色表不得用于签本次图。');
  L.push('');
  return L.join('\n');
}

// Load artifacts from a deliverable directory and re-evaluate (used by verify).
export async function loadContextFromDir(dir, spec, source) {
  const [pngBuf, paletteRaw] = await Promise.all([
    readFile(new URL('shutter-study-gray8.png', dir.endsWith('/') ? dir : dir + '/')),
    readFile(new URL('palette.json', dir.endsWith('/') ? dir : dir + '/'), 'utf8'),
  ]);
  const palette = JSON.parse(paletteRaw);
  // Reconstruct the delivered codes from the palette thresholds/knots exactly as
  // the builder did, then cross-check against the decoded PNG inside evaluate.
  const mapE = (e) => codeFromThresholds(palette.thresholds, e);
  const codes = new Uint8Array(source.field.length);
  for (let i = 0; i < source.field.length; i++) codes[i] = mapE(source.field[i]);
  return {source, codes, pngBuffer: pngBuf, palette, baselines: {}};
}

export {canonicalJson, sha256Text};
