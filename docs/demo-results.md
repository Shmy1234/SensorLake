# Demo measurements

Measured on generated data: seed 7, 60 s. windows/x86_64, 16 logical CPUs, release build. 30 timed repeats per case; warm: one untimed run of each engine before the timed repeats. Latencies include query planning and decoding, excluding Arrow file serialization.

| Window (s) | Start (s) | Indexed median (ms) | Full scan median (ms) | Decompressed vs full scan | Identical table and topic report |
|---|---|---|---|---|---|
| 0.5 | 49.801 | 2.590 | 56.583 | 3.32% | yes |
| 0.5 | 58.453 | 1.116 | 53.492 | 1.69% | yes |
| 0.5 | 51.175 | 1.379 | 54.024 | 1.68% | yes |
| 2.0 | 29.932 | 2.921 | 48.821 | 5.06% | yes |
| 2.0 | 44.263 | 3.204 | 50.878 | 5.07% | yes |
| 2.0 | 11.857 | 2.705 | 50.200 | 5.07% | yes |
| 10.0 | 37.847 | 10.316 | 54.521 | 17.98% | yes |
| 10.0 | 30.733 | 11.215 | 53.769 | 18.53% | yes |
| 10.0 | 5.827 | 11.626 | 53.157 | 18.57% | yes |
| 59.9 | 0.050 | 74.443 | 66.985 | 100.00% | yes |

All values are measured by the Rust CLI; fractions are derived from measured I/O counters. This is a single-seed demonstration, not the full evaluation protocol in docs/spec.md. The baseline shares alignment logic with the indexed engine; independent correctness belongs to the Python acceptance suite. Regenerate with `sensorlake bench` (see `sensorlake bench --help`). Raw distributions, I/O counters, alignment errors and environment: [bench.json](data/bench.json).
