# Shutter Study

A local virtual camera bench for a uniformly lit moving calibration bar. Set its start and signed speed with time in milliseconds. A global shutter exposes all rows at once. The two rolling directions expose rows in opposite orders. The time includes the complete exposure and the physical fractional width of the bar against each pixel.

The workbench has two selectable benches:

- **Average brightness (original mode).** Each cell integrates the bar coverage over that row's real open gate and divides by the exposure, so the PNG stores the synthetic linear average intensity as gray values. Inspect a row's start, end, area and measured horizontal center.
- **Full-well test plate (满阱试片).** For every cell the gate integral is multiplied by the supplied light intensity (charge per ms) to obtain the **unclipped incident charge** — never divided by exposure and never gray-clipped first. Each cell has a filled full-well capacity. Within a row, a cell keeps at most its well and only the overflow moves to the chosen direction's next cell, where it is pooled with that cell's own incident charge and can chain through several cells. Charge reaching the selected drain column (排漏列, 0-based; switchable off) disappears together with that column's own incident charge and is never passed on; spill past the array edge is counted as boundary outflow in its own ledger category. Rows never mix.

  The plate always shows three grayscale maps colored by **retained charge ÷ the single shared well** (no per-row contrast stretch): the reference map with no horizontal flow and only well clipping, plus the true left-flow and right-flow maps. Each map's **Download PNG** exports the same 96 × 48 grayscale pixels that are painted on screen. Click a cell (or use the row/column sliders) to compare, for each map, its original incident charge, the charge incoming from the upstream cell, its own retained charge, and where its outflow went (next cell / drain / camera edge). The selected row's table reconciles incident total = retained + clipped + drained + boundary, and the evidence list logs every transfer, drain absorption and boundary exit.

  Two one-click presets reproduce the handed-down checks: **A** (bar start 0, width 1.5, speed 0.5 px/ms, downward row scan, first row at 0 ms, 1 ms row interval, 2 ms open, intensity 2, well 2, drain column 3 — row 0 incident 2/3.5/0.5 with right retention 2/2/2 and 1.5 left boundary loss; row 1 incident 0.5/3.5/2 with 1.5 reaching drain column 3) and **C** (drain off, global shutter, bar start 93.5, width 2.5, intensity 4 — right flow sends exactly 11 units out of the last column).

Save and reopen the editable configuration locally (both benches and all plate parameters are persisted). Changing any parameter invalidates the frame; press **Develop frame · 重算** to recompute.

Run `python3 -m http.server 21395 --bind 127.0.0.1` and open `http://127.0.0.1:21395/`. Run `node --test --test-reporter=tap` for the test suite (scene/timing/aperture/frame/raster/session mechanics plus the plate spill and reconciliation checks in `test/plate.test.mjs`).
