# SensorLake specification

Status: approved 2026-12-08. Scope: the v0.1 frame plus a detailed Milestone 1.

## Problem
Robot recordings hold camera, point-cloud and inertial streams at different rates and on clocks that disagree. Preparing one training window usually means decoding the whole recording and aligning streams with ad-hoc code that silently reuses or invents samples.

## Users and workflow
A robot-learning researcher or data-infrastructure engineer indexes a recording once, then asks for aligned windows (for example 2 s at 10 Hz across camera, IMU and point cloud). Each answer is an Arrow table plus a report naming every gap, every reused frame and how much was read and decoded.

## Scope
- **Required core (v0.1, CPU only):** MCAP ingestion; a temporal index stored beside the recording; selective reading and decoding; tolerance-bounded alignment; a command line; a Python SDK returning Arrow; a seeded recording generator; a comparison with naive full decode.
- **Milestone 1 (detailed here):** generator, index and aligned query through the command line.
- **Milestone 2:** Python SDK, one small public sample if its license allows redistribution, benchmark against naive full decode.
- **Milestone 3:** notebook and web inspector.
- **Later:** ROS 2 and LeRobot input, other message encodings, video codecs, clock-drift estimation, object storage, streaming ingestion, query-engine integration.

## Non-goals
Collecting data from robots or sensors; changing or re-encoding recordings; filling gaps; estimating clock offsets automatically; presenting generated data as real-world evidence.

## Milestone 1 functional requirements

### Generator
- **FR-1 Recording.** From a seed and a duration of at least 10 s, write a recording with three topics: `/camera` (JPEG frames, encoding `jpeg`, 15 Hz), `/imu` (JSON object with the finite numbers `ax ay az gx gy gz`, encoding `json`, 100 Hz) and `/lidar` (little-endian float32 `x y z intensity` per point, encoding `xyzi32le`, 10 Hz). It is chunked, zstd-compressed, has chunk checksums and chunk indexes, no chunk spans more than 1 s, and messages are written in recorded-time order.
- **FR-2 Clocks and dropouts.** Each topic has its own constant clock skew, nonzero, pairwise different, at most 50 ms in size (at least 20 ms for `/imu`): recorded time = true time + skew. Each topic has at least one dropout of 0.5 to 1 s, at least 2 s from either end.
- **FR-3 Ground truth.** A separate JSON file:
```
{ "seed": int, "start_ns": int, "duration_ns": int,
  "topics": { name: { "period_ns": int, "skew_ns": int, "dropouts_ns": [[from, to], ...] } },
  "imu": { channel: { "amplitude": float, "frequency_hz": float, "phase_rad": float } } }
```
A period is the rate's period rounded to the nearest nanosecond. Samples sit at true times `start + k * period` below `start + duration`, outside the half-open dropout intervals. Each IMU channel is `amplitude * sin(2 pi * frequency * (t - start) + phase)` with `t` in seconds and amplitude and frequency in [0.5, 2].
- **FR-4 Determinism.** The same seed and duration give byte-identical files; a different seed gives a different recording.

### Index
- **FR-5 Build.** Indexing a chunked recording writes a sidecar named after the recording with `.slidx` appended. The same recording gives the same bytes. On generated recordings it is at most 5% of the recording's size.
- **FR-6 Validity.** A query is refused when the sidecar is missing or does not match the recording. A change in the recording's size or summary section is detected; file modification time is not used. Queries never build an index implicitly.

