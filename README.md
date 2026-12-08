# SensorLake

Decode-aware multimodal robotics data infrastructure: a temporal query engine that extracts aligned training windows from robot recordings without decoding whole files.

## Problem

Robotics teams generate large volumes of asynchronous camera, LiDAR and telemetry data. Preparing synchronized training datasets requires expensive decoding, filtering, temporal alignment and preprocessing.

## Target Audience

Robotics startups and researchers, autonomous-vehicle teams, ML infrastructure teams and physical-AI labs.

## Proposed Solution

Ingest recordings such as MCAP files and LeRobot-format datasets, normalize their timestamps, and build temporal and keyframe-aware indexes. Queries then decode only the data needed for each requested aligned window.

## Core Technical Contribution

A Rust ingestion and temporal-indexing engine with clock alignment and drift handling, selective, keyframe-aware decoding and query planning, Arrow/Parquet storage and a Python SDK, all checked against reference preprocessing for correctness.

## Planned Technology

- **Required core:** Rust, Arrow/Parquet, Python (PyO3 SDK), small public or generated MCAP and robotics datasets, CPU-only queries.
- **Optional extensions:** DataFusion extensions, larger public datasets, object storage and streaming ingestion.

Any replicated or generated data will be labeled, and dataset licenses will be verified. No sensors are required.

## Research Direction

Decode-aware temporal queries for multimodal robot-learning data. Planned baselines are native LeRobot data loading, Python/Pandas/FFmpeg pipelines, DuckDB with Parquet, and existing indexed robotics storage systems.

## Development Status

**Planning.** No implementation exists yet.

## Roadmap

1. MCAP ingestion and timestamp normalization.
2. Temporal index and aligned-window queries.
3. Selective decoding.
4. Python SDK.
5. Benchmarks against baselines, then a report.

## Portfolio

[sahilregonda.com/sensorlake](https://sahilregonda.com/sensorlake) (planned; this page does not exist yet).
