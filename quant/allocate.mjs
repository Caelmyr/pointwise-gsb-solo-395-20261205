// Quantization code allocation for the 8-bit delivery device.
//
// The delivery device accepts only gray codes 0..255. The source field holds
// linear exposures e in [0,1] produced row-by-row by the shutter engine.
//
// Design rule (see quant/DESIGN.md): ONE global, strictly monotone mapping
// e -> code for the whole frame. Identical exposure always yields the same
// code in every region, so the image stays brightness-comparable across scene
// areas. Within that constraint we allocate the 256 code slots non-uniformly:
// exposure segments that carry the contracted ruler contrasts receive more
// code steps per unit exposure (contrast-aware allocation), while unremarkable
// bands are compressed. The result is a single custom gray LUT (the "palette")
// bound to the study contract fingerprint.
//
// The allocator works on exposure *segments* between control levels (calibration
// anchors and every probe level). Each segment receives an integer code budget;
// cumulative budgets become the knots of a piecewise-linear map F(e) whose
// rounded output is the delivered code. Constraint spans get guaranteed budget
// floors, and a feedback pass measures the real exported codes and repairs any
// shortfall caused by rounding / zone means.

import {regionStats, median} from './source.mjs';

export const CODE_MIN = 0;
export const CODE_MAX = 255;
const CODE_SPAN = CODE_MAX - CODE_MIN; // 255 intervals between code 0 and 255

function roundCode(v) {
  return Math.max(CODE_MIN, Math.min(CODE_MAX, Math.round(v)));
}

// Piecewise-linear map through sorted knots [{e, code}] (code integers).
export function makePiecewiseMap(knots) {
  const ks = [...knots].sort((a, b) => a.e - b.e);
  // Collapse duplicate exposure knots, keeping the largest code (monotone).
  const merged = [];
  for (const k of ks) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.e - k.e) < 1e-12) {
      if (k.code > last.code) last.code = k.code;
    } else merged.push({...k});
  }
  if (merged.length < 2) throw new Error('quantizer needs at least two knots');
  if (merged[0].code !== CODE_MIN || merged[merged.length - 1].code !== CODE_MAX)
    throw new Error('quantizer endpoints must be codes 0 and 255');
  for (let i = 1; i < merged.length; i++) {
    if (merged[i].code < merged[i - 1].code) throw new Error('quantizer knots must be monotone in code');
  }
  return function mapE(e) {
    if (!Number.isFinite(e)) throw new Error('cannot quantize a nonfinite exposure');
    if (e <= merged[0].e) return CODE_MIN;
    const lastK = merged[merged.length - 1];
    if (e >= lastK.e) return CODE_MAX;
    let lo = 0, hi = merged.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (merged[mid].e <= e) lo = mid; else hi = mid;
    }
    const a = merged[lo], b = merged[hi];
    const t = (e - a.e) / (b.e - a.e);
    return roundCode(a.code + (b.code - a.code) * t);
  };
}

// Exact decision thresholds: threshold[c] = smallest exposure e that maps to a
// code >= c under the rounded piecewise map. Lets any checker reproduce codes
// from palette.json without running this module.
export function thresholdsFromKnots(knots) {
  const ks = [...knots].sort((a, b) => a.e - b.e);
  const thresholds = new Array(CODE_MAX + 1).fill(Infinity);
  thresholds[0] = ks[0].e;
  for (let c = 1; c <= CODE_MAX; c++) {
    const target = c - 0.5; // Math.round(F(e)) === c starts at F(e) = c - 0.5
    let found = null;
    for (let i = 1; i < ks.length; i++) {
      const a = ks[i - 1], b = ks[i];
      if (b.code - a.code === 0) {
        if (a.code === c) { found = a.e; break; }
        continue;
      }
      const fAt = e => a.code + (b.code - a.code) * ((e - a.e) / (b.e - a.e));
      if (target >= a.code - 1e-12 && target <= b.code + 1e-12) {
        // invert F(e)=target
        const t = (target - a.code) / (b.code - a.code);
        found = a.e + t * (b.e - a.e);
        break;
      }
      if (found === null && fAt(b.e) >= target && fAt(a.e) <= target) {
        const t = (target - a.code) / (b.code - a.code);
        found = a.e + t * (b.e - a.e);
        break;
      }
    }
    if (found === null) {
      // Codes skipped by zero-budget segments: threshold is the knot where the
      // map already sits at/above c.
      const k = ks.find(k => k.code >= c);
      found = k ? k.e : ks[ks.length - 1].e;
    }
    thresholds[c] = found;
  }
  return thresholds;
}

