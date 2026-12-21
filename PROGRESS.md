# SensorLake progress

## 21 December 2026

Issue #17 compares SensorLake, MCAP 0.26 IndexedReader and the full scan on UCI SCITOS G5 observations converted to MCAP with a reconstructed clock. All 270 timed Arrow batches and topic reports matched. The official reader led at 0.5 s and 60 s. The full scan led at 600 s. The existing 47.9x best case uses generated data and a full-scan baseline only.

[Method and commands](docs/robot.md) and [raw evidence](docs/data/robot.json) cover conversion, sidecar creation, phase costs and limitations. Source data stays outside Git. The benchmark uses existing dependencies and verification checks. Review should distinguish shared alignment from independent reader validation and avoid generalizing from synchronous ultrasound and motion labels to video.
