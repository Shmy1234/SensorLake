# Inspector and reproducible demo

The inspector is a static React, Vite and TypeScript application in `viewer/`. It reads outputs from the Rust CLI, with no API server or runtime cloud dependency. It adds no packages beyond the viewer scaffold that was already present.

## Workflow and states

Overview shows recording sizes, message counts, per-topic timestamps, generated dropouts, and an estimated MCAP chunk selection track beside the query controls and alignment preview. Query lab adds the full CLI query spec export with the original absolute time origin, preserved with integer arithmetic. The CLI remains responsible for payload decoding, checksums, Arrow output and measured I/O.

Benchmarks reads repeated measurements produced by `sensorlake bench`. The selected case includes median and quartiles, relative decompression, output equality and the environment. The IMU chart plots measured mean absolute ax error against residual offset relative to known skew correction. The timing protocol warms each engine with one untimed run; indexed cases are timed before full scans. These are exploratory single-seed measurements and may have order or cache bias.

Initial fetches show loading placeholders; failed fetches or malformed JSON show a retry action with diagnostic text. An overview with no topics shows an empty recording state. Zero-coverage windows remain valid and display missing rows rather than an application error. Gap, clock and byte metadata come from the generator, inspector and benchmark; no numbers are invented in the browser.

Query parameters preserve the view, theme, start, span, rate, tolerance, correction toggle and selected benchmark case. Use Share view or copy the URL. The static viewer does not accept uploads or execute arbitrary query files. Its local server binds to loopback. Workspace tabs support ARIA tablist roles and arrow, Home and End keyboard navigation; native range, select and checkbox controls provide keyboard paths; tables scroll on narrow screens and reduced-motion preference disables loading animations.

## Reproduction

`node demo.mjs` builds a release binary, generates seed 7 for 60 seconds, indexes it, exports an overview, runs a dropout-crossing query and benchmarks 0.5, 2 and 10 second windows at three seeded positions each, plus a near-full-recording case. Each case has 30 timed repeats. The script then serves the viewer and opens a browser. `--data-only` omits the server and npm installation; `--viewer-only` uses the shipped JSON and skips Rust. `--no-open` leaves browser opening to the caller, and `--port <1-65535>` overrides the default loopback port (`5173`).

The fixture trio is `viewer/public/data/overview.json`, `reference.json` and `bench.json`. `reference.json` pairs a relative-time spec with a measured CLI report. Viewer tests require these fixtures and compare the planner's counts and missing row indices to the CLI. Missing fixtures fail the parity check. Full recording files and build outputs remain in ignored directories. Regenerating measurements intentionally changes the fixture and results report; timing fields are machine-dependent.

Base tolerances are camera 40 ms, IMU 20 ms and lidar 60 ms. The multiplier scales each. Known offsets are the negative generator skew. Camera and lidar use nearest samples; IMU uses linear interpolation with both neighbors in tolerance. A browser preview estimates touched chunks using inclusive timestamp bounds; unusual chunk overlap may make this estimate differ from the engine's per-message chunk index.

## Verification limits

The build, viewer unit/component tests, CLI fixture parity, Node demo server/parity tests, and WCAG AA token contrast checks are measured locally. Desktop (1440 px) and mobile (375 px) layouts in both dark and light themes were verified in Chrome via Playwright with axe-core (0 violations, 0 horizontal overflow, 0 console errors across Overview, Query lab, Chunk replay and Benchmarks), producing the screenshots under `docs/images/`. Chunk replay frames come from `sensorlake query --include-chunks` runs recorded by `scripts/demo-replay.mjs`; they are recorded results, not estimates. Automated axe checks are not wired into the protected root verifier.
