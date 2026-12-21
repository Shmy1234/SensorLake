# Desktop integration audit

The [portable Tauri demo](../desktop/README.md) runs the same CLI as the Python Tk inspector. Tauri generates fresh data per run. Tk supports opening an existing indexed recording with generator truth and repeated seeks. The static website replays recorded evidence. The integration notes and distribution inputs below describe Tk.

Reviewed raw source at the cached revisions below. All three repositories were active and unarchived at the snapshot. No upstream code or dependencies are imported.

- foxglove/mcap 9207fbdd (MIT, pushed Dec 11 2026), python/mcap/mcap/reader.py, _chunks_matching_topics and SeekingReader.iter_messages. Adopt the distinction between candidate chunks and actual reads. CPU cost depends on decompression and the selected range. Keep the existing Rust path, use the Python mcap reader as an independent scan oracle in acceptance.
- apache/datafusion 9cc7d30f (Apache-2.0, Dec 11), datafusion/common/src/pruning.rs, PruningStatistics.min_values/max_values/null_counts. Benchmark Arrow statistics pruning only when columnar scans enter scope. Unknown bounds cannot justify skipping data. Arrow arrays and statistics consume CPU and memory per container.
- huggingface/lerobot 09227cf4 (Apache-2.0, Dec 12), src/lerobot/datasets/lerobot_dataset.py, LeRobotDataset.__getitem__ and add_frame. Defer episode conversion. Torch, datasets and video decoding add installation and CPU costs beyond this generated fixture. Dataset rights need separate review.

## Tk contract and tests

Native Python Tk controls call a small Python adapter over the locked Rust CLI. Generate a simulated MCAP locally or open an indexed recording. Keep index creation explicit for user files. Inspect once, preserve integer nanoseconds, use one grid across all topics, and only subtract known skew for the paired generated demo. Query into isolated temporary files. Show missing row indices and measured recording bytes separately from index reads. Test exact start, range rejection, dropout, malformed input and selective reads against the binary. Verify native controls with a hidden window.

## Coverage after retiring the viewer

The retired browser suite had 36 cases across components, data, planner, replay and state. URL state, browser themes, responsive layout, fixture charts and the browser planner went away with that product. The desktop issues real CLI queries instead of replaying saved reports.

- Desktop tests open a recording through the file selection callbacks, verify seek reset and bounds, follow the simulated gap through recovery, and verify that failed seeks clear stale rows.
- SDK tests check alignment, missing samples, integer precision, invalid metadata and query rejection. Rust and independent Python acceptance tests cover planning and decoding.
- The packaged smoke test uses a real displayed Tk window, a generated recording and the bundled CLI. Headless Linux needs Xvfb. A missing display fails the native tests.

## Distribution inputs

Cargo metadata is filtered to the build host. The release includes crate license and notice files, including build dependencies. The MIT texts omitted from the published binrw and mcap crate archives come from [binrw and binrw_derive](https://github.com/jam1garner/binrw/blob/db9ef7bece9525057001edd260439fa2748287df/LICENSE) and [mcap](https://github.com/foxglove/mcap/blob/968de1453db8a5a39c538dfac5a2a81455dd050f/LICENSE) at their recorded crate revisions. Recheck these copies on dependency upgrades. FlatBuffers declares Apache-2.0 and uses the included Apache license text.
