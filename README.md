# Shutter Study

A local virtual camera bench for a uniformly lit moving calibration bar. Set its start and signed speed with time in milliseconds. A global shutter exposes all rows at once. The two rolling directions expose rows in opposite orders. The time includes the complete exposure and the physical fractional width of the bar against each pixel.

Render the field to inspect a row's start, end, area and measured horizontal center. The PNG stores the synthetic linear intensity as gray values. Save and reopen the editable configuration locally. Changing any parameter requires developing a new frame.

Run `python3 -m http.server 21395 --bind 127.0.0.1` and open `http://127.0.0.1:21395/`. Run `node --test --test-reporter=tap` for the test suite (or `npm test`).

## Calibration panel (`calibrate.html`)

Open `http://127.0.0.1:21395/calibrate.html` (or the **Calibration panel →** link in the workbench header). It recovers the forgotten readout from 96×48 grayscale calibration PNGs:

1. **Practice set** — generate and download real PNGs with the workbench exposure model (`A.png`, `B.png`, `C.png`, `C-down.png`), or load the staged workflow: **Stage 1 · A only** → **Stage 2 · add B** → **Stage 3 · A + B + C**. You can also import your own PNG(s); the file is decoded with the browser's real PNG decoder and read at native 96×48 pixels (no scaling, no interpolation).
2. **Candidate list** — tick the directions to try (`global`, `down`, `up`) and edit the comma-separated opening times, row intervals and exposure lengths; set the per-pixel tolerance in gray codes (default 1). The default grid is 3 × 3 × 3 × 3 = 81 sets.
3. **Sheets** — for each PNG enter the moving bar's actual width, start x and signed speed, and the original rows to compare (comma list or `0-47` range). Each sheet is either a **Calibration** sheet that screens candidates, a **Validation** sheet held out from screening, or **Excluded**.
4. **Screening** — every candidate is rendered through the original `develop()` exposure path and quantized with the same 8-bit `gray()` mapping as the PNG export, then compared code-for-code on the selected rows. Each sheet card lists its read rows, per-row sample count (96), maximum |Δ| gray codes, differing pixels and a residual strip; the ledger lists all candidates with per-sheet worst deviations (click a row to focus the cards). A candidate survives only when **every read row of every calibration sheet** is within tolerance. A-only leaves three sets for the supplied A; adding B leaves exactly `up · start 1 ms · interval 0.375 ms · exposure 4 ms`. Multiple survivors are reported as **Undetermined**.
5. **Held-out check & apply** — the validation sheet C never participates in screening; the unique set is checked against it and the panel reports actual residuals and failing rows. For the supplied C the residual is exactly zero. The extra `C-down.png` conflict image (same C bar shot Rolling ↓) fails rows 1, 8, 21, 36, 46 with max Δ 232/237/119/234/232 and blocks applying. When the gate passes, **Apply the unique readout to the workbench** writes the four camera parameters and opens `index.html?applied=1`, where the workbench fills the form and develops a frame with the calibrated timing. Any change to an image, scene, rows or candidate list recomputes the gate; a stale pass can never be applied.
6. **Save / Open** — the study (PNG gray codes, scene parameters, rows, candidate lists) is stored in `localStorage` under `shutter-study/calibration/v1` and restored and re-judged on reopen; **Export/Import JSON** moves a study file.

The panel's pure engine is `src/calibrate/engine.mjs` (screening, residuals, fingerprint, persistence); the preset exercise lives in `src/calibrate/practice-spec.mjs`; the DOM controller is `src/calibrate/calibrate.mjs`.

## Practice PNG generation and CLI report

```sh
node tools/make-practice.mjs    # regenerate practice/*.png + manifest.json
node tools/calibrate-report.mjs # decode the shipped PNGs and print the A→B→C/C↓ report
```

`practice/README.md` documents every sheet's parameters and the expected screening outcome. The Node PNG codec used by the tools is dependency-free (`tools/png-codec.mjs`). Tests for the engine, the exercise narrative, the tolerance gate, persistence and the PNG codec are in `test/calibrate.test.mjs`.
