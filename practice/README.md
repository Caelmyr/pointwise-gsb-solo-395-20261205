# Practice PNG set for the Shutter Study calibration panel

All four images are real **96 × 48, 8-bit grayscale PNGs**, generated with the
same exposure model the workbench uses (`src/frame.mjs` → row windows +
motion integration, then the `src/raster.mjs` `gray()` quantization used by
the Download PNG button).

Regenerate them any time:

```sh
node tools/make-practice.mjs     # writes these PNGs and manifest.json
node tools/calibrate-report.mjs  # decodes the PNGs and prints the A→B→C report
```

Or use the **Generate & download** buttons on `calibrate.html`; the panel
produces the identical pixel fields in the browser and downloads real PNGs.

## Canonical shots (A, B, C)

All three were captured with **Rolling ↑** (bottom row opens first),
**start/open time 1 ms**, **row interval 0.375 ms**, **exposure 4 ms**.

| File | Sheet | Bar width (px) | Start x (px) | Signed speed (px/ms) | Compared original rows | Role |
|---|---|---|---|---|---|---|
| `A.png` | A | 4 | 20.1 | +0.035 | 0, 5, 12, 22, 33, 47 | calibration / screening |
| `B.png` | B | 3.5 | 29 | −1.65 | 0, 5, 13, 23, 35, 47 | calibration / screening |
| `C.png` | C | 5 | 24 | +1.3 | 1, 8, 21, 36, 46 | held-out validation (never screens) |
| `C-down.png` | C↓ conflict | 5 | 24 | +1.3 | 1, 8, 21, 36, 46 | conflict validation, shot **Rolling ↓** with the same timing |

## Expected calibration outcome with the default grid

Directions `global / down / up` × starts `0 / 1 / 2 ms` × intervals
`0.25 / 0.375 / 0.5 ms` × exposures `2 / 4 / 6 ms` (81 candidates),
per-pixel tolerance ±1 gray code:

- **A alone** leaves exactly three sets, all `up` + interval `0.375`:
  `(start 0, exposure 6)`, `(1, 4)` and `(2, 2)` — A’s slow bar cannot tell
  the start/exposure trade-off apart (all selected rows match exactly).
- **Adding B** kills the two impostors (B worst max Δ 45 and 106 codes);
  only **`up · start 1 ms · interval 0.375 ms · exposure 4 ms`** remains,
  with zero residual on A and B.
- **C (up)** checks that same set with **zero residual on all five rows** and
  the apply gate opens.
- **C-down** fails every read row against that set
  (max Δ per row: 232, 237, 119, 234, 232; failing rows
  `1, 8, 21, 36, 46`); the panel blocks applying and never replaces the
  workbench setup.

`manifest.json` records the same parameters in machine-readable form.
