# PROGRESS

## Current goal
v2 polish pass on `agent/v2-polish` branched from `origin/main` (2026-12-11).

## Done
- Extracted pure viewer URL state, theme, query-spec, dropout-jump, and benchmark formatting helpers in `viewer/src/state.ts`.
- Added WAI-ARIA `tablist`/`tab`/`tabpanel` semantics and roving-tabindex keyboard navigation (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`) in `viewer/src/navigation.ts` and `viewer/src/App.tsx`, plus sun/moon theme toggle icon and `aria-pressed`.
- Refined `viewer/src/tokens.css` and `viewer/src/styles.css` for WCAG AA >= 4.5:1 contrast across both dark and light themes (removing contrast-lowering opacities on indices), stronger `:focus-visible` rings, screen-reader-only table captions, and zero-overflow responsive layouts at 1280 px and 375 px.
- Added accessible slider `aria-valuetext`, coverage `role="progressbar"`, table captions/scopes, and clamped `dropoutBands` timeline handling in `viewer/src/Timeline.tsx`, `viewer/src/QueryPanel.tsx`, and `viewer/src/Benchmarks.tsx`.
- Expanded viewer tests from 13 to 33 passing Vitest tests across `data.test.ts`, `planner.test.ts`, `state.test.ts`, and `components.test.tsx` (URL state sharing, query-spec export, keyboard tab navigation, dark/light theme toggle and contrast ratios, loading/empty/error states, dropout timeline handling, and benchmark formatting).
- Expanded Rust tests from 66 to 83 passing tests across `sensorlake-core` (25), `sensorlake-gen` (10), `sensorlake-store` (34), and `sensorlake-cli` (14: 3 unit, 4 inspect/bench, 7 round-trip), adding edge-case coverage for dropout-crossing windows, clock-offset alignment, extreme timestamps, zero-coverage windows, multi-chunk boundaries, Arrow IPC round-trip invariants, and CLI argument validation/exit codes.
- Hardened `demo.mjs` with strict CLI flag parsing (`--viewer-only`, `--data-only`, `--no-open`, `--port`, `--help`), exit code 2 on invalid flags or conflicting modes, and clean SIGINT/SIGTERM server shutdown.
- Added `scripts/demo.test.mjs` with 4 passing Node tests verifying CLI flag validation, live `node demo.mjs --viewer-only --no-open` HTTP 200 responses for `/` and `/data/*.json`, and exact README/`docs/demo-results.md` vs `viewer/public/data/bench.json` parity.
- Rendered and visually inspected desktop dark (`1280x1360`), desktop light benchmarks (`1280x1120`), desktop light/query, and mobile (`375x812`) views in headless Chrome against `node demo.mjs --viewer-only --no-open`; saved `docs/images/overview-dark.png`, `docs/images/benchmarks-light.png`, and `docs/images/overview-mobile.png`, replaced the README screenshot placeholder, and updated `docs/inspector.md`.

## Measured verification
- `cargo fmt --all --check`: PASS.
- `cargo clippy --all-targets --locked -- -D warnings`: PASS (zero warnings).
- `cargo test --locked`: PASS (83 passed, 0 failed: 25 `sensorlake-core`, 10 `sensorlake-gen`, 34 `sensorlake-store`, 3 `sensorlake-cli` unit, 4 `inspect_and_bench`, 7 `round_trip`).
- `npm --prefix viewer test`: PASS (4 files, 33 tests passed, 0 failed).
- `npm --prefix viewer run build`: PASS (`tsc --noEmit && vite build`).
- `node --test scripts/demo.test.mjs`: PASS (4 tests passed, 0 failed).
- Headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`) against `node demo.mjs --viewer-only --no-open`: PASS across 7 checked combinations (`overview-dark`, `overview-light`, `benchmarks-light`, `query-dark` at 1280 px; `overview-mobile`, `query-mobile`, `benchmarks-mobile` at 375 px) — `docScrollWidth === innerWidth` (0 px horizontal overflow) and 0 console/runtime errors on every view.
- `python scripts/guard.py docs`, `hygiene`, `diff --base origin/main`, `commits --base origin/main`: PASS (with system Python 3.11; zero protected paths edited).
- Existing measured benchmark fixtures (`viewer/public/data/bench.json`, seed 7, generated 60 s, release, windows/x86_64, 30 timed repeats per case, warm cache) remain unmodified and verified identical to `README.md` and `docs/demo-results.md` (2.0 s window: 2.921 ms indexed vs 48.821 ms full scan, 5.06% decompressed; 59.9 s window: 74.443 ms vs 66.985 ms, 100.00% decompressed; all 10 cases identical).

## Skipped local Python checks and known limits
- `./verify --fast` / `./verify --full`: skipped in PowerShell due to the pre-existing broken `.venv` Python path on Windows; Rust, viewer, Node, and `scripts/guard.py` checks were run directly instead.
- Python toolchain checks skipped locally: `ruff check`, `ruff format --check`, `mypy`, `pytest` unit tests, and `pytest acceptance/` (all require the container/repaired `.venv` Python environment; protected files `.venv`, `pyproject.toml`, `requirements-dev.txt`, `verify`, and `acceptance/**` were left untouched).
- Automated `axe` CLI accessibility audit, `cargo-deny`, cold-cache benchmarks, peak memory profiling, and multi-seed evaluation remain unrun.

## Next steps
1. Run full `./verify --full` and `pytest acceptance/` in CI or devcontainer with working Python tooling.
2. Run an automated axe audit against the served viewer if desired.
3. Python SDK, licensed public sample recording, and notebook remain future milestones.
