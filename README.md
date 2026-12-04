# Shutter Study

A local virtual camera bench for a uniformly lit moving calibration bar. Set its start and signed speed with time in milliseconds. A global shutter exposes all rows at once. The two rolling directions expose rows in opposite orders. The time includes the complete exposure and the physical fractional width of the bar against each pixel.

Continuous light is the default. Flash illumination lets you enter one or more flashes, each with a start time, an end time and a strength. Outside those flashes the scene is black. Every row clips the flashes to its own open-to-close gate, integrates the bar's real continuous motion over only that genuinely lit sub-interval, and divides by the full row exposure time — never by the flash duration and never by a midpoint sample. A row can be lit by more than one flash, and each flash keeps its own contribution to that row. A flash that only touches the gate edge for zero time does not count.

Click any row in the image (or drag the inspect slider) to see its actual open and close times, the flashes that reached it with their clipped times and durations, and the pixel area, centroid and strength. Download the frame as PNG, or download the per-row record as CSV. Save a setup locally and reopen it to recompute exactly the same frame. Editing the bar, the flashes or any readout setting invalidates the current image until you develop again.

The comparison cards render three ready-made frames and one edge check on the default 96 × 48 bar (left 20 px, width 4 px, speed 1.5 px/ms, 6 ms exposure from 0, 0.5 ms row interval):

- **Global · one flash** — a single 2.25–2.35 ms flash at strength 32; every row sees it, so no row is dark.
- **Rolling down · one flash** — the same flash; rows 0–4 are lit, rows 5–47 are black.
- **Rolling down · flash every 6 ms** — flashes at 2.25, 8.25, 14.25, 20.25 and 26.25 ms; each row group shows the bar at its own flash time, at a different horizontal position, not one global image.
- **Edge check · 5.9–6.1 ms** — row 0 keeps half of the flash (5.9–6.0 ms) and row 1 keeps all of it.

Each card can be loaded into the workbench, and the three main frames can be downloaded directly as PNG.

Run `python3 -m http.server 21395 --bind 127.0.0.1` and open `http://127.0.0.1:21395/`. Run `node --test --test-reporter=tap` for the test suite.
