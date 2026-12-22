# SensorLake | Decode only the robot data a query needs

**Extract aligned training windows without decoding an entire recording.**

Camera frames, IMU samples and point clouds arrive at different rates and on clocks that disagree. SensorLake indexes an MCAP recording once, selects the chunks needed for a window, and returns an Arrow table with explicit gaps, frame reuse and I/O accounting.

**Rust / MCAP / zstd / Arrow IPC / Tauri and Tk desktops** | **Measured on real robot readings and generated data** | **Independent Python acceptance reference**

[Sahil Regonda](https://github.com/Shmy1234) | [Website](#website) | [Desktop inspector](#desktop-inspector) | [Benchmark method](docs/demo-results.md)

This repository contains a working Rust query engine, its CLI, a Windows Tauri demo panel and a Python Tk recording inspector. The bundled demo recordings are **generated**, with seeded clock skew and dropouts. No robot hardware, cloud account or dataset download is needed.

## Which reader wins?

On [generated data](site/data/runs/benchmarks.json), SensorLake's best window was **47.9x faster than a full scan**. On [real SCITOS G5 ultrasound readings](docs/robot.md), the official indexed MCAP reader led at 0.5 and 60 seconds in the original study. A full scan won at 600 seconds. See the [aligned comparison](docs/dense.md) for the follow-up and [prior art](docs/desktop.md) for MCAP, DataFusion and LeRobot.

## First offline query

Use Git Bash at the checkout root with the [pinned Rust toolchain](rust-toolchain.toml), native build tools and Cargo's default target directory. On a connected machine, run `cargo fetch --locked` once if the dependencies are uncached. The block prints a fresh directory and leaves your shell in the checkout. No Python, account or dataset download is needed.

```bash
(
set -eu
cargo build --release --locked --offline -j1 -p sensorlake-cli
cli="$PWD/target/release/sensorlake"
mkdir -p artifacts
cd "$(mktemp -d artifacts/query.XXXXXXXX)"
pwd
"$cli" generate --seed 7 --duration-s 60 --out demo.mcap --truth truth.json
sha256sum demo.mcap > original.sha256
"$cli" index demo.mcap
cat > query.json <<'JSON'
{"start_ns":1700000042200000000,"period_ns":50000000,"count":10,
 "topics":[
  {"topic":"/camera","method":"nearest","tolerance_ns":40000000,"offset_ns":-8732008},
  {"topic":"/imu","method":"nearest","tolerance_ns":40000000,"offset_ns":-38037771},
  {"topic":"/lidar","method":"nearest","tolerance_ns":40000000,"offset_ns":18858742}]}
JSON
printf '{}\n' > invalid.json
if "$cli" query demo.mcap --spec invalid.json --out bad.arrow --report bad.json
then exit 1
else test "$?" -eq 2
fi
"$cli" query demo.mcap --spec query.json --out window.arrow --report report.json --include-chunks
sha256sum -c original.sha256
cat report.json
)
```

Expect one error and exit 2 for the empty object. The block checks that status and retries with the complete spec. `demo.mcap: OK` confirms the recording still matches its original SHA-256. Keep `demo.mcap.slidx` beside the recording. For a missing or stale index (exit 3), verify the recording and rerun the index step.

The offsets negate this seed's clock skews in `truth.json`. Starting at 42.2 s, each row selects the nearest sample within 40 ms after correction. In `window.arrow`, ten `t_ns` values span 42.20 through 42.65 s at 50 ms intervals. All camera cells are null during the dropout. IMU fills every row and lidar misses zero-based rows 1, 3, 5, 7 and 9. A gap keeps its row.

`report.json` lists those gaps, zero reuse and decoded chunk `[42]`. The engine decoded 15 messages and decompressed 209,251 bytes. It read 195,516 recording bytes and 91,697 index bytes.

**Earlier walkthrough** [watch the two-minute demo](docs/media/walkthrough.mp4). It walks through the real app, the key code and the measured results, with music, sound effects and burned-in captions. An [SRT copy](docs/media/walkthrough.srt) and the [image credits](docs/media/walkthrough-credits.md) are alongside.

## Measured results

In the original study on [real SCITOS G5 ultrasound readings](docs/robot.md) with a reconstructed 9 Hz clock, all 270 timed Arrow outputs matched. At 0.5 s the official indexed MCAP reader took **1.022 ms**, SensorLake **1.045 ms** and the full scan **12.689 ms** at the median. The official reader also led at 60 s. At 600 s the full scan won at **26.698 ms** versus 28.242 ms for MCAP and 39.095 ms for SensorLake. Building the sidecar cost another 12.035 ms once. [Raw results](docs/data/robot.json)

In the [ordered-selection replay](docs/dense.md) on the same recording, MCAP led at 0.5 s (0.944 versus 1.032 ms). At 60 s SensorLake's 2.737 ms and MCAP's 2.758 ms had overlapping middle halves and the leader varied across runs. At 600 s SensorLake improved from 28.462 to 27.070 ms in the paired comparison but still trailed scan (20.808 ms) and MCAP (21.847 ms). The 132,525-byte sidecar added 24.7% and cost 10.461 ms to build. MCAP skips chunk CRC prevalidation. SensorLake and scan keep it enabled. These warm runs on one small synchronous recording cannot predict general robotics performance.

On generated data, the best of [10 measured windows](site/data/runs/benchmarks.json) ran **47.9x faster** at the median. For the 0.5 s window starting at 58.453 s, the index decoded 20 of 7,428 messages and decompressed 1.69% of the full scan's bytes. Median latency fell from 53.49 ms to 1.12 ms. All 10 outputs matched the full scan, which was faster for the 59.9 s window.

<!-- demo-results:start -->
windows/x86_64, 16 logical CPUs, release build, warm cache. Seed 7, generated 60 s recording, 30 timed repeats per case.

| Evidence | Window | Indexed median | Full scan median | Decompressed vs full scan | Identical output |
|---|---|---|---|---|---|
| Measured on generated data | 2.0 s | 2.921 ms | 48.821 ms | 5.06% | yes |
| Measured on generated data | 59.9 s | 74.443 ms | 66.985 ms | 100.00% | yes |
<!-- demo-results:end -->

These are demonstration measurements, not a completed research evaluation. Latency excludes Arrow file serialization. The near-full-recording case shows the limit of selective decoding. [All cases, method and environment](docs/demo-results.md) and [raw measurements](docs/data/bench.json) include quartiles, byte counters and alignment errors. Regenerate measurements with `sensorlake bench`.

The full-decode baseline uses the same alignment logic as the indexed engine. The separate Python acceptance tests use an independent MCAP reader and alignment reference.

| Additional evidence | Result | Provenance / reproduce |
|---|---|---|
| Short-window speedup | 16.7x median for the reported 2.0 s window | Derived from measured medians; seed 7, warm cache, 30 repeats |
| Temporal sidecar size | 89.5 KiB for a 16.68 MiB recording (0.52%) | Measured by `sensorlake inspect` |
| Chunk replay | 1 to 2 of 61 chunks decoded per 0.5 s window at 20 Hz | Recorded Rust CLI queries with `--include-chunks` |
| Camera gap | Missing rows: 0, 5, 10, 3, 0 over five replay windows | Recorded Rust CLI results |
| Tests | Rust and Python desktop suites | [PROGRESS.md](PROGRESS.md), commands below |

## Key Engineering Highlights & Tradeoffs

- **Decode-aware temporal selection.** A fingerprinted sidecar narrows the chunks to read; the store verifies checksums and reports actual decompression. Mixed-topic chunks remain indivisible, and near-full queries can be slower than scanning.
- **Explicit clock alignment.** Supplied per-topic offsets align disagreeing clocks. Nearest samples use earlier-sample tie breaking; bounded interpolation, gaps and frame reuse stay explicit. Offset correction does not estimate clock drift.
- **Separate estimates from execution.** Query lab plans from timestamps; Chunk replay displays recorded Rust reads and rejects inconsistent fingerprints, chunk sizes or row counts. These website views use recorded data. The local desktops execute the CLI.
- Seeded JPEG camera, JSON IMU and binary XYZI lidar recordings with zstd compression and chunk CRCs.
- Atomic Arrow IPC output plus a JSON I/O report; invalid requests, stale indexes and corrupt recordings have distinct exit codes.
- Recording inspection, a full-decode baseline, repeated latency measurements and ground-truth alignment-error analysis.
- A chunk replay of recorded CLI queries with play, pause, step, reset and a window slider; it pauses when hidden and stays static under reduced motion.
- A static, dark-first inspector with light mode, keyboard controls, shareable query settings, loading/empty/error states and responsive layouts.

## System Architecture

```mermaid
flowchart LR
    CLI["Rust CLI"] --> GEN["gen: seeded MCAP + truth"]
    CLI --> STORE["store: index, chunk reads, CRC, Arrow"]
    STORE --> CORE["core: validation, alignment, interpolation"]
    GEN --> MCAP["MCAP recording"]
    MCAP --> STORE
    CLI --> JSON["inspect + benchmark JSON"]
    PANEL["Tauri local demo"] --> CLI
    DESK["Tk desktop inspector"] --> SPEC["query.json"]
    SPEC --> CLI
```

| Module | Responsibility |
|---|---|
| [sensorlake-core](crates/sensorlake-core) | Query validation, alignment and interpolation; no I/O |
| [sensorlake-store](crates/sensorlake-store) | Temporal sidecars, selective reads, CRC and Arrow output |
| [sensorlake-gen](crates/sensorlake-gen) | Seeded MCAP fixtures and independent generator truth |
| [sensorlake-cli](crates/sensorlake-cli) | Inspection, queries, full-scan baseline and benchmarks |
| [desktop](desktop/README.md) | Windows portable Tauri panel with its own CLI copy |
| [src/sensorlake](src/sensorlake) | Python adapter over the CLI and Tk desktop inspector |

Core logic performs no I/O. The generator shares no code with the query path. Store owns recording access and serialization; the CLI composes them. The desktop inspector only displays results the Rust CLI measured. [Specification](docs/spec.md) · [Architecture](docs/architecture.md) · [Desktop](docs/desktop.md).

## Website

The `site/` folder holds the hosted demo: a Next.js app that shows pre-computed Rust CLI runs from the simulated recordings, with a guest workspace, library, query lab, chunk replay, benchmarks and an AI copilot.

| Home | Dashboard |
|---|---|
| ![Home, light](site/docs/screenshots/home-desktop-light.png) | ![Dashboard, light](site/docs/screenshots/dashboard-desktop-light.png) |
| ![Home, dark](site/docs/screenshots/home-desktop-dark.png) | ![Dashboard, dark](site/docs/screenshots/dashboard-desktop-dark.png) |

**Look and motion.** The homepage hero shows the seed 7 recording's 61 zstd chunks. A 0.5 s query window moves across the recorded replay windows and lifts the chunks each one decoded, with the decoded byte share beside it. Headline metrics count up from the benchmark data, and cards reveal in sequence as you scroll. A warm paper palette with grain and a glass card is used in light and dark mode. Every number comes from `site/data/runs`. All motion stops under `prefers-reduced-motion`.

Run it locally with Node 20+:

```sh
cd site
npm install
cp .env.example .env.local
npm run dev
```

Without `DATABASE_URL` the site uses an embedded PGlite database. The dev server runs at http://localhost:3000. Set your own `BETTER_AUTH_SECRET` before deploying, and `OPENAI_API_KEY` to enable the copilot. Every variable is listed in [site/.env.example](site/.env.example). Site checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Desktop inspector

**Windows offline demo.** Build the [portable Tauri package](desktop/README.md) with `.\desktop\package.ps1`, extract the ZIP to a fresh directory and launch `sensorlake-desktop.exe` beside `sensorlake.exe`. Use Run local query. Each run generates a simulated recording and returns the Arrow and report paths. WebView2 is required. Leave Load UI, sign-in and Push unused for local work. With `SENSORLAKE_BIN` unset, Tauri uses only its sibling. An override must be an absolute path to an existing engine. Clear an invalid override before restarting.

**Tk inspector and standalone CLI.** To open a generated recording and its truth file or seek repeatedly, use the [Python wheel](USAGE.md). Its launcher also uses the name `sensorlake-desktop`. Use the virtual environment path to select Tk. Build on each target OS with the pinned Rust toolchain and CPython 3.11 with Tk. Run `python scripts/package.py --smoke` from the repository root (on headless Linux use `xvfb-run -a python scripts/package.py --smoke`). This builds with one Cargo job, writes a CLI ZIP and platform wheel under `artifacts/release/`, then installs into a temporary environment and opens and closes the native inspector. The wheel installs both commands and requires PyArrow. The ZIP runs independently.

For development on Windows with Python 3.11+ and Tk, run

```sh
cargo build --release --locked -p sensorlake-cli
python -m venv .venv && .venv/Scripts/python -m pip install -e .
.venv/Scripts/sensorlake-desktop
```

Generate demo creates a **simulated** seeded recording, indexes it and opens it. Open recording takes an indexed `.mcap` plus its truth JSON. Each seek runs one CLI query for a 0.5 s window at 20 Hz across `/camera`, `/imu` and `/lidar` and shows per-row residuals in ms after known skew correction, `missing` rows, recording and index bytes read, and decoded chunk indices. Tk checks a nonempty `SENSORLAKE_BIN` first, then its bundled CLI, local release and debug builds, and finally PATH. From Python, `sensorlake.query(path, spec)` returns a pyarrow table and the I/O report.

## Verification & Reproducibility

```sh
cargo fmt --all --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
python -m pytest tests acceptance -q
```

See PROGRESS.md for recorded counts; they are historical verification, not a claim that every environment can run them unchanged. Repository guards: `python scripts/guard.py docs` and `python scripts/guard.py hygiene`.

Build the CLI before running desktop tests. On headless Linux use `xvfb-run -a ./verify --full` for a virtual display. See [PROGRESS.md](PROGRESS.md) for current measured checks and unavailable checks.

## Scope & Limitations

A full Python SDK, public licensed recording and notebook are not implemented. Inputs support the encodings above; ROS 2 CDR, video codecs, clock-drift estimation, object storage and streaming are outside this demo. Offsets must be supplied; SensorLake does not infer them. Mixed-topic chunks are decompressed whole, and full-recording queries may be slower than a scan. The generated benchmark covers one seed on one machine, not the multi-seed protocol in the spec. Peak memory and cold-cache performance are unmeasured.
