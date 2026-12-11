# PROGRESS

## Current goal
Finish-and-polish showcase on the existing `agent/v1-finish` branch (2026-12-10).

## Done
- Working Rust generator, temporal index, aligned queries, Arrow output, inspect and bench commands.
- Completed the pre-existing untracked React/Vite/TypeScript viewer scaffold without adding dependencies.
- Added recording timelines, query controls, estimated coverage/reuse/chunk decompression, exact query-spec export and shareable settings.
- Added measured benchmark comparisons, quartiles, output equality and IMU clock-offset error visualization.
- Added dark/light tokens, responsive layouts, keyboard controls, visible focus and loading/empty/error states; browser rendering remains unverified.
- `node demo.mjs` builds the release CLI, generates data, indexes, queries, benchmarks and opens a local inspector; installs locked viewer dependencies if absent.
- `--data-only` regenerates fixtures; `--viewer-only` serves checked-in generated data; `--no-open` omits browser launch.
- Rewrote recruiter README with architecture, quick start, script-generated results and explicit limits. Details: `docs/inspector.md`, `docs/demo-results.md`.
- Recorded pre-existing changes first, then every new logical change in `COMMIT_PLAN.txt`. No commits, branch changes, pushes or factory writes.

## Measured verification
- Baseline and final Rust checks: format and clippy pass; `cargo test --locked` passes 66 tests.
- Viewer: `npm --prefix viewer test` passes 13 tests; production build/typecheck passes.
- Regression tests failed first for missing CLI fixtures, invalid sizes and unsupported shared controls, then passed after fixes.
- Viewer planner matches present, missing row indices and reused counts in a real dropout-crossing CLI report.
- `node demo.mjs --data-only` completes generate/index/inspect/query/bench; the Arrow result is in ignored `artifacts/demo/`.
- `node demo.mjs --viewer-only --no-open` starts the server; dashboard, overview JSON and benchmark JSON return HTTP 200.
- Bench: seed 7, generated 60 s, release, Windows x86_64, 30 timed repeats per case, warm cache; all 10 cases have identical tables/topic reports.
- Example measured 2 s window: indexed median 2.921 ms, full scan 48.821 ms, 5.06% relative decompression. Near-full window: 74.443 ms vs 66.985 ms, 100% decompression.
- Computed text/background token contrast exceeds 4.5:1 in both themes; browser/axe audit remains unverified.
- Node syntax checks, changed-file plan coverage, invisible-Unicode scan and `git diff --check` pass.

## Unavailable checks and known failures
- Direct `./verify --fast` cannot launch in PowerShell. Via bash, fast/full run Rust successfully but Python cannot launch: the existing .venv references an unavailable Python 3.11 interpreter.
- `verify --fast: FAIL  (evidence: artifacts/verify/20261210T234915Z)`; docs/hygiene, Python format/lint/types/tests could not execute.
- `verify --full: FAIL  (evidence: artifacts/verify/20261211T000628Z)`; the same Python issue also blocks diff/commit guards. The root verifier does not run the nested viewer checks; those were run separately.
- Acceptance suite not rerun here. Previous PROGRESS reported 29 passing with `--runxfail`, and strict XPASS failures under the default pending marks. Protected acceptance files remain untouched.
- Browser host unavailable; native Edge automation denied. Desktop/mobile visual review, browser interactions, automatic browser opening and axe results are unverified.
- cargo-deny/license audit, independent verification, peak memory, cold-cache performance and the full multi-seed evaluation remain unrun. No environment setup attempted.

## Limits and next steps
1. Owner runs Python checks/acceptance and reviews the existing protected Cargo.lock plus the pre-existing viewer package/lockfile additions.
2. Complete browser visual and accessibility review; replace the README screenshot placeholder.
3. Apply `COMMIT_PLAN.txt` from a writable Git session; it is intentionally ignored by the existing .git/info/exclude. No PR or push script was created.
4. Python SDK, licensed public sample and notebook remain future work. Measurements cover generated data only; the baseline shares alignment code, and browser plans estimate rather than measure I/O.
