# Aligned queries on a wall-following robot recording

See the [dense-query follow-up](dense.md) for the updated implementation, integrity comparison and allocation measurements. The results below describe the original implementation.

The official indexed reader had the lowest median for the 0.5 s and 60 s windows. The full scan won at 600 s. SensorLake beat the scan for the two smaller windows but lost to the official reader on all three medians. The short-window difference was just 24 microseconds, with substantial overlap in the middle halves of the runs.

| Window | SensorLake ms | MCAP IndexedReader ms | Full scan ms | Indexed bytes decompressed, both readers |
|---|---:|---:|---:|---:|
| 0.5 s | 1.045 (0.928-1.145) | 1.022 (0.917-1.136) | 12.689 (11.791-13.581) | 32,825 |
| 60 s | 3.382 (3.091-4.230) | 2.954 (2.565-3.576) | 12.299 (11.502-14.577) | 131,470 |
| 600 s | 39.095 (36.549-43.503) | 28.242 (25.244-31.819) | 26.698 (25.545-30.272) | 1,197,863 |

Totals are medians (inclusive quartiles) across 30 warm runs per cell. [Raw nanosecond observations, queries, counters and parity](data/robot.json) include every timed run in execution order. This is one machine and one small file. A difference between medians does not establish statistical significance.

## Recording and reproduction

Ananda Freire, Marcus Veloso and Guilherme Barreto (2009), [Wall-Following Robot Navigation Data](https://doi.org/10.24432/C57C8W), UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [UCI's description and terms](https://archive.ics.uci.edu/dataset/194/wall+following+robot+navigation+data) identify four circuits by a SCITOS G5 and a 9 Hz sample rate. The archive SHA-256 is `7c1a3838be678585570fa7fa675217ee626b3aa277bb187dde627418b5e95ed2`.

The conversion splits each of 5,456 rows in sensor_readings_24.data into the original 24 ultrasound values as CSV and the motion class as text. These two channels are synchronous. There are no original timestamps. Log and publish times are reconstructed as floor(row number times 1e9 / 9) ns from row zero. The last sample is at 606.11 s. This measures real readings with a nominal clock, without camera payloads, asynchronous sensors or measured clock drift. The 32 KiB zstd chunk target and MCAP layout are conversion choices.

From the repository root with the pinned Rust toolchain and a Python environment containing [the development requirements](../requirements-dev.txt), run in Bash

```bash
mkdir -p artifacts
curl -fLsS 'https://archive.ics.uci.edu/static/public/194/wall+following+robot+navigation+data.zip' -o artifacts/robot.zip
python scripts/robot.py
cargo run --locked --release -p sensorlake-store --example robot
```

The converter checks the digest before opening the ZIP. The example writes a fresh report to artifacts/robot.json after all comparisons pass. The measured MCAP was 536,025 bytes, SHA-256 `d3bc8e4dfe547a2c75425ca0b0ace5d226af3568759f0524e8cb975f456c213d`. Windows 11 Home 10.0.26300, AMD Ryzen 7 5825U, 16 logical CPUs, 15.36 GiB visible RAM, rustc 1.100.1 release profile, Python mcap 1.7.0 and zstandard 0.26.0 for conversion. No cache flush or CPU isolation.

## Equal work and checks

All three Rust paths reopen the same file, align at 20 Hz and materialize the same in-memory Arrow batch, including payloads. Starts are 300, 270 and 0 seconds. Counts are 10, 1,200 and 12,000. Nearest tolerances are 60 ms for sonar and 40 ms for motion. The narrower tolerance leaves 2, 300 and 3,000 motion gaps. The oversampled grid also exercises reuse.

The [official Rust MCAP 0.26 reader](https://docs.rs/mcap/0.26.0/mcap/sans_io/indexed_reader/struct.IndexedReader.html) loads the embedded summary, filters topics and requests compressed chunk ranges by offset. Its [inclusive bounds](https://docs.rs/mcap/0.26.0/mcap/sans_io/indexed_reader/struct.IndexedReaderOptions.html) cover the union of the offset-adjusted first and last row times padded by each topic's tolerance. File order avoids an extra log-time sort before shared per-topic ordering. SensorLake plans exact sample positions from the sidecar. The scan reads all chunks and copies all 10,912 messages. SensorLake and the scan prevalidate chunk CRCs. The official indexed reader skips chunk CRC validation and exposes no switch to enable it. Counters for messages count materialized samples or yielded messages, not every record inspected inside a chunk.

An untimed full scan supplies the reference for each window. One warm-up per reader supplies I/O counters, then the first reader rotates every round. Every warm-up and timed result must match the reference RecordBatch and topic reports including missing row positions and reuse. Equality checks, IPC serialization and printing are outside timing. All 270 timed comparisons passed. Shared alignment and Arrow code isolate retrieval differences but cannot detect a common alignment bug. The independent Python acceptance suite covers generated fixtures.

## Costs

Building and atomically writing the 132,525-byte sidecar took a median 12.035 ms over 30 replacements after one warm-up. This adds 24.7% to file size. The native MCAP index is already included in the common input. Conversion and embedded index creation are outside all query timings. Each SensorLake query rereads the sidecar. Neither indexed reader saved any decompression relative to the other here. Both reached the scan's 1,197,863 decompressed bytes at 600 s.

| Window | Reader | Total ms | Setup/index ms | Read/decode ms | Align ms | Arrow ms | Report/cleanup ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 0.5 s | sensorlake | 1.045 | 0.639 | 0.252 | 0.017 | 0.025 | 0.085 |
| 0.5 s | mcap | 1.022 | 0.741 | 0.170 | 0.014 | 0.018 | 0.064 |
| 0.5 s | scan | 12.689 | 0.175 | 8.061 | 1.814 | 0.039 | 2.163 |
| 60 s | sensorlake | 3.382 | 0.628 | 1.567 | 0.582 | 0.297 | 0.310 |
| 60 s | mcap | 2.954 | 0.839 | 0.936 | 0.603 | 0.395 | 0.126 |
| 60 s | scan | 12.299 | 0.240 | 7.907 | 2.152 | 0.334 | 1.787 |
| 600 s | sensorlake | 39.095 | 0.728 | 20.223 | 6.019 | 7.029 | 4.795 |
| 600 s | mcap | 28.242 | 1.182 | 8.221 | 8.405 | 7.439 | 2.580 |
| 600 s | scan | 26.698 | 0.356 | 9.051 | 7.826 | 7.640 | 2.075 |

The table rounds exact nanosecond medians to the nearest microsecond, with ties rounded up. Phase medians need not sum to median totals. Setup includes opening files, reading metadata and preparing the reader. Decode includes chunk I/O, decompression and retaining payloads, including the scan's second summary read. Alignment includes ordering or sample planning and column resolution. Arrow measures batch construction. Final accounting includes dropping intermediate buffers. The scan and official path summarize topics during alignment, while SensorLake summarizes after Arrow conversion.
