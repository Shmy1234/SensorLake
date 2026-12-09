# SensorLake architecture

Status: approved 2026-12-08 with `docs/spec.md`, Milestone 1.

## Layout
A Cargo workspace; each crate arrives with its first ticket.

| Crate | Owns | May depend on |
|---|---|---|
| `crates/sensorlake-core` | Query and report types, validation, time grid, alignment, read planning over an abstract index. No I/O. | nothing in the workspace |
| `crates/sensorlake-store` | MCAP reading, sidecar index, chunk access and checksums, Arrow output | core |
| `crates/sensorlake-gen` | Seeded recording and ground-truth writer | none (it must not share code with the query path) |
| `crates/sensorlake-cli` | The `sensorlake` binary: arguments, environment, exit codes, wiring | core, store, gen |
| `crates/sensorlake-py` (Milestone 2) | PyO3 bindings built with maturin | core, store |

Outside the workspace: `acceptance/` (human-owned), `tests/` (Python tests from Milestone 2).

## Data flow
1. `index`: scan the recording once and write the sidecar.
2. `query`: validate the request, check the sidecar against the recording, plan which chunks can affect any row (topic, offset and tolerance applied), read and verify only those, parse only candidate messages, align, write the table and report.

## Sidecar index
- Contents: format version; recording fingerprint (size and a hash of the summary section and footer); topics with encodings; per chunk the byte range and time bounds; per topic the sorted log times with chunk and offset within the chunk.
- It is derived data: safe to delete and rebuild. An unknown version is treated as stale.
- The byte format is internal and may change between versions.

## Invariants
- Every returned sample is within tolerance of its row or the cell is null and the row is listed as missing.
- Payload bytes are never altered; interpolation is the only computed value and carries both source times.
- Results equal those of a naive full decode of the same recording.
- Outputs are written completely or not at all.
- Core logic takes no clock and no randomness; the generator takes its seed as input.

## Planned dependencies (approving the spec approves these for Milestone 1)
| Crate | Use | License |
|---|---|---|
| `mcap` | read and write MCAP, with zstd and lz4 | MIT |
| `arrow` | IPC output | Apache-2.0 |
| `clap`, `serde`, `serde_json`, `thiserror`, `anyhow` | command line, JSON, errors | MIT or Apache-2.0 |
| `rand`, `rand_chacha` | seeded generator | MIT or Apache-2.0 |
| `jpeg-encoder` | generated camera frames | (MIT or Apache-2.0) and IJG |
| `proptest` (dev) | alignment invariants | MIT or Apache-2.0 |

Licenses are confirmed against the resolved versions, with `cargo deny`, in the ticket that adds each crate.

## Decisions
See `docs/adr/`.
