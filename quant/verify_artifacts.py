#!/usr/bin/env python3
"""Independent artifact verifier for the Shutter Study 8-bit delivery.

Reads only the language-neutral deliverable files (spec JSON, palette JSON,
Float64 source evidence, 8-bit PNG) and re-checks, without the Node pipeline:

  * contract fingerprint binding (white ROI + code-delta requirements);
  * source evidence SHA-256 and shape;
  * PNG is 96x48 8-bit grayscale and every code equals palette.thresholds(e);
  * the two ruler code deltas meet the spec policy;
  * named features (dark rows, narrow strip, adjacent near-code edge);
  * zero ordering inversions between linear exposure and delivered codes.

Exit codes: 0 accept / accepted-with-degradation; 1 contract or check failure;
3 stale palette / fingerprint mismatch (same convention as studio verify).

Usage: python3 quant/verify_artifacts.py [--spec quant/study-spec.json]
                                          [--dir deliverables]
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

W, H = 96, 48


def js_number(x):
    """Format a float the way JavaScript JSON.stringify does for our contract."""
    if isinstance(x, bool):
        return "true" if x else "false"
    if isinstance(x, int):
        return str(x)
    x = float(x)
    if math.isnan(x) or math.isinf(x):
        raise ValueError("JSON has no NaN/Infinity")
    if x.is_integer() and abs(x) < 1e15:
        return str(int(x))
    s = repr(x)  # shortest round-trip decimal, like V8's ToString
    if "e" not in s and "E" not in s:
        return s
    mant, exp_s = s.lower().split("e")
    exp = int(exp_s)
    if -6 <= exp < 21:  # ECMAScript fixed-decimal range
        if "." in mant:
            whole, frac = mant.split(".")
            digits = whole + frac
            pos = len(whole) + exp
        else:
            digits = mant
            pos = len(mant) + exp
        if pos <= 0:
            return "0." + "0" * (-pos) + digits
        if pos >= len(digits):
            return digits + "0" * (pos - len(digits))
        return digits[:pos] + "." + digits[pos:]
    return f"{mant}e{exp:+d}"


def canonical_json(value):
    """Mirror quant/spec.mjs canonicalJson exactly (sorted keys, compact)."""
    if value is None or isinstance(value, (str, bool, int, float)):
        if isinstance(value, str):
            return json.dumps(value, ensure_ascii=False)
        if isinstance(value, bool):
            return "true" if value else "false"
        if isinstance(value, (int, float)):
            return js_number(value)
        return "null"
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(v) for v in value) + "]"
    keys = sorted(value.keys())
    return "{" + ",".join(f"{json.dumps(k, ensure_ascii=False)}:{canonical_json(value[k])}" for k in keys) + "}"


def contract_fingerprint(spec):
    contract = {
        "specVersion": spec["specVersion"],
        "capture": spec["capture"],
        "whiteReference": spec["whiteReference"],
        "blackReference": spec["blackReference"],
        "rulers": spec["rulers"],
        "featureProbes": spec["featureProbes"],
        "quantization": spec["quantization"],
        "acceptance": spec["acceptance"],
    }
    return hashlib.sha256(canonical_json(contract).encode("utf-8")).hexdigest()


def region_mean(a, region):
    return float(a[region["y0"]:region["y1"] + 1, region["x0"]:region["x1"] + 1].mean())


def region_codes(codes, region):
    return codes[region["y0"]:region["y1"] + 1, region["x0"]:region["x1"] + 1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", default="quant/study-spec.json")
    ap.add_argument("--dir", default="deliverables")
    args = ap.parse_args()
    root = Path.cwd()
    spec_path = Path(args.spec)
    d = Path(args.dir)
    if not spec_path.is_absolute():
        spec_path = root / spec_path
    if not d.is_absolute():
        d = root / d

    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    fp = contract_fingerprint(spec)
    palette = json.loads((d / "palette.json").read_text(encoding="utf-8"))

    if palette.get("specFingerprint") != fp:
        print("STALE PALETTE / CONTRACT MISMATCH")
        print(f"  spec fingerprint     {fp}")
        print(f"  palette fingerprint  {palette.get('specFingerprint')}")
        print("Rebuild with: node quant/studio.mjs build --spec <new-spec> --out <dir>")
        return 3

    errors, notes = [], []

    f64_path = d / "source-linear.f64"
    field_bytes = f64_path.read_bytes()
    if hashlib.sha256(field_bytes).hexdigest() != palette["sourceSha256"]:
        errors.append("source-linear.f64 SHA-256 does not match palette.sourceSha256")
    field = np.frombuffer(field_bytes, dtype="<f8").reshape(H, W)
    if field.size != W * H:
        errors.append(f"source field size {field.size} != {W*H}")

    img = Image.open(d / "shutter-study-gray8.png")
    if img.mode != "L" or img.size != (W, H):
        errors.append(f"PNG must be 8-bit grayscale {W}x{H}, got mode={img.mode} size={img.size}")
    png_codes = np.array(img, dtype=np.uint8)

    thr = np.asarray(palette["thresholds"], dtype=np.float64)
    if thr.size != 256 or np.any(np.diff(thr) < -1e-9):
        errors.append("palette.thresholds must be 256 non-decreasing values")
    eps = 1e-12
    # Largest k with thresholds[k] <= e + eps  (mirrors codeFromThresholds).
    lut_codes = np.searchsorted(thr, field.ravel() + eps, side="right") - 1
    lut_codes = np.clip(lut_codes, 0, 255).astype(np.uint8).reshape(H, W)
    mismatches = int(np.count_nonzero(lut_codes != png_codes))
    if mismatches:
        errors.append(f"{mismatches} PNG pixels do not match palette.thresholds applied to the source")

    # Ruler code deltas (mean code of high zone minus mean code of low zone).
    ruler_status = []
    for ruler in spec["rulers"]:
        low = region_codes(png_codes, ruler["probes"]["low"]["region"]).astype(np.float64)
        high = region_codes(png_codes, ruler["probes"]["high"]["region"]).astype(np.float64)
        delta = float(high.mean() - low.mean())
        met = delta + 1e-9 >= ruler["minCodeDelta"]
        status = "pass" if met else ("fail" if ruler["policy"] == "critical" else "degraded")
        ruler_status.append((ruler["id"], ruler["policy"], ruler["minCodeDelta"], round(delta, 3), status))
        if status == "fail":
            errors.append(f"critical ruler {ruler['id']}: Δcode={delta:.3f} < {ruler['minCodeDelta']}")
        elif status == "degraded":
            notes.append(f"degradable ruler {ruler['id']}: Δcode={delta:.3f} < {ruler['minCodeDelta']} (reported)")

    # Dark rows.
    dr = spec["featureProbes"]["darkRows"]
    dark_rows = [r for r in range(H)
                 if field[r].max() <= dr["maxSourceExposure"] and png_codes[r].max() <= dr["maxDeliveredCode"]]
    if len(dark_rows) < dr["minCount"] or any(r not in dark_rows for r in dr["designatedRows"]):
        errors.append(f"dark-row probe failed: dark rows={dark_rows}")

    # Narrow strip.
    ns = spec["featureProbes"]["narrowStrip"]
    row = ns["row"]
    peak_e = float(field[row, ns["transect"]["x0"]:ns["transect"]["x1"] + 1].max())
    core = region_codes(png_codes, ns["coreRegion"])
    core_max = int(core.max())
    peak_x = int(ns["transect"]["x0"] + np.argmax(field[row, ns["transect"]["x0"]:ns["transect"]["x1"] + 1]))
    core_width = 0
    for x in range(peak_x, ns["transect"]["x0"] - 1, -1):
        if png_codes[row, x] >= ns["minCoreCode"]:
            core_width += 1
        else:
            break
    for x in range(peak_x + 1, ns["transect"]["x1"] + 1):
        if png_codes[row, x] >= ns["minCoreCode"]:
            core_width += 1
        else:
            break
    if not (peak_e >= ns["minPeakSourceExposure"] and core_max >= ns["minCoreCode"]
            and 1 <= core_width <= ns["maxCoreWidthPx"]):
        errors.append(f"narrow-strip probe failed: peakE={peak_e:.4f} coreMax={core_max} width={core_width}")

    # Adjacent near-code edge pairs.
    for p in spec["featureProbes"].get("edgePairs", []):
        a, b = p["a"], p["b"]
        ea, eb = float(field[a["y"], a["x"]]), float(field[b["y"], b["x"]])
        ca, cb = int(png_codes[a["y"], a["x"]]), int(png_codes[b["y"], b["x"]])
        ordered = (ea < eb and ca <= cb) or (ea > eb and ca >= cb) or ea == eb
        gap = abs(cb - ca)
        if not ordered or gap < p["minCodeDelta"]:
            errors.append(f"edge pair {p['id']}: ordered={ordered} Δcode={gap} < {p['minCodeDelta']}")

    # Global adjacent-pair ordering inversion audit.
    inv = 0
    for y in range(H):
        for x in range(W - 1):
            e1, e2 = field[y, x], field[y, x + 1]
            c1, c2 = png_codes[y, x], png_codes[y, x + 1]
            if (e1 < e2 - 1e-12 and c1 > c2) or (e1 > e2 + 1e-12 and c1 < c2):
                inv += 1
    for y in range(H - 1):
        for x in range(W):
            e1, e2 = field[y, x], field[y + 1, x]
            c1, c2 = png_codes[y, x], png_codes[y + 1, x]
            if (e1 < e2 - 1e-12 and c1 > c2) or (e1 > e2 + 1e-12 and c1 < c2):
                inv += 1
    if inv != 0:
        errors.append(f"ordering inversions: {inv}")

    print(f"spec fingerprint {fp}")
    print("ruler code deltas (required):")
    for rid, policy, req, delta, status in ruler_status:
        print(f"  [{status:<9}] {rid} ({policy}): Δc={delta} required>={req}")
    print(f"dark rows: {dark_rows}")
    print(f"strip row {row}: peakE={peak_e:.6f} coreMaxCode={core_max} coreWidth={core_width}px")
    print(f"ordering inversions over adjacent pairs: {inv}")
    for n in notes:
        print("NOTE:", n)
    if errors:
        print("PYTHON VERIFY FAIL:")
        for e in errors:
            print(" -", e)
        return 1
    verdict = "accepted-with-degradation" if any(s[4] == "degraded" for s in ruler_status) else "accepted"
    print(f"PYTHON VERIFY OK — verdict {verdict}; all artifact checks pass.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