export function codeFromThresholds(thresholds, e) {
  let c = 0;
  for (let k = 0; k <= CODE_MAX; k++) if (e + 1e-12 >= thresholds[k]) c = k;
  return c;
}

export function quantizeField(field, mapE) {
  const codes = new Uint8Array(field.length);
  for (let i = 0; i < field.length; i++) codes[i] = mapE(field[i]);
  return codes;
}

export function meanCode(codes, width, region) {
  let sum = 0, n = 0;
  for (let y = region.y0; y <= region.y1; y++)
    for (let x = region.x0; x <= region.x1; x++) { sum += codes[y * width + x]; n++; }
  return sum / n;
}

// Uniform whole-image calibration: linear map from black anchor eBlack to code 0
// and white reference level eWhite to code 255. This is the "global calibration"
// baseline the brief allows; the delivered design is the contrast-allocated map.
export function uniformCalibratedKnots(eBlack, eWhite) {
  if (!(eWhite > eBlack)) throw new Error('white reference must be brighter than black reference');
  return [{e: eBlack, code: 0}, {e: eWhite, code: 255}];
}

function largestRemainder(weights, total) {
  const sumW = weights.reduce((a, b) => a + b, 0);
  if (sumW <= 0) throw new Error('segment weights must be positive');
  const exact = weights.map(w => (w / sumW) * total);
  const budgets = exact.map(v => Math.floor(v));
  let leftover = total - budgets.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({i, frac: v - Math.floor(v)})).sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < leftover; k++) budgets[order[k % order.length].i]++;
  return budgets;
}

// Build the control-level list and constraint spans from the study spec plus
// measured source statistics.
export function collectControls(spec, source) {
  const {field} = source;
  const blackStats = regionStats(field, spec.blackReference.region);
  const whiteStats = regionStats(field, spec.whiteReference.region);
  const eBlack = spec.blackReference.statistic === 'max' ? blackStats.max
    : spec.blackReference.statistic === 'median' ? blackStats.median : blackStats.mean;
  const eWhite = spec.whiteReference.statistic === 'max' ? whiteStats.max
    : spec.whiteReference.statistic === 'median' ? whiteStats.median : whiteStats.mean;

  const levels = [{e: eBlack, role: 'black-anchor'}, {e: eWhite, role: 'white-anchor'}];
  const constraints = []; // {id, policy, a:eLow, b:eHigh, need:codeGap, margin}

  for (const ruler of spec.rulers) {
    const lowS = regionStats(field, ruler.probes.low.region);
    const highS = regionStats(field, ruler.probes.high.region);
    const eLow = ruler.probes.low.statistic ?? 'mean';
    const eHigh = ruler.probes.high.statistic ?? 'mean';
    const lv = eLow === 'median' ? lowS.median : eLow === 'max' ? lowS.max : lowS.mean;
    const hv = eHigh === 'median' ? highS.median : eHigh === 'max' ? highS.max : highS.mean;
    levels.push({e: lv, role: `${ruler.id}:low`}, {e: hv, role: `${ruler.id}:high`});
    constraints.push({
      id: ruler.id, kind: 'ruler', policy: ruler.policy,
      a: Math.min(lv, hv), b: Math.max(lv, hv), need: ruler.minCodeDelta,
      measure: 'zone-mean-code',
      ruler,
    });
  }
  for (const probe of spec.featureProbes?.edgePairs ?? []) {
    const ea = field[probe.a.y * 96 + probe.a.x];
    const eb = field[probe.b.y * 96 + probe.b.x];
    levels.push({e: ea, role: `${probe.id}:a`}, {e: eb, role: `${probe.id}:b`});
    constraints.push({
      id: probe.id, kind: 'edge-pair', policy: 'critical',
      a: Math.min(ea, eb), b: Math.max(ea, eb), need: probe.minCodeDelta,
      measure: 'pixel-code', pair: probe,
    });
  }
  return {eBlack, eWhite, blackStats, whiteStats, levels, constraints};
}

