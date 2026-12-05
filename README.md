# Shutter Study

A local virtual camera bench for a uniformly lit moving calibration bar. Set its start and signed speed with time in milliseconds. A global shutter exposes all rows at once. The two rolling directions expose rows in opposite orders. The time includes the complete exposure and the physical fractional width of the bar against each pixel.

Render the field to inspect a row's start, end, area and measured horizontal center. The PNG stores the synthetic linear intensity as gray values. Save and reopen the editable configuration locally. Changing any parameter requires developing a new frame.

Run `python3 -m http.server 21395 --bind 127.0.0.1` and open `http://127.0.0.1:21395/`. Run `node --test --test-reporter=tap` for the test suite.

## Two-frame fusion bench

For two grayscale frames of the same moving bar, each with absolute per-row exposure times, `src/lamp.mjs` models the lamp schedule and `src/capture.mjs` develops lamp-aware actual row readings. A row seen while the lamp is off stays zero but is marked `unlit`; a zero row seen while lit is a real zero-area `dark` measurement. Spatial `cropped` rows (the bar crosses a sensor edge) are kept separate from lamp `truncated` rows (only part of the exposure window was lit).

`src/fusion.mjs` projects every measured centroid to a chosen reference time with the same known signed speed, then classifies each row as `confirmed` (both frames agree), `single-lit`, `cropped`, `proven-dark`, `dark-single`, `unproven`, or `conflict`. `recheck` re-runs the projection at another reference time; raw readings never change and pairwise residuals are reference-time invariant. `reshootPlan` either delivers the partial result when a wide enough evidence run exists or recommends the highest-value short reshoot window.

`src/atlas.mjs` and `src/png.mjs` render a three-panel annotated PNG (frame A, frame B, reference-time fusion) where unproven rows are blue-tinted rather than filled in as true dark, with a color legend. Run the end-to-end bench and write the PNG, machine-readable JSON and traceable ruler report with:

```
node bench/run-study.mjs [output-directory]
```

Outputs land in `bench/out/` by default: `shutter-study-fusion.png`, `fusion-data.json`, and `ruler-report.md`.
