# SensorLake release readiness

Local branch `work/release-readiness`, December 12, 2026. Desktop, CLI and Python SDK. The web viewer is retired. See [usage](USAGE.md) and [desktop coverage and dependency sources](docs/desktop.md).

## Windows x64, CPython 3.11

- `python scripts/package.py --smoke` passed. Cargo built the locked release with one job. The CLI extracted from the ZIP generated and indexed a 10 s simulated recording. A fresh temporary environment installed the wheel and PyArrow 26.0.1 and inspected that recording. The GUI entry point opened a real Tk window, generated a 60 s demo and checked ten rows, missing camera data, chunk 42 and a read under one quarter of the recording at 42200 ms. The window closed on completion.
- Both archives passed ZIP integrity checks and include usage and notices. Local outputs are in ignored `artifacts/release/`. The wheel installs console and GUI commands. It needs Tk and PyArrow. The independent CLI ZIP needs neither.
- Git Bash `./verify --full` with GUARD_BASE=origin/main and CARGO_BUILD_JOBS=1 recorded evidence in `artifacts/verify/20261212T161507Z/`. Python passed 41 tests (12 SDK/desktop and 29 independent acceptance), Ruff format and lint, and strict mypy. Rust formatting and locked all-target Clippy with warnings denied passed. All 83 Rust tests passed. Full verification failed only at the diff guard below.

## Remaining gates

- Protected packaging and CI changes in `pyproject.toml` and `.github/workflows/verify.yml` require the protected-change label. The diff guard also checks the five deleted viewer test files individually. The desktop suite runs without display skips. Guard migration is separate and the guard was left intact.
- Serial Linux, Windows and macOS CI builds are configured. Only Windows ran locally. Linux uses Xvfb. No hosted run, signing, publishing or installer build was performed. The desktop distribution is a platform wheel, with one build per host and CPython minor version.
- All demo data are generated. Public recording rights, multi-seed evaluation, peak memory and cold-cache measurements remain open.
