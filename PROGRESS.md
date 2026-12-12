# PROGRESS

## Current goal
Release readiness on `work/release-readiness` (2026-12-12): Desktop + CLI. Standalone web viewer retired.

## Done (desktop release slice)
- Upstream audit in `docs/desktop.md`: foxglove/mcap (MIT, benchmark/oracle), apache/datafusion (Apache-2.0, defer stats pruning), huggingface/lerobot (Apache-2.0, defer conversion). No code copied, no new upstream dependency.
- `src/sensorlake`: Python adapter over the Rust CLI (`Recording.seek`, `demo`) and a native Tk inspector (`sensorlake-desktop`). Generate demo (simulated, seed 7, 60 s) or open an indexed MCAP plus truth JSON; each seek is one CLI query, 0.5 s at 20 Hz, three topics, residuals in ms, missing rows, bytes read and decoded chunks.
- Retired `viewer/`, `demo.mjs`, `scripts/demo-*.mjs`, web screenshots, `docs/inspector.md`, `docs/video-notes.md`. Benchmark raw data moved to `docs/data/bench.json`; the CLI `inspect` and `bench` commands remain.
- Evidence (Windows, debug CLI built with `cargo build --locked -j1 -p sensorlake-cli`): `pytest tests -q` 7 passed, including a hidden Tk window seek; ruff, ruff format, mypy strict, guard docs and hygiene pass. Seek at 42.2 s: camera missing on every row (generated dropout), 195,516 of the recording bytes read, chunk [42] decoded. Seek at 1.0 s: camera and IMU present, lidar missing on alternate rows (10 Hz vs 40 ms tolerance), chunk [1].
- Not run this session: `cargo test`/clippy (Rust unchanged), acceptance suite (needs release build), `./verify` under WSL (no cargo/ruff there).

## Next gate
Run clippy and `./verify --full` in the devcontainer; build wheels for other platforms in CI; signed installer.

## Done (packaging and SDK)
- `sensorlake.query(recording, spec)` returns the Arrow table and the CLI report; desktop seek uses it. Tests: valid query (5 rows, chunk [0]) and rejected spec.
- `scripts/package.py` stages `src`, `pyproject.toml`, `setup.py`, README and `target/release/sensorlake.exe` in a temporary folder and runs `pip wheel` there; no repo folder is deleted or written except `dist/` (ignored). `setup.py` marks the distribution platform-specific: `sensorlake-0.0.0-cp311-cp311-win_amd64.whl`, not a universal tag.
- Clean install (fresh venv outside the repo, `python -I`): binary resolved from `site-packages/sensorlake/bin`, `sensorlake-desktop.exe` entry point present. Simulated demo seek at 42.2 s: camera missing, chunk [42], 195,516 of 17,492,528 bytes read. Failures: seek 59501 ms ValueError; absent file SensorlakeError; period_ns 0 SensorlakeError "period_ns must be positive".
- Repo tests: `pytest tests -q` 9 passed; ruff, format, mypy strict pass.
- `cargo test --locked -j1`: 83 passed, 0 failed. `pytest acceptance -q` (release CLI, independent mcap reader reference): 29 passed.
- Limitations: one wheel per platform and Python minor version (built only for CPython 3.11 win_amd64); Linux/macOS wheels unbuilt; no code signing; the desktop needs Tk from the Python install.

## History

## Done (design v5)
- One fixed survey palette in `viewer/src/tokens.css` (ground `#24231e`, surface `#302e26`, accent `#e1a95f`); the dark/light toggle, `theme` URL parameter and `prefers-color-scheme` branch are removed. Contrast is checked in `viewer/src/state.test.ts`.
- Editor-style timeline: track headers with per-topic signal edge, one shared ruler with minor ticks, a single query window spanning every track, and an MCAP chunk lane. At 390 px a topic picker shows one track at a time with the window drawn on it.
- Recording metadata moved under the alignment preview as a ruled log; tabs are text with an underline; replay window motion shortened to 200 ms with an instant reduced-motion path.
- `npm --prefix viewer test`: PASS (5 files, 35 tests). `npm --prefix viewer run build`: PASS. `./verify --fast`: PASS.
- Chrome Playwright on `vite preview`: 0 px horizontal overflow and 0 console errors for overview, query, replay and benchmarks at 1440x900 and 390x844. Screenshots in `docs/images/`. axe-core was not rerun on this layout.

## Previous goal
v4 video-focus pass on `agent/v4-polish` branched from `origin/main` (2026-12-11).

## Done (v4)
- `sensorlake query --include-chunks` adds the decoded chunk indices to the JSON report; the Arrow output and the rest of the report are byte-identical to a run without the flag (`round_trip` integration test).
- `node demo.mjs --data-only` records five 0.5 s, 20 Hz queries across the first generated camera dropout into `viewer/public/data/replay.json` via `scripts/demo-replay.mjs`. Regenerating the five frames with the current release CLI reproduced the committed fixture byte for byte.
- New Chunk replay view: recorded CLI chunk reads on a zoomed timeline with play, pause, step forward, reset and a window slider. It pauses when hidden or scrolled away and plays nothing under reduced motion. The viewer rejects replays whose chunk sizes, row counts or recording fingerprint disagree with the overview. Query lab keeps its labeled browser estimates for custom windows.
- Fixed a regression from the fourth tab: the tab bar overflowed a 375 px screen by 29 px. Now 0 px at 320, 375 and 1440 px on every view.
- Refreshed `docs/images/overview-dark.png`, `benchmarks-light.png`, `overview-mobile.png` and added `replay-dark.png`; README, `docs/inspector.md` and new `docs/video-notes.md` describe the replay and the on-camera numbers with sources.

## Measured verification (v4)
- `cargo fmt --all --check`, `cargo clippy --all-targets --locked -- -D warnings`: PASS.
- `cargo test --locked`: PASS (83 passed, 0 failed).
- `npm --prefix viewer test`: PASS (5 files, 36 tests). `npm --prefix viewer run build`: PASS.
- `node --test scripts/demo.test.mjs`: PASS (4 tests, including README/demo-results parity with bench.json).
- Chrome Playwright + axe-core against `node demo.mjs --viewer-only --no-open`: 16 combinations (Overview, Query lab, Chunk replay, Benchmarks at 1440 and 375 px, dark and light): 0 axe violations, 0 px horizontal overflow, 0 console errors. Replay transport checked: play advances, pause holds, step, slider End, Play again restarts, reduced motion disables Play, 404 and slow replay data show error and loading states.
- `python scripts/guard.py docs`, `hygiene`, `diff --base origin/main`, `commits --base origin/main`: PASS.
- `./verify` not run locally (broken `.venv` path on Windows, unchanged from v3); GitHub CI runs it.

## Skipped under the owner's video-focus override
- `.plans/desktop-feasibility.md` and any desktop shell, `docs/design/motion.md` and `docs/design/qa.md`, forced-colors and 200% zoom sweeps.

## Done (v3)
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
1. Merge the `agent/v4-polish` PR once GitHub CI is green.
2. Sync refreshed captures, including `docs/images/replay-dark.png`, into `Portfolio-2026` once project media sync runs.
3. Python SDK, licensed public sample recording, and notebook remain future milestones.
