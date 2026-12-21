# Dense MCAP selection on SCITOS G5

Keep the change for correct duplicate selection and lower allocation traffic. At 600 s, median read/decode fell 21.7% and total time fell 4.9%. SensorLake still finished last at that width. MCAP won the short query after the change. At 60 s SensorLake led by only 0.021 ms, within overlapping middle halves. This is one small recording on a shared machine. The run-to-run changes in the other readers rule out attributing all timing differences to selection.

## Frozen comparison

The [original study](robot.md) describes the conversion, machine and workload. Its [raw observations](data/robot.json) are unchanged. A fresh [unmodified d310769 replay](data/robot-replay.json) recorded SensorLake medians of 1.216, 4.057 and 30.932 ms and a 600 s read/decode median of 15.719 ms. This replay adds the independently checked digest and CRC settings to the old output after the run. The following comparison uses the same reporting harness on both sides, comparing f98ed05 with the old queues to d967c14 with ordered selection.

All runs used the same 536,025-byte MCAP, SHA-256 `d3bc8e4dfe547a2c75425ca0b0ace5d226af3568759f0524e8cb975f456c213d`. Each timing run used a locked release build, one warm-up, 30 rounds per window and rotating reader order. Each reader occupied each position ten times. Builds ran sequentially, without cache flushes or CPU isolation. All 270 timed Arrow batches and topic reports per run matched the scan. Starts, tolerances, gaps, reuse and I/O counts matched the original. Both indexed paths still decompressed 32,825, 131,470 and 1,197,863 bytes.

The 132,525-byte sidecar adds 24.7% to storage. Building and atomically replacing it took 11.814 ms before and 10.461 ms after (30-run medians). The builder did not change. Index construction is outside query timing. The 0.5 s SensorLake median rose by 36.35 microseconds, with inclusive quartile ranges of 0.904-1.058 and 0.929-1.182 ms. The 600 s ranges were 27.361-31.080 and 24.835-28.869 ms. The short result warrants monitoring.

For the after run, applying Python statistics.quantiles with method="inclusive" to each reader's 30 total_ns values gives SensorLake upper quartiles of 1,182,450 and 28,869,475 ns at 0.5 and 600 s. At 60 s the middle halves span 2.475-3.032 ms for SensorLake and 2.532-2.994 ms for MCAP. The median order reversed between the original study and this run, then reversed again in the matched control. The 60 s result does not establish a repeatable winner.

### [Before](data/robot-before.json)

| Window | Reader | Total ms | Setup/index ms | Read/decode ms | Align ms | Arrow ms | Report/cleanup ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 0.5 s | sensorlake | 0.996 | 0.604 | 0.237 | 0.014 | 0.021 | 0.105 |
| 0.5 s | mcap | 1.024 | 0.731 | 0.170 | 0.014 | 0.018 | 0.068 |
| 0.5 s | scan | 12.375 | 0.164 | 7.955 | 1.731 | 0.038 | 2.207 |
| 60 s | sensorlake | 2.928 | 0.553 | 1.295 | 0.434 | 0.213 | 0.223 |
| 60 s | mcap | 2.419 | 0.740 | 0.706 | 0.460 | 0.297 | 0.100 |
| 60 s | scan | 10.195 | 0.223 | 6.190 | 1.678 | 0.292 | 1.670 |
| 600 s | sensorlake | 28.462 | 0.619 | 14.772 | 4.825 | 4.298 | 3.649 |
| 600 s | mcap | 19.504 | 1.039 | 6.578 | 6.117 | 4.620 | 1.502 |
| 600 s | scan | 19.122 | 0.294 | 6.907 | 6.063 | 4.424 | 1.499 |

### [After](data/robot-after.json)

| Window | Reader | Total ms | Setup/index ms | Read/decode ms | Align ms | Arrow ms | Report/cleanup ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 0.5 s | sensorlake | 1.032 | 0.624 | 0.251 | 0.016 | 0.022 | 0.093 |
| 0.5 s | mcap | 0.944 | 0.692 | 0.170 | 0.011 | 0.016 | 0.060 |
| 0.5 s | scan | 12.359 | 0.168 | 8.313 | 1.618 | 0.035 | 2.063 |
| 60 s | sensorlake | 2.737 | 0.573 | 1.111 | 0.532 | 0.286 | 0.222 |
| 60 s | mcap | 2.758 | 0.817 | 0.841 | 0.551 | 0.327 | 0.118 |
| 60 s | scan | 10.861 | 0.230 | 7.041 | 1.711 | 0.311 | 1.666 |
| 600 s | sensorlake | 27.070 | 0.563 | 11.560 | 5.792 | 4.604 | 3.628 |
| 600 s | mcap | 21.847 | 1.265 | 7.278 | 6.697 | 4.893 | 1.609 |
| 600 s | scan | 20.808 | 0.328 | 7.390 | 6.376 | 4.780 | 1.703 |

### [Matched chunk CRC experiment](data/robot-matched.json)

SensorLake and the scan prevalidate nonzero chunk CRCs before yielding messages. MCAP 0.26 IndexedReader skips that check and offers no option to enable it. In an isolated copy only, we disabled both linear reader CRC flags for the new selection, scan and index build. MCAP led at all three widths. The 600 s decode gap persisted even with matching chunk policies. Turning off prevalidation also changes decompression buffering. These measurements cannot isolate the time spent hashing. The control sidecar build median was 14.600 ms.

