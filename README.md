# SensorLake

**Extract aligned training windows from robot recordings without decoding the whole file.**

Camera frames, IMU samples and point clouds arrive at different rates and on clocks that disagree. SensorLake indexes an MCAP recording once, selects the chunks needed for a window, and returns an Arrow table with explicit gaps, frame reuse and I/O accounting.

This repository contains a working Rust query engine and a React inspector. All demo recordings are **generated**, with seeded clock skew and dropouts. No robot hardware, cloud account or dataset download is needed.

![Dark recording overview with topic timelines, a selected window, estimated alignment coverage, and measured latency comparison](docs/images/overview-dark.png)

<details>
<summary>More views: chunk replay, light-mode benchmarks and 375px mobile layout</summary>

![Chunk replay stepping a 0.5 s query window through the generated camera dropout, with the MCAP chunks the Rust CLI decoded and skipped](docs/images/replay-dark.png)

![Light-mode benchmarks comparing indexed query latency, decompression share, and IMU offset sweep](docs/images/benchmarks-light.png)

![Mobile 375px dark recording overview with tabbed navigation and zero horizontal overflow](docs/images/overview-mobile.png)

</details>

## Try it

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

## What is implemented

- Seeded JPEG camera, JSON IMU and binary XYZI lidar recordings with zstd compression and chunk CRCs.
- Deterministic temporal sidecars, recording-fingerprint validation, selective chunk reads and checksum verification.
- Nearest alignment with earlier-sample tie breaking, bounded linear interpolation, per-topic offsets, explicit missing values and frame reuse.
- Atomic Arrow IPC output plus a JSON I/O report; invalid requests, stale indexes and corrupt recordings have distinct exit codes.
- Recording inspection, a full-decode baseline, repeated latency measurements and ground-truth alignment-error analysis.
- A chunk replay of recorded CLI queries with play, pause, step, reset and a window slider; it pauses when hidden and stays static under reduced motion.
- A static, dark-first inspector with light mode, keyboard controls, shareable query settings, loading/empty/error states and responsive layouts.

## Architecture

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

Core logic performs no I/O. The generator shares no code with the query path. Store owns recording access and serialization; the CLI composes them. The browser never executes Rust queries: its planner is checked against CLI reports. [Specification](docs/spec.md) · [Architecture](docs/architecture.md) · [Inspector and demo](docs/inspector.md).

## Results

<!-- demo-results:start -->
windows/x86_64, 16 logical CPUs, release build, warm cache. Seed 7, generated 60 s recording, 30 timed repeats per case.

| Evidence | Window | Indexed median | Full scan median | Decompressed vs full scan | Identical output |
|---|---|---|---|---|---|
| Measured on generated data | 2.0 s | 2.921 ms | 48.821 ms | 5.06% | yes |
| Measured on generated data | 59.9 s | 74.443 ms | 66.985 ms | 100.00% | yes |
<!-- demo-results:end -->

These are demonstration measurements, not a completed research evaluation. Latency excludes Arrow file serialization. The near-full-recording case shows the limit of selective decoding. [All cases, method and environment](docs/demo-results.md) and [raw measurements](viewer/public/data/bench.json) include quartiles, byte counters and alignment errors. Regenerate the table and report with `node demo.mjs --data-only`; `node scripts/demo-results.mjs` rebuilds the prose from existing measurements.

The full-decode baseline uses the same alignment logic as the indexed engine. The separate Python acceptance tests use an independent MCAP reader and alignment reference.

## Verify

```sh
cargo fmt --all --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
npm --prefix viewer ci
npm --prefix viewer test
npm --prefix viewer run build
node --test scripts/demo.test.mjs
```

In the devcontainer, `./verify --fast` also runs Python and repository policy checks. `pytest --runxfail acceptance -q` exercises the human-owned pending acceptance tests without treating their implemented behavior as strict XPASS failures. See [PROGRESS.md](PROGRESS.md) for current measured checks and unavailable checks.

## Limits and next work

The Python SDK, public licensed recording and notebook are not implemented. Inputs support the encodings above; ROS 2 CDR, video codecs, clock-drift estimation, object storage and streaming are outside this demo. Offsets must be supplied; SensorLake does not infer them. Mixed-topic chunks are decompressed whole, and full-recording queries may be slower than a scan. Browser chunk estimates rely on timestamp bounds and do not replace measured CLI reports. The shipped benchmark covers one generated seed on one machine, not the multi-seed protocol in the spec. Peak memory and cold-cache performance are unmeasured.

Desktop (1440 px dark and light) and mobile (375 px dark and light) views were rendered and inspected in Chrome via Playwright with axe-core: 0 axe violations, 0 horizontal overflow, and 0 console errors across Overview, Query lab, Chunk replay, and Benchmarks. The UI includes ARIA tablist keyboard navigation, visible focus rings, WCAG AA-checked theme contrast, reduced-motion and forced-colors support, and scrollable benchmark tables.
