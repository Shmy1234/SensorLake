# Video notes

## Demo command

From a clean clone with Rust and Node.js 22.12+:

```sh
node demo.mjs
```

This builds the release CLI, generates the seed 7 recording, indexes it, runs the reference query, records the chunk replay, runs the benchmark and opens `http://127.0.0.1:5173`. For a quick start from the checked-in JSON, use `node demo.mjs --viewer-only`. Record at 1440 px wide in the dark theme.

## Click path

1. Overview. Point at the four metrics, then the three topic tracks and the MCAP chunk row under the 2.0 s window at 12 s.
2. Query lab. Press "Jump to a generated dropout", show the missing camera rows, raise the output rate to show reused frames, then press "Export query spec".
3. Chunk replay. Press Play. The window steps from 41.5 s through the camera gap to 43.1 s. Pause on window 3 (10 of 10 camera rows missing, one chunk decoded), then use Step forward and Reset.
4. Benchmarks. Show the 2.0 s row and then the 59.9 s near-full row.

## Numbers to say on camera

| Number | Label | Source |
|---|---|---|
| 2.921 ms indexed vs 48.821 ms full scan for a 2.0 s window (16.7x median) | Measured on generated data, seed 7, warm cache, 30 repeats | `viewer/public/data/bench.json`, `docs/demo-results.md` |
| 5.06% of the full scan's bytes decompressed for that 2.0 s window | Measured I/O counters | `viewer/public/data/bench.json` |
| 59.9 s window: 74.443 ms indexed vs 66.985 ms full scan | Measured; the counterexample where the index is slower | `viewer/public/data/bench.json`, `README.md` |
| 89.5 KiB index for a 16.68 MiB recording (0.52%) | Measured by `sensorlake inspect` | `viewer/public/data/overview.json` |
| 1 to 2 of 61 chunks decoded per 0.5 s replay window; camera missing rows go 0, 5, 10, 3, 0 across the gap | Recorded Rust CLI result with `--include-chunks` | `viewer/public/data/replay.json` |

All data is generated. There is no robot hardware, cold-cache or peak-memory measurement.

## Design idea to highlight

The browser never pretends to run the engine. Query lab shows labeled estimates from timestamps and chunk bounds, while Chunk replay shows only what the Rust CLI actually read: each frame carries the CLI's decoded chunk list, and the viewer refuses the replay if those chunks do not add up to the reported decompressed bytes or belong to a different recording.