// Construct the contrast-allocated LUT with feedback repair against the actual
// exported codes. Deterministic for a fixed (spec, source) pair.
export function designAllocatedLut(spec, source, {maxRepair = 24} = {}) {
  const W = source.frame.width;
  const controls = collectControls(spec, source);
  const {eBlack, eWhite, constraints} = controls;
  if (!(eWhite > eBlack)) throw new Error('white reference level must exceed black level');

  // Unique sorted exposure knots from all control levels.
  const rawLevels = controls.levels.map(l => l.e).filter(e => e >= eBlack - 1e-12 && e <= eWhite + 1e-12);
  const levels = [...new Set(rawLevels.map(e => Number(e.toFixed(12))))].sort((a, b) => a - b);
  if (levels[0] > eBlack + 1e-9) levels.unshift(eBlack);
  if (levels[levels.length - 1] < eWhite - 1e-9) levels.push(eWhite);
  const segCount = levels.length - 1;
  const segDelta = [];
  for (let i = 0; i < segCount; i++) segDelta.push(Math.max(levels[i + 1] - levels[i], 1e-9));

  // Map an exposure interval [a,b] to the segment index range it spans.
  const spanSegments = (a, b) => {
    const i0 = levels.findIndex(e => e >= a - 1e-10);
    let i1 = levels.findIndex(e => e >= b - 1e-10);
    if (i1 < 0) i1 = segCount;
    return [Math.max(0, i0), Math.min(segCount - 1, i1 - 1)];
  };

  // Initial weights: uniform exposure allocation, with a density boost for
  // every contracted contrast span (requirement drives extra code density).
  const weights = segDelta.map(d => d);
  for (const c of constraints) {
    const [s0, s1] = spanSegments(c.a, c.b);
    const spanWidth = levels[s1 + 1] - levels[s0];
    const boost = Math.max(1, (c.need + 4) / Math.max(spanWidth, 1e-6) / (CODE_SPAN / (eWhite - eBlack)));
    for (let i = s0; i <= s1; i++) weights[i] += segDelta[i] * (boost - 1) / (s1 - s0 + 1);
  }
  let budgets = largestRemainder(weights, CODE_SPAN);

  const buildKnots = () => {
    const knots = [{e: levels[0], code: 0}];
    let code = 0;
    for (let i = 0; i < segCount; i++) {
      code += budgets[i];
      knots.push({e: levels[i + 1], code});
    }
    // Force exact endpoints.
    knots[0].e = eBlack; knots[0].code = 0;
    knots[knots.length - 1].e = eWhite; knots[knots.length - 1].code = CODE_MAX;
    return knots;
  };

  const measureConstraints = (codes) => {
    const results = [];
    for (const c of constraints) {
      let gap;
      if (c.measure === 'zone-mean-code') {
        const r = c.ruler;
        const lowC = meanCode(codes, W, r.probes.low.region);
        const highC = meanCode(codes, W, r.probes.high.region);
        gap = highC - lowC; // signed; high zone is the brighter one by construction
        results.push({id: c.id, policy: c.policy, need: c.need, measured: gap,
          lowMeanCode: lowC, highMeanCode: highC, met: gap + 1e-9 >= c.need});
      } else {
        const p = c.pair;
        const ca = codes[p.a.y * W + p.a.x];
        const cb = codes[p.b.y * W + p.b.x];
        gap = Math.abs(cb - ca);
        results.push({id: c.id, policy: 'critical', need: c.need, measured: gap,
          codeA: ca, codeB: cb, met: gap >= c.need});
      }
    }
    return results;
  };

  let knots = buildKnots();
  let mapE = makePiecewiseMap(knots);
  let codes = quantizeField(source.field, mapE);
  let measured = measureConstraints(codes);
  let iterationsUsed = 0;

  // Feedback repair: add code budget to spans whose real exported gap is short,
  // taking codes from segments outside the critical spans so the total stays 255.
  const criticalSpans = constraints.filter(c => c.policy === 'critical');
  for (let iter = 0; iter < maxRepair; iter++) {
    iterationsUsed = iter + 1;
    const short = measured.filter(m => !m.met);
    if (short.length === 0) break;
    let changed = false;
    for (const m of short) {
      const c = constraints.find(c => c.id === m.id);
      const deficit = Math.max(1, Math.ceil(c.need - m.measured) + 1);
      const [s0, s1] = spanSegments(c.a, c.b);
      // Add to the span's segment with the largest current exposure width.
      let target = s0;
      for (let i = s0 + 1; i <= s1; i++) if (segDelta[i] > segDelta[target]) target = i;
      budgets[target] += deficit;
      // Remove from non-critical outside segments, preferring fattest budgets.
      const protectedSegs = new Set();
      for (const cc of criticalSpans) {
        const [cs0, cs1] = spanSegments(cc.a, cc.b);
        for (let i = cs0; i <= cs1; i++) protectedSegs.add(i);
      }
      const donors = [];
      for (let i = 0; i < segCount; i++) if (!protectedSegs.has(i) && budgets[i] > 1) donors.push(i);
      donors.sort((i, j) => budgets[j] - budgets[i]);
      let need = deficit;
      for (const i of donors) {
        const take = Math.min(need, budgets[i] - 1);
        budgets[i] -= take; need -= take;
        if (need === 0) break;
      }
      // If no outside donor exists, borrow within the span from its fattest
      // segment while keeping every budget non-negative.
      if (need > 0) {
        for (let i = s0; i <= s1 && need > 0; i++) {
          const take = Math.min(need, budgets[i] - (i === target ? 0 : 1));
          if (take > 0 && i !== target) { budgets[i] -= take; need -= take; }
        }
        if (need > 0) budgets[target] -= need; // keep total consistent (rare)
      }
      changed = true;
    }
    if (!changed) break;
    knots = buildKnots();
    mapE = makePiecewiseMap(knots);
    codes = quantizeField(source.field, mapE);
    measured = measureConstraints(codes);
  }

  const thresholds = thresholdsFromKnots(knots);
  // Self-consistency: threshold inverse must reproduce the knot map on samples.
  let mismatch = 0;
  for (let i = 0; i < source.field.length; i++) {
    if (codeFromThresholds(thresholds, source.field[i]) !== codes[i]) mismatch++;
  }
  const budgetSegments = levels.slice(0, -1).map((e0, i) => ({
    e0, e1: levels[i + 1], exposureWidth: levels[i + 1] - e0, codeBudget: budgets[i],
    codesPerExposure: budgets[i] / Math.max(levels[i + 1] - e0, 1e-12),
  }));
  return {
    design: {
      kind: 'contrast-allocated-monotone-pl-v1',
      policy: spec.quantization?.allocation ?? 'segment-budget-with-feedback',
      codeRange: [0, 255],
      endpointRule: 'blackReference anchor -> code 0; whiteReference statistic -> code 255',
      repairMaxIterations: maxRepair,
      repairPassesUsed: iterationsUsed,
      thresholdSelfMismatches: mismatch,
    },
    eBlack, eWhite,
    blackStats: summarizeStats(controls.blackStats),
    whiteStats: summarizeStats(controls.whiteStats),
    knots, thresholds, budgetSegments,
    codes,
    measured,
  };
}

