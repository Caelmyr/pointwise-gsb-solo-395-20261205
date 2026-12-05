# Shutter Study

A local virtual camera bench for a uniformly lit moving calibration bar. Set its start and signed speed with time in milliseconds. A global shutter exposes all rows at once. The two rolling directions expose rows in opposite orders. The time includes the complete exposure and the physical fractional width of the bar against each pixel.

Render the field to inspect a row's start, end, area and measured horizontal center. The PNG stores the synthetic linear intensity as gray values. Save and reopen the editable configuration locally. Changing any parameter requires developing a new frame.

Run `python3 -m http.server 21395 --bind 127.0.0.1` and open `http://127.0.0.1:21395/`. Run `node --test --test-reporter=tap` for the test suite.

## 8-bit quantization delivery (Shutter Study observer task)

The observer contract lives in [`quant/study-spec.json`](quant/study-spec.json): one frame of the same moving bar (scene `left=20, speed=1.5, barWidth=4`) captured bottom-to-top with `exposure=4 ms, stride=1.5 ms, start=0`, giving 14 fully dark rows, a narrow bright strip on row 24 (peak linear exposure 2/3) and an adjacent near-code crest pair (x76/x77, Δe≈0.0052). It designates the white-reference ROI (row 24 x76–77), the must-pass ruler `R1-strip-contrast` (Δcode ≥ 128) and the degradable ruler `R2-near-code-edge` (Δcode ≥ 8).

A global monotone, contrast-aware 256-code allocation (`quant/allocate.mjs`) maps linear exposure to 8-bit gray codes without any region-local remap, so different scene areas stay comparable, while extra code density is spent on the contracted edge bands. The actual export, evidence and acceptance are in [`deliverables/`](deliverables/):

- `shutter-study-gray8.png` — the delivered 8-bit grayscale 96×48 image (verdict `accepted`; R1 measured Δcode 249, R2 Δcode 10; zero ordering inversions over 9072 neighbor pairs; all 21 native exposure levels keep distinct ordered codes).
- `palette.json` — the bound LUT (knots + exact `thresholds[0..255]`) with the contract fingerprint and source/PNG SHA-256.
- `acceptance.json` / `SIGNOFF.md` / `manifest.json` — full acceptance report, human sign-off and artifact hashes.
- `source-linear.f64` + `source-meta.json` — preserved linear brightness evidence (exact Float64 field from the shipped engine).
- `clock.json` / `clock.csv` — preserved per-row shutter clock windows.
- `rebind-demo.json` + `rebind-alt/` — proof that changing the white ROI or a code delta makes the old palette fail verification (exit 3) until rebuilt under the new fingerprint.

Commands:

```bash
node quant/studio.mjs build  --spec quant/study-spec.json --out deliverables
node quant/studio.mjs verify --spec quant/study-spec.json --dir deliverables
node quant/rebind-demo.mjs
python3 quant/verify_artifacts.py          # language-independent PIL/numpy re-check
node --test --test-reporter=tap   # 39 tests, including test/quant.test.mjs
```

Design rationale, allocation math, the full code table and the rebind rule are documented in [`quant/DESIGN.md`](quant/DESIGN.md). Pass any modified spec (new white ROI or code deltas) to `--spec`; its fingerprint changes and the old palette can no longer sign the new image.