### Query
```
{ "start_ns": int, "period_ns": int > 0, "count": 1..100000,
  "topics": [ at least one: { "topic": str, "method": "nearest" | "linear",
                "tolerance_ns": int >= 0, "offset_ns": int (default 0) } ] }
```
- **FR-7 Time.** Row `i` is at `start_ns + i * period_ns`. A message's aligned time is its recorded log time plus the topic's `offset_ns`.
- **FR-8 Nearest.** The sample whose aligned time is closest to the row time, the earlier one on a tie, present only if the distance is at most the tolerance. The payload is returned byte for byte. One sample may serve several rows.
- **FR-9 Linear.** A sample exactly at the row time is used alone. Otherwise the closest samples before and after are both required, each within the tolerance, and every field is interpolated linearly. No extrapolation. Only topics whose messages are JSON objects of finite numbers with the same keys qualify.
- **FR-10 Table.** One Arrow IPC file with `t_ns` (int64) followed by one nullable struct column per requested topic, in request order, named by topic. Nearest: `log_ns` (int64), `data` (binary). Linear: `before_log_ns`, `after_log_ns` (int64), then one float64 per field in name order. A null struct means missing.
- **FR-11 Report.** A JSON file:
```
{ "rows": int,
  "topics": { name: { "present": int, "missing": [row, ...], "reused": int } },
  "io": { "recording_bytes_read": int, "index_bytes_read": int, "bytes_decompressed": int,
          "messages_decoded": int, "payload_bytes_decoded": int } }
```
`reused` counts rows of a nearest topic whose sample already served an earlier row (0 for linear).
- **FR-12 Selectivity.** A query reads the sidecar, the parts of the recording needed to check it, and only chunks that can affect the result. Chunks away from the window are neither read nor decompressed.
- **FR-13 Integrity and errors.** Every chunk read is checksum-verified. Failures exit with a message on stderr and write no output: 2 invalid request (unknown topic or method, bad number, `linear` on an unsuitable topic), 3 missing or stale index, 4 unreadable, unchunked or corrupt recording. Gaps are a success (exit 0).

### Command line
```
sensorlake generate --seed N --duration-s S --out REC --truth TRUTH.json
sensorlake index REC
sensorlake query REC --spec QUERY.json --out RESULT.arrow --report REPORT.json
```

## Nonfunctional requirements
- CPU only, within 2 vCPU, 4 GB RAM, 10 GB disk; no network at run time.
- Query memory grows with the chunks and rows involved, not with recording length (measured in Milestone 2).
- No result is published without being measured and labelled with data source and environment.

## Success criteria (pending acceptance tests)
| Requirement | Test |
|---|---|
| FR-1, FR-2, FR-3 | `test_recording_matches_its_ground_truth` |
| FR-1 chunking | `test_recording_is_chunked_compressed_with_short_chunks` |
| FR-4 | `test_same_seed_is_byte_identical_and_seed_changes_content` |
| FR-5 | `test_index_is_deterministic_and_small` |
| FR-6 | `test_query_without_index_is_refused`, `test_stale_index_is_refused` |
| FR-7 to FR-11, equality with naive full decode | `test_result_matches_full_decode_reference` |
| Gaps reported, never filled | `test_dropout_is_reported_not_filled` |
| Offset correction and interpolation accuracy | `test_offset_correction_removes_skew_error` |
| Declared reuse | `test_faster_grid_reuses_frames_and_counts_them` |
| FR-12 | `test_chunks_away_from_the_window_are_not_read`, `test_short_window_reads_a_small_fraction` |
| FR-13 | `test_corrupt_chunk_in_the_window_is_refused`, `test_unusable_recording_is_refused`, `test_invalid_query_is_refused` |

## Research hypothesis and evaluation protocol (Milestone 2)
Hypothesis: for windows covering at most 5% of a recording, SensorLake reads and decompresses at most 15% of what a naive full decode does, returns identical aligned values, and has lower latency.

- **Baseline:** decode every message with the reference MCAP reader, then align.
- **Data:** generated recordings (seeds 0 to 4, 60 s and 600 s), labelled generated; the public sample, labelled public.
- **Windows:** 0.5, 2 and 10 s at seeded random positions.
- **Metrics:** bytes read, bytes decompressed, payload bytes decoded, latency, peak memory, index build time and size, alignment error against ground truth.
- **Repeats:** at least 30 per case; median and interquartile range; environment and cache state named.
- **Limits to report:** full-recording queries gain nothing; chunks mixing topics are decompressed whole; byte savings depend on how the recording was chunked.

## Testing decisions
One seam: the `sensorlake` command line and its files. The tests build the binary, read recordings with the independent Python `mcap` reader and recompute alignment themselves, so they share no code with the product. Selectivity is proven by damaging chunks a query must not touch, not only by trusting its own counters. Implementers add unit, property and fuzz tests beside their code. Python SDK tests arrive with the Milestone 2 spec update.

## Open questions
- Which public MCAP recording has a license that allows redistribution? None is chosen or verified.
- Should a later version offer publish time as an alternative to log time?
- Which real-robot encoding comes first for interpolation (ROS 2 CDR or protobuf)?