function summarizeStats(s) {
  return {region: s.region, count: s.count, min: s.min, max: s.max, mean: s.mean, median: s.median};
}

// Convenience: build the uniform-calibrated baseline codes + measured gaps.
export function designUniformBaseline(spec, source) {
  const controls = collectControls(spec, source);
  const knots = uniformCalibratedKnots(controls.eBlack, controls.eWhite);
  const mapE = makePiecewiseMap(knots);
  const codes = quantizeField(source.field, mapE);
  const thresholds = thresholdsFromKnots(knots);
  const measured = measureAll(spec, source, codes);
  return {knots, thresholds, codes, measured, eBlack: controls.eBlack, eWhite: controls.eWhite};
}

// App-native export behavior: raster.gray = round(clamp(e)*255), no calibration.
export function designNativeBaseline(source) {
  const knots = [{e: 0, code: 0}, {e: 1, code: 255}];
  const mapE = makePiecewiseMap(knots);
  const codes = quantizeField(source.field, mapE);
  return {knots, codes};
}

export function measureAll(spec, source, codes) {
  const W = source.frame.width;
  const out = [];
  for (const ruler of spec.rulers) {
    const lowC = meanCode(codes, W, ruler.probes.low.region);
    const highC = meanCode(codes, W, ruler.probes.high.region);
    out.push({id: ruler.id, policy: ruler.policy, need: ruler.minCodeDelta,
      measured: highC - lowC, lowMeanCode: lowC, highMeanCode: highC,
      met: highC - lowC + 1e-9 >= ruler.minCodeDelta});
  }
  for (const p of spec.featureProbes?.edgePairs ?? []) {
    const ca = codes[p.a.y * W + p.a.x];
    const cb = codes[p.b.y * W + p.b.x];
    out.push({id: p.id, kind: 'edge-pair', policy: 'critical', need: p.minCodeDelta,
      measured: Math.abs(cb - ca), codeA: ca, codeB: cb, met: Math.abs(cb - ca) >= p.minCodeDelta});
  }
  return out;
}

