# PROGRESS (rewrite each session; newest state only; under 60 lines)

## Current goal
Milestone 1: generator, index and aligned query through the `sensorlake` command line.

## Done (verified)
- Spec, architecture and pending acceptance tests approved by the owner on 2026-12-08 (`human/v01-spec`, awaiting merge).

## In progress
Nothing. No product code exists yet.

## Next (max 5, ordered)
1. Owner merges the spec PR.
2. Break Milestone 1 into tickets (`to-tickets`): generator, then index, then query.
3. First ticket: Cargo workspace and generator.

## Decisions made
- One test seam: the command line, checked against the Python `mcap` reader.
- Camera and point-cloud payloads are returned as recorded; a frame may serve several rows and is counted.
- Python SDK tests arrive with the Milestone 2 spec update.

## Gotchas / do not
- Acceptance tests are expected failures while their file keeps `pytestmark`; check real results with `pytest --runxfail acceptance`.
- They build the binary with `cargo build --release --locked --bin sensorlake`.
- The first Rust PR adds `Cargo.lock` and each activating PR edits `acceptance/`: both need `protected-change`.

## How to verify
`./verify --fast` (uses `.venv` with `requirements-dev.txt`)

## Open questions for human
- Which public MCAP recording may be redistributed? None chosen yet (Milestone 2).
