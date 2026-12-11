# PROGRESS

## Current goal
v3 design pass on `agent/v3-design` branched from `origin/main` (2026-12-11).

## Done
- Adopted the SensorLake semantic token system in `viewer/src/tokens.css` (deep graphite `#10151d` dark default, warm ivory `#f3f1eb` light theme honoring `prefers-color-scheme`, camera blue `#7daef1`, IMU violet `#b7a0f2`, lidar amber `#e6b86b`, OKLCH focus/selection progressive enhancement, and WCAG AA >= 4.5:1 / non-text >= 3:1 contrast verified in `viewer/src/state.test.ts`).
- Split viewer styling into `viewer/src/styles.css`, `viewer/src/timeline.css`, and `viewer/src/evidence.css` with top workspace navigation, responsive 1440 px and 375 px layouts, reduced-motion guards, and forced-colors boundaries; updated `viewer/index.html` favicon to match the v3 palette.
- Exposed `touchedChunks` from `viewer/src/estimate.ts` and added an MCAP chunk selection track to `viewer/src/Timeline.tsx` so users see estimated decoded vs skipped chunks alongside camera, IMU, and lidar tracks, clock offsets, and generated dropouts.
- Redesigned the inspector layout in `viewer/src/App.tsx`, `viewer/src/Timeline.tsx`, `viewer/src/QueryPanel.tsx`, and `viewer/src/Benchmarks.tsx` to show the full 60 s recording timeline at 375 px phone width with zero horizontal scroll, place query controls ahead of the `ESTIMATED` alignment preview, keep measured benchmark results separately labeled (`Measured on generated data`) with the 59.9 s near-full counterexample surfaced in the Overview summary, and fix the duplicate landmark name on the scrollable benchmark table.
- Expanded `viewer/src/state.test.ts` and `viewer/src/components.test.tsx` to cover `parseTheme` system fallback, updated semantic token contrast pairs, chunk selection rendering, near-full counterexample summary text, and unique table landmark labeling.
- Verified the running app in Chrome via Playwright and `axe-core` across 10 combinations at 1440 px and 375 px in dark and light themes (`overview`, `query`, `benchmarks`) plus keyboard tab navigation (`ArrowRight`, `End`, `Home`), dropout jump, and theme toggle.
- Refreshed `docs/images/overview-dark.png`, `docs/images/benchmarks-light.png`, and `docs/images/overview-mobile.png`, and updated `README.md` and `docs/inspector.md`.

## Measured verification
- `cargo fmt --all --check`: PASS.
- `cargo clippy --all-targets --locked -- -D warnings`: PASS (zero warnings).
- `cargo test --locked`: PASS (83 passed, 0 failed: 25 `sensorlake-core`, 10 `sensorlake-gen`, 34 `sensorlake-store`, 3 `sensorlake-cli` unit, 4 `inspect_and_bench`, 7 `round_trip`).
- `npm --prefix viewer test`: PASS (4 files, 33 tests passed, 0 failed).
- `npm --prefix viewer run build`: PASS (`tsc --noEmit && vite build`).
- `node --test scripts/demo.test.mjs`: PASS (4 tests passed, 0 failed).
- Chrome Playwright + `axe-core` against `node demo.mjs --viewer-only --no-open`: PASS across 10 combinations (`overview`, `query`, `benchmarks` at 1440 px dark/light; `overview` dark/light, `query` dark, `benchmarks` light at 375 px): 0 axe violations, 0 console/page errors, `scrollWidth === innerWidth` (0 px horizontal overflow) on every view, plus keyboard tab navigation, dropout jump, and theme toggle verified.
- `python scripts/guard.py docs`, `hygiene`, `diff --base origin/main`, `commits --base origin/main`: PASS (with system Python 3.11; zero protected paths edited).
- Existing measured benchmark fixtures (`viewer/public/data/bench.json`, seed 7, generated 60 s, release, windows/x86_64, 30 timed repeats per case, warm cache) remain unmodified and verified identical to `README.md` and `docs/demo-results.md` (2.0 s window: 2.921 ms indexed vs 48.821 ms full scan, 5.06% decompressed; 59.9 s window: 74.443 ms vs 66.985 ms, 100.00% decompressed; all 10 cases identical).

## Skipped local Python checks and known limits
- `./verify --fast` / `./verify --full`: skipped in PowerShell due to the pre-existing broken `.venv` Python path on Windows; Rust, viewer, Node, and `scripts/guard.py` checks were run directly instead, and GitHub CI runs the full workflow.
- Python toolchain checks skipped locally: `ruff check`, `ruff format --check`, `mypy`, `pytest` unit tests, and `pytest acceptance/` (all require the container/repaired `.venv` Python environment; protected files `.venv`, `pyproject.toml`, `requirements-dev.txt`, `verify`, and `acceptance/**` were left untouched).
- `cargo-deny`, cold-cache benchmarks, peak memory profiling, and multi-seed evaluation remain unrun.

## Next steps
1. Wait for GitHub CI to pass on the `agent/v3-design` PR and merge into `main`.
2. Sync refreshed captures into `Portfolio-2026` once project media sync runs.
3. Python SDK, licensed public sample recording, and notebook remain future milestones.
