# SensorLake | Decode only the robot data a query needs

**Extract aligned training windows without decoding an entire recording.**

Camera frames, IMU samples and point clouds arrive at different rates and on clocks that disagree. SensorLake indexes an MCAP recording once, selects the chunks needed for a window, and returns an Arrow table with explicit gaps, frame reuse and I/O accounting.

**Rust / MCAP / zstd / Arrow IPC / React / TypeScript** | **Measured on generated data** | **Independent Python acceptance reference**

[Sahil Regonda](https://github.com/Shmy1234) | [Interactive tour](#60-second-interactive-demo) | [Benchmark method](docs/demo-results.md)

This repository contains a working Rust query engine and a React inspector. All demo recordings are **generated**, with seeded clock skew and dropouts. No robot hardware, cloud account or dataset download is needed.

![Recording overview with stacked topic tracks, an MCAP chunk lane, a selected window, estimated alignment coverage, and measured latency comparison](docs/images/overview-dark.png)

## Headline Performance & Verification Metrics

<!-- demo-results:start -->
windows/x86_64, 16 logical CPUs, release build, warm cache. Seed 7, generated 60 s recording, 30 timed repeats per case.

| Evidence | Window | Indexed median | Full scan median | Decompressed vs full scan | Identical output |
|---|---|---|---|---|---|
| Measured on generated data | 2.0 s | 2.921 ms | 48.821 ms | 5.06% | yes |
| Measured on generated data | 59.9 s | 74.443 ms | 66.985 ms | 100.00% | yes |
<!-- demo-results:end -->

These are demonstration measurements, not a completed research evaluation. Latency excludes Arrow file serialization. The near-full-recording case shows the limit of selective decoding. [All cases, method and environment](docs/demo-results.md) and [raw measurements](viewer/public/data/bench.json) include quartiles, byte counters and alignment errors. Regenerate the table and report with `node demo.mjs --data-only`; `node scripts/demo-results.mjs` rebuilds the prose from existing measurements.

The full-decode baseline uses the same alignment logic as the indexed engine. The separate Python acceptance tests use an independent MCAP reader and alignment reference.

| Additional evidence | Result | Provenance / reproduce |
|---|---|---|
| Short-window speedup | 16.7x median for the reported 2.0 s window | Derived from measured medians; seed 7, warm cache, 30 repeats |
| Temporal sidecar size | 89.5 KiB for a 16.68 MiB recording (0.52%) | Measured by `sensorlake inspect`; [overview.json](viewer/public/data/overview.json) |
| Chunk replay | 1 to 2 of 61 chunks decoded per 0.5 s window at 20 Hz | Recorded Rust CLI queries with `--include-chunks`; [replay.json](viewer/public/data/replay.json) |
| Camera gap | Missing rows: 0, 5, 10, 3, 0 over five replay windows | Recorded Rust CLI results; `node demo.mjs --data-only` |
| Rust / viewer / launcher tests | 83 / 35 / 4 passing | Recorded verification; [PROGRESS.md](PROGRESS.md), commands below |
| Browser check | 0 horizontal overflow, 0 console errors across 8 view/size combinations (1440 px and 390 px) | Recorded Chrome + Playwright check of the current layout; [PROGRESS.md](PROGRESS.md) |

## Key Engineering Highlights & Tradeoffs

- **Decode-aware temporal selection.** A fingerprinted sidecar narrows the chunks to read; the store verifies checksums and reports actual decompression. Mixed-topic chunks remain indivisible, and near-full queries can be slower than scanning.
- **Explicit clock alignment.** Supplied per-topic offsets align disagreeing clocks. Nearest samples use earlier-sample tie breaking; bounded interpolation, gaps and frame reuse stay explicit. Offset correction does not estimate clock drift.
- **Separate estimates from execution.** Query lab plans from timestamps; Chunk replay displays recorded Rust reads and rejects inconsistent fingerprints, chunk sizes or row counts. The UI never claims to execute a Rust query.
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
    JSON --> UI["React / TypeScript inspector"]
    UI --> SPEC["query.json"]
    SPEC --> CLI
```

| Module | Responsibility |
|---|---|
| [sensorlake-core](crates/sensorlake-core) | Query validation, alignment and interpolation; no I/O |
| [sensorlake-store](crates/sensorlake-store) | Temporal sidecars, selective reads, CRC and Arrow output |
| [sensorlake-gen](crates/sensorlake-gen) | Seeded MCAP fixtures and independent generator truth |
| [sensorlake-cli](crates/sensorlake-cli) | Inspection, queries, full-scan baseline and benchmarks |
| [viewer/src](viewer/src) | Timeline inspector, estimated planner and measured chunk replay |

Core logic performs no I/O. The generator shares no code with the query path. Store owns recording access and serialization; the CLI composes them. The browser never executes Rust queries: its planner is checked against CLI reports. [Specification](docs/spec.md) · [Architecture](docs/architecture.md) · [Inspector and demo](docs/inspector.md).

## 60-Second Interactive Demo

Prerequisites: a current stable Rust toolchain with a native linker, and Node.js 22.12+ with npm. From the repository root:

```sh
node demo.mjs
```

The command builds the release CLI, generates a seeded recording, indexes it, executes a query into Arrow, runs the benchmark, installs the viewer's locked npm dependencies when needed, and opens `http://127.0.0.1:5173`. The first run needs network access for uncached dependencies; subsequent queries run locally. Stop the server with Ctrl+C.

For a fast tour of the checked-in demo JSON, use `node demo.mjs --viewer-only`. For headless regeneration use `node demo.mjs --data-only`; add `--no-open` to serve without launching a browser. The recording, truth, query, Arrow result and report live under ignored `artifacts/demo/`. The small JSON fixtures under `viewer/public/data/` are reproducible demo inputs, not real-world data.

In the inspector:

1. Move the query window across the topic timelines.
2. Jump to a generated dropout and inspect missing rows. Raise the output rate to see reused frames.
3. Toggle known clock-offset correction; export the query spec from Query lab.
4. Open Chunk replay to step five recorded CLI queries through the camera dropout and see which chunks were decoded and skipped, with present, missing and reused rows per topic.
5. Open Benchmarks to compare latency distributions, decompression and alignment error. Share view copies a URL containing the current settings.

The browser estimates alignment from timestamps. Run an exported `query.json` through the CLI to decode payloads and measure actual I/O:

```sh
cargo run --release --locked -p sensorlake-cli -- query artifacts/demo/seed7.mcap --spec query.json --out artifacts/demo/custom.arrow --report artifacts/demo/custom-report.json
```

Add `--include-chunks` to list the decoded chunk indices in the report. The Chunk replay view is built from exactly that trace: `node demo.mjs --data-only` runs five 0.5 s queries at 20 Hz across the first generated camera dropout and writes `viewer/public/data/replay.json`. The viewer rejects a replay whose chunk sizes, row counts or recording fingerprint disagree with the overview.

<details>
<summary>More views: chunk replay, light-mode benchmarks and 375px mobile layout</summary>

![Chunk replay stepping a 0.5 s query window through the generated camera dropout, with the MCAP chunks the Rust CLI decoded and skipped](docs/images/replay-dark.png)

![Benchmarks comparing indexed query latency, decompression share, and IMU offset sweep](docs/images/benchmarks-light.png)

![Mobile 390 px recording overview showing one topic track at a time with the query window controls below](docs/images/overview-mobile.png)

</details>

## Verification & Reproducibility

```sh
cargo fmt --all --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
npm --prefix viewer ci
npm --prefix viewer test
npm --prefix viewer run build
node --test scripts/demo.test.mjs
```

Recorded counts are 83 Rust tests, 35 viewer tests across 5 files, and 4 launcher/parity tests; they are historical verification, not a claim that every environment can run them unchanged. Repository guards: `python scripts/guard.py docs` and `python scripts/guard.py hygiene`.

In the devcontainer, `./verify --fast` also runs Python and repository policy checks. `pytest --runxfail acceptance -q` exercises the human-owned pending acceptance tests without treating their implemented behavior as strict XPASS failures. See [PROGRESS.md](PROGRESS.md) for current measured checks and unavailable checks.

## Scope & Limitations

The Python SDK, public licensed recording and notebook are not implemented. Inputs support the encodings above; ROS 2 CDR, video codecs, clock-drift estimation, object storage and streaming are outside this demo. Offsets must be supplied; SensorLake does not infer them. Mixed-topic chunks are decompressed whole, and full-recording queries may be slower than a scan. Browser chunk estimates rely on timestamp bounds and do not replace measured CLI reports. The shipped benchmark covers one generated seed on one machine, not the multi-seed protocol in the spec. Peak memory and cold-cache performance are unmeasured.

The viewer ships one fixed palette. Desktop (1440 px) and mobile (390 px) views were rendered and inspected in Chrome via Playwright: 0 horizontal overflow and 0 console errors across Overview, Query lab, Chunk replay, and Benchmarks. An earlier layout passed axe-core with 0 violations; axe has not been rerun on the current layout. The UI includes ARIA tablist keyboard navigation, visible focus rings, WCAG AA-checked palette contrast, reduced-motion and forced-colors support, and scrollable benchmark tables.