| Window | Reader | Total ms | Setup/index ms | Read/decode ms | Align ms | Arrow ms | Report/cleanup ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 0.5 s | sensorlake | 1.112 | 0.671 | 0.313 | 0.018 | 0.025 | 0.088 |
| 0.5 s | mcap | 1.065 | 0.780 | 0.188 | 0.014 | 0.019 | 0.052 |
| 0.5 s | scan | 14.257 | 0.174 | 10.236 | 1.710 | 0.035 | 2.013 |
| 60 s | sensorlake | 2.836 | 0.576 | 1.275 | 0.552 | 0.303 | 0.219 |
| 60 s | mcap | 2.683 | 0.770 | 0.831 | 0.545 | 0.339 | 0.093 |
| 60 s | scan | 13.022 | 0.193 | 8.869 | 1.889 | 0.301 | 1.621 |
| 600 s | sensorlake | 26.793 | 0.742 | 12.936 | 5.525 | 4.442 | 3.343 |
| 600 s | mcap | 20.074 | 0.952 | 6.823 | 6.438 | 4.353 | 1.567 |
| 600 s | scan | 22.135 | 0.287 | 9.220 | 6.451 | 4.448 | 1.447 |

Tables use exact nanosecond medians rounded once to the nearest microsecond, ties up. Individual phase medians need not add to the median total.

## Where allocations went

The [old](data/profile-before.json) and [new](data/profile-after.json) diagnostic builds used stats_alloc on Rust's system allocator. Each cell below is the median of three warmed queries. Counts exclude the extra no-selection replay by subtracting scan_only from query per run. Bytes are cumulative allocated bytes including growth, excluding native allocations outside the Rust allocator. They measure traffic, not peak resident memory. The query ends with the output still live.

| Window | Allocations before / after | Reallocations before / after | Bytes before / after |
|---|---:|---:|---:|
| 0.5 s | 237 / 225 | 26 / 28 | 343,964 / 342,588 |
| 60 s | 4,800 / 3,683 | 77 / 121 | 1,476,694 / 1,223,838 |
| 600 s | 46,119 / 35,115 | 196 / 632 | 12,679,265 / 10,582,305 |

At 600 s, MCAP used 12,868 allocations and 8,217,147 bytes. The scan used 13,199 and 9,902,413. SensorLake still allocates more. These diagnostic timings include instrumentation overhead. Group includes enqueue. Scan includes lookup and copy/insert. The extra scan replays the same in-memory compressed chunks through the validating reader with an empty message callback, including decompression, CRC and parsing. It runs after each real scan in diagnostics only. The scopes overlap and cannot be added.

| 600 s scope | Before ms | After ms | Allocations before / after |
|---|---:|---:|---:|
| Group by chunk | 7.071 | 2.528 | 11,099 / 117 |
| Enqueue | 2.347 | 0.918 | 10,801 / 74 |
| Read compressed chunks | 0.860 | 0.738 | 37 / 37 |
| Scan with selection | 18.096 | 14.642 | 11,014 / 10,990 |
| Lookup | 3.291 | 1.622 | 0 / 0 |
| Copy and insert | 5.048 | 3.560 | 10,825 / 10,801 |
| Drop selection | 0.587 | 0.285 | 0 / 0 |
| Drop payloads | 2.581 | 2.039 | 0 / 0 |
| Extra validating scan | 5.834 | 4.812 | 189 / 189 |

The old queue allocated once per selected timestamp here. The new vector grows per chunk and topic, trading those allocations for 436 group reallocations. Group traffic fell from 2,156,124 to 599,924 bytes. Reserving the payload maps moves their initial allocation outside the copy scope and avoids growth. Each selected payload still gets its own copy.

The planner supplies sorted unique sample positions. Stable time sorting preserves file order within ties. Each target records how many earlier equal-time messages to skip in this chunk since the previous selection. Binary search finds the first unconsumed target for each incoming time even if timestamps arrive out of order. The scan still validates and reads the entire chunk and rejects missing occurrences. The old queue could substitute the first duplicate for the last one needed by interpolation. Independent fixture values exercise this case, partial groups across chunks, reuse, missing occurrences and CRC-only damage. Shared alignment in the performance harness alone would not establish correctness.

## Reproduce

Use the original conversion instructions and run these from the root at f98ed05 and again with the optimized code. Archive the outputs between revisions. The example hashes the file before and after the workload. Profiling uses a separate executable build and output.

```bash
cargo run --locked --release -p sensorlake-store --example robot

cargo run --locked --release -p sensorlake-store --example robot --features profile-fetch
```

Run `python scripts/robot_report.py artifacts/robot.json` with the table script from the final revision. For the matched control run the following once in a fresh artifacts directory containing the verified recording, using the optimized revision. Only the temporary copy changes.

```bash
python - <<'PY'
from shutil import copytree, copy2
from pathlib import Path
control=Path("artifacts/crc-control")
control.mkdir()
for name in ("Cargo.toml","Cargo.lock"):
    copy2(name,control/name)
copytree("crates",control/"crates")
store=control/"crates/sensorlake-store"
chunk=store/"src/chunk.rs"
chunk.write_text(chunk.read_text().replace("with_prevalidate_chunk_crcs(true)", "with_prevalidate_chunk_crcs(false).with_validate_chunk_crcs(false)"))
bench=(store/"examples/robot.rs").read_text()
(store/"examples/control.rs").write_text(bench.replace('"sensorlake":true, "scan":true','"sensorlake":false, "scan":false').replace('artifacts/robot.json','artifacts/matched.json'))
PY
cargo run --locked --release --manifest-path artifacts/crc-control/Cargo.toml --target-dir target -p sensorlake-store --example control
```
