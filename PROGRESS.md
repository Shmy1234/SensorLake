# PROGRESS (rewrite each session; newest state only; under 60 lines)

## Current goal
Milestone 1: generator, index and aligned query through the `sensorlake` command line.

## Done (verified)
- Cargo workspace with `sensorlake-core`, `-store`, `-gen`, `-cli` on branch `agent/m1-codex`.
- Core: query parsing and validation, time grid, nearest and linear planning, interpolation, report types (unit and proptest tests).
- Gen: seeded recording and ground truth, byte-identical per seed, chunks under 1 s, zstd, CRCs.
- Store: sidecar `.slidx` (size plus FNV-1a hash of summary and footer), chunk reads with CRC prevalidation, Arrow IPC output.
- CLI: `generate`, `index`, `query`; exit codes 2, 3 and 4 as in the spec; outputs written atomically.
- Measured: `pytest --runxfail acceptance -q` gives 29 passed (all acceptance tests in test_generator, test_index, test_query).
- Measured: `cargo fmt`, `cargo clippy -D warnings`, `cargo test --locked` all green; 57 Rust tests.

## In progress
Nothing. Awaiting owner review of the Milestone 1 PR.

## Next (max 5, ordered)
1. Owner merges the PR with the `protected-change` label (Cargo.lock is new).
2. Owner removes `pytestmark` from the three acceptance files in a protected-change PR.
3. Milestone 2 spec update (Python SDK, public sample, benchmark), then tickets.
4. Run `cargo deny check` and confirm licenses of resolved versions (not run here).

## Decisions made
- One test seam: the command line, checked against the Python `mcap` reader.
- Camera and point-cloud payloads are returned as recorded; a frame may serve several rows and is counted.
- The index stores per topic the sorted log times and the chunk of each message; no per-message offsets, because a chunk is decompressed whole and only wanted messages are copied out.
- Chunk checksums are checked before any record of a chunk is parsed (the `mcap` reader panics on garbage record lengths otherwise).
- `messages_decoded` counts the messages whose payload is copied out for the result; `bytes_decompressed` sums the uncompressed size of each chunk read.

## Gotchas / do not
- Until `pytestmark` is removed, `./verify` fails on `XPASS(strict)` for all 29 acceptance tests: expected, not a defect. The guard also asks for `protected-change` because of `Cargo.lock`.
- A linear topic with no present row has no field columns, only `before_log_ns` and `after_log_ns`: the field names are known only from decoded samples.
- Crates were added at current versions (mcap 0.26, arrow 60, rand 0.9, jpeg-encoder 0.7); `anyhow` was not needed and is not used.
- Lints: no `#[allow]`; relaxed lints live in the workspace table in `Cargo.toml`.

## How to verify
`./verify --fast` (uses `.venv` with `requirements-dev.txt`); real acceptance result: `pytest --runxfail acceptance -q`.

## Open questions for human
- Which public MCAP recording may be redistributed? None chosen yet (Milestone 2).
