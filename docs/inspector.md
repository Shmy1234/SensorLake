# Inspector and reproducible demo

The inspector is a static React, Vite and TypeScript application in `viewer/`. It reads outputs from the Rust CLI, with no API server or runtime cloud dependency. It adds no packages beyond the viewer scaffold that was already present.

## Workflow and states

Overview shows recording sizes, message counts, per-topic timestamps and generated dropouts. Query lab changes a start time, window length, output rate, tolerance multiplier and clock correction. Timestamp plans report present, missing and reused rows. Export writes a CLI-compatible query with the original absolute time origin, preserved with integer arithmetic. The CLI remains responsible for payload decoding, checksums, Arrow output and measured I/O.

Benchmarks reads repeated measurements produced by `sensorlake bench`. The selected case includes median and quartiles, relative decompression, output equality and the environment. The IMU chart plots measured mean absolute ax error against residual offset relative to known skew correction. The timing protocol warms each engine with one untimed run; indexed cases are timed before full scans. These are exploratory single-seed measurements and may have order or cache bias.

Initial fetches show loading placeholders; failed fetches or malformed JSON show a retry action with diagnostic text. An overview with no topics shows an empty recording state. Zero-coverage windows remain valid and display missing rows rather than an application error. Gap, clock and byte metadata come from the generator, inspector and benchmark; no numbers are invented in the browser.

Query parameters preserve the view, theme, start, span, rate, tolerance and correction toggle. Use Share view or copy the URL. The static viewer does not accept uploads or execute arbitrary query files. Its local server binds to loopback. Native range, select and checkbox controls provide keyboard paths; tables scroll on narrow screens and reduced-motion preference disables loading animations.

## Reproduction

`node demo.mjs` builds a release binary, generates seed 7 for 60 seconds, indexes it, exports an overview, runs a dropout-crossing query and benchmarks 0.5, 2 and 10 second windows at three seeded positions each, plus a near-full-recording case. Each case has 30 timed repeats. The script then serves the viewer and opens a browser. `--data-only` omits the server and npm installation; `--viewer-only` uses the shipped JSON and skips Rust. `--no-open` leaves browser opening to the caller.

The fixture trio is `viewer/public/data/overview.json`, `reference.json` and `bench.json`. `reference.json` pairs a relative-time spec with a measured CLI report. Viewer tests require these fixtures and compare the planner's counts and missing row indices to the CLI. Missing fixtures fail the parity check. Full recording files and build outputs remain in ignored directories. Regenerating measurements intentionally changes the fixture and results report; timing fields are machine-dependent.

Base tolerances are camera 40 ms, IMU 20 ms and lidar 60 ms. The multiplier scales each. Known offsets are the negative generator skew. Camera and lidar use nearest samples; IMU uses linear interpolation with both neighbors in tolerance. A browser preview estimates touched chunks using inclusive timestamp bounds; unusual chunk overlap may make this estimate differ from the engine's per-message chunk index.

## Verification limits

The current build, unit tests and CLI fixture parity are measured locally. Browser access failed and native Edge access was denied, so responsive rendering, actual browser interactions and axe results are unverified. No automated browser audit is wired into the protected root verifier. A human visual and accessibility review remains required before treating the UI as validated.
