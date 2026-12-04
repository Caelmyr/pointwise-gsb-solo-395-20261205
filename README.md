# Shutter Study

A local virtual camera bench for a uniformly lit moving calibration bar. The bar can follow either its original uniform-speed motion or a timed waypoint track: enter the left edge position at each time in milliseconds. The bar moves at constant speed between consecutive waypoints, and holds at the nearest endpoint outside the waypoint span. Waypoint times must be finite and strictly increasing.

A global shutter exposes all rows at once. The two rolling directions expose rows in opposite orders, with a configurable delay per row. Each row is cut by its real open and close times. A pixel's gray value is the fraction of that row's full exposure during which the same source pixel is covered by the bar; a fold-back that sweeps the same pixel twice counts both passes. The part of the bar outside the sensor adds no light, and bright or dark values are always scaled by the complete row exposure time.

Render the field and select an original row to inspect its open and close times, average bar width, measured horizontal center, and the per-trajectory-segment contributions of one chosen source pixel, in chronological order, including the exact overlap interval and order of every segment.

Two editable row-acceptance conditions are available: a minimum average in-sensor bar width and an allowed centroid range. The panel lists the original rows that pass, the rows that fail with their concrete reasons, and the black rows separately. Editing a threshold re-judges the current pixels without changing the PNG; editing the track or an exposure parameter invalidates the old frame and verdict so they must be developed again.

The PNG stores the synthetic linear intensity as gray values. A measurements CSV carries the original row numbers together with open/close times, average width, centroid, peak and verdict. Save and reopen the editable configuration locally; the same track, exposure and conditions recompute the identical frame.

Run `python3 -m http.server 21395 --bind 127.0.0.1` and open `http://127.0.0.1:21395/`. Run `node --test --test-reporter=tap` for the test suite.
