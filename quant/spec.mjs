// Study contract: capture configuration + the calibration/contrast requirements
// that bind a palette to ONE signed image. Any change to the white-reference
// region or to a code-delta requirement changes specFingerprint, so a palette
// built for an older contract can never verify against the new one.
import {createHash} from 'node:crypto';
import {motion} from '../src/scene.mjs';
import {settings} from '../src/timing.mjs';

export const SPEC_VERSION = 1;

// Canonical JSON with sorted object keys so the fingerprint is stable across
// key insertion order and JSON formatting.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
export function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

// The fingerprint covers every contract choice that affects the palette or the
// acceptance verdict. Output paths / report wording are intentionally excluded.
export function contractFingerprint(spec) {
  const contract = {
    specVersion: spec.specVersion,
    capture: spec.capture,
    whiteReference: spec.whiteReference,
    blackReference: spec.blackReference,
    rulers: spec.rulers,
    featureProbes: spec.featureProbes,
    quantization: spec.quantization,
    acceptance: spec.acceptance,
  };
  return sha256Text(canonicalJson(contract));
}

export function validateSpec(spec) {
  const errors = [];
  if (!spec || typeof spec !== 'object') throw new Error('spec must be a JSON object');
  if (spec.specVersion !== SPEC_VERSION) errors.push(`unsupported specVersion ${spec.specVersion} (expected ${SPEC_VERSION})`);
  // The capture must be a legal Shutter Study configuration; this also proves
  // the source field is reproducible by the shipped engine.
  try {
    motion(spec.capture);
    settings(spec.capture);
  } catch (error) {
    errors.push(`illegal capture: ${error.message}`);
  }
  const checkRegion = (region, label) => {
    if (!region) { errors.push(`missing ${label}`); return; }
    for (const key of ['x0', 'y0', 'x1', 'y1']) {
      if (!Number.isInteger(region[key])) errors.push(`${label}.${key} must be an integer`);
    }
    if (Number.isInteger(region.x0) && Number.isInteger(region.x1) && region.x0 > region.x1)
      errors.push(`${label}: x0>x1`);
    if (Number.isInteger(region.y0) && Number.isInteger(region.y1) && region.y0 > region.y1)
      errors.push(`${label}: y0>y1`);
    if (region.x0 !== undefined && (region.x0 < 0 || region.x1 > 95)) errors.push(`${label}: x outside 0..95`);
    if (region.y0 !== undefined && (region.y0 < 0 || region.y1 > 47)) errors.push(`${label}: y outside 0..47`);
  };
  checkRegion(spec.whiteReference?.region, 'whiteReference.region');
  checkRegion(spec.blackReference?.region, 'blackReference.region');
  if (!Array.isArray(spec.rulers) || spec.rulers.length !== 2)
    errors.push('exactly two ruler regions are required (one critical, one degradable)');
  for (const ruler of spec.rulers ?? []) {
    checkRegion(ruler.region, `ruler ${ruler.id}.region`);
    if (!['critical', 'degradable'].includes(ruler.policy))
      errors.push(`ruler ${ruler.id}: policy must be "critical" or "degradable"`);
    if (!Number.isFinite(ruler.minCodeDelta) || ruler.minCodeDelta < 1 || ruler.minCodeDelta > 255)
      errors.push(`ruler ${ruler.id}: minCodeDelta must be in 1..255`);
    for (const side of ['low', 'high']) {
      const zone = ruler.probes?.[side];
      checkRegion(zone?.region, `ruler ${ruler.id}.probes.${side}.region`);
    }
  }
  if (errors.length) throw new Error(`Invalid study spec:\n - ${errors.join('\n - ')}`);
  return true;
}
