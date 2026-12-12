# SensorLake release readiness

Local branch `work/release-readiness`, December 12, 2026. Desktop, CLI and Python SDK. The web viewer is retired. See [usage](USAGE.md) and [desktop coverage and dependency sources](docs/desktop.md).

## Windows x64, CPython 3.11

- `python scripts/package.py --smoke` passed. Cargo built the locked release with one job. The CLI extracted from the ZIP generated and indexed a 10 s simulated recording. A fresh temporary environment installed the wheel and PyArrow 26.0.1 and inspected that recording. The GUI entry point opened a real Tk window, generated a 60 s demo and checked ten rows, missing camera data, chunk 42 and a read under one quarter of the recording at 42200 ms. The window closed on completion.
- Both archives passed ZIP integrity checks and include usage and notices. Local outputs are in ignored `artifacts/release/`. The wheel installs console and GUI commands. It needs Tk and PyArrow. The independent CLI ZIP needs neither.
- Git Bash `./verify --full` with GUARD_BASE=origin/main and CARGO_BUILD_JOBS=1 recorded evidence in `artifacts/verify/20261212T161507Z/`. Python passed 41 tests (12 SDK/desktop and 29 independent acceptance), Ruff format and lint, and strict mypy. Rust formatting and locked all-target Clippy with warnings denied passed. All 83 Rust tests passed. That run preceded the approved migration of the retired website tests.
- After the approved [test migration](docs/test-migration.md), hosted verification on a190b6b failed Ruff formatting and line length. Formatting the guard preserved its Python syntax tree. The complete Windows verification passed with the approved protected changes enabled against origin/main. Evidence is in `artifacts/verify/20261212T212333Z/`.

## Desktop design

- 2026-12-12: targeted fixes on top of release-readiness: clam theme from the project palette, action bar, empty state, minimum size, screenshot at docs/images/desktop.png.

## Remaining gates

- The draft PR needs a fresh hosted check, including serial Linux, Windows and macOS distribution builds. Only Windows ran locally. Linux uses Xvfb. The desktop distribution is a platform wheel, with one build per host and CPython minor version.
- All demo data are generated. Public recording rights, multi-seed evaluation, peak memory and cold-cache measurements remain open.
