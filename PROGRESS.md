# SensorLake progress

## 21 December 2026

Issue #19 replaces per-timestamp queues with ordered selections per chunk and topic. Duplicate tests independently check the last interpolation endpoint, nearest reuse, skipped occurrences across chunks, missing samples and CRC-only damage. The sidecar format and production CRC validation are unchanged.

[Results and reproduction](docs/dense.md) compare the f98ed05 queue baseline with d967c14 on the frozen SCITOS workload. Dense read/decode fell from 14.772 to 11.560 ms. SensorLake still trailed both readers at 600 s and lost 0.036 ms at 0.5 s. The control with matched CRC settings used a disposable copy. Allocation diagnostics are separate from timing. The [original report](docs/robot.md) retains its raw evidence and now derives phase medians from nanoseconds.

Run the standard verification with the approved protected-change label for Cargo.lock and the additional CI lint step. The next performance question is the cost of individual payload copies and the remaining planning allocations. Keep the short-window loss visible.
