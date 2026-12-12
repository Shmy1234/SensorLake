# Desktop integration audit

Reviewed raw source at the cached revisions below. All three repositories were active and unarchived at the snapshot. No upstream code or dependencies are imported.

- foxglove/mcap 9207fbdd (MIT, pushed Dec 11 2026), python/mcap/mcap/reader.py, _chunks_matching_topics and SeekingReader.iter_messages. Adopt the distinction between candidate chunks and actual reads. CPU cost depends on decompression and the selected range. Keep the existing Rust path, use the Python mcap reader as an independent scan oracle in acceptance.
- apache/datafusion 9cc7d30f (Apache-2.0, Dec 11), datafusion/common/src/pruning.rs, PruningStatistics.min_values/max_values/null_counts. Benchmark Arrow statistics pruning only when columnar scans enter scope. Unknown bounds cannot justify skipping data. Arrow arrays and statistics consume CPU and memory per container.
- huggingface/lerobot 09227cf4 (Apache-2.0, Dec 12), src/lerobot/datasets/lerobot_dataset.py, LeRobotDataset.__getitem__ and add_frame. Defer episode conversion. Torch, datasets and video decoding add installation and CPU costs beyond this generated fixture. Dataset rights need separate review.

## Contract and tests

Native Python Tk controls call a small Python adapter over the locked Rust CLI. Generate a simulated MCAP locally or open an indexed recording. Keep index creation explicit for user files. Inspect once, preserve integer nanoseconds, use one grid across all topics, and only subtract known skew for the paired generated demo. Query into isolated temporary files. Show missing row indices and measured recording bytes separately from index reads. Test exact start, range rejection, dropout, malformed input and selective reads against the binary. Verify native controls with a hidden window.