// Group the field's native exposure samples into levels within `tol` and map
// each group through the delivered codes. The Shutter Study field is analytic
// and contains a small fixed set of linear levels; this audit proves every
// native level keeps an ordered, distinct 8-bit code where the allocation
// allows it.
export function nativeLevelMapping(field, codes, tol = 1e-9) {
  const groups = [];
  for (let i = 0; i < field.length; i++) {
    const e = field[i], c = codes[i];
    let g = groups.find(g => Math.abs(g.e - e) <= tol);
    if (!g) { g = {e, minE: e, maxE: e, count: 0, codeCounts: new Map()}; groups.push(g); }
    g.count++;
    g.minE = Math.min(g.minE, e); g.maxE = Math.max(g.maxE, e);
    g.codeCounts.set(c, (g.codeCounts.get(c) ?? 0) + 1);
  }
  groups.sort((a, b) => a.e - b.e);
  return groups.map(g => {
    const codesUsed = [...g.codeCounts.keys()].sort((a, b) => a - b);
    return {
      e: g.e, eRange: [g.minE, g.maxE], count: g.count,
      codes: codesUsed, dominantCode: codesUsed.reduce((best, c) =>
        (g.codeCounts.get(c) > g.codeCounts.get(best) ? c : best), codesUsed[0]),
      codeConsistent: codesUsed.length === 1,
    };
  });
}

// Count adjacent-pair ordering inversions between source exposure and delivered
// codes over all horizontal/vertical neighbors (the "original exposure order"
// audit on the actual export).
export function orderingAudit(field, codes, W, H) {
  let inversions = 0, pairs = 0, equalCodePairs = 0;
  const examples = [];
  const check = (i, j, coord) => {
    pairs++;
    const e1 = field[i], e2 = field[j], c1 = codes[i], c2 = codes[j];
    if (c1 === c2) equalCodePairs++;
    if ((e1 < e2 - 1e-12 && c1 > c2) || (e1 > e2 + 1e-12 && c1 < c2)) {
      inversions++;
      if (examples.length < 10) examples.push({coord, e: [e1, e2], code: [c1, c2]});
    }
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (x + 1 < W) check(i, i + 1, {from: [x, y], to: [x + 1, y]});
    if (y + 1 < H) check(i, i + W, {from: [x, y], to: [x, y + 1]});
  }
  return {pairs, inversions, equalCodePairs, examples};
}
