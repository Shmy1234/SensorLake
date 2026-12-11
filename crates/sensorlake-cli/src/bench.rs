use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::time::Instant;

use sensorlake_core::query::Query;
use sensorlake_gen::Truth;
use sensorlake_store::error::StoreError;
use sensorlake_store::query::QueryOutput;
use sensorlake_store::{index, naive, query as indexed, write_atomic};
use serde_json::{Value, json};

use crate::alignment::alignment;
use crate::commands::Failure;
use crate::stats::{median, spread};
use crate::workload::{ROW_PERIOD_NS, Window, aligned_query, positions};

const EXIT_FAILURE: u8 = 1;
const WINDOWS_MS: [i64; 3] = [500, 2_000, 10_000];

pub struct BenchConfig {
    pub seed: u64,
    pub duration_s: u64,
    pub repeats: u32,
    pub positions: u32,
}

struct Prepared {
    recording: PathBuf,
    truth: Truth,
    index_ms: f64,
}

fn failure(error: impl std::fmt::Display) -> Failure {
    Failure::new(EXIT_FAILURE, error)
}

fn elapsed_ms(started: Instant) -> f64 {
    started.elapsed().as_secs_f64() * 1_000.0
}

fn prepare(config: &BenchConfig, directory: &Path) -> Result<Prepared, Failure> {
    fs::create_dir_all(directory).map_err(failure)?;
    let name = format!("bench-seed{}-{}s.mcap", config.seed, config.duration_s);
    let recording = directory.join(name);
    let mut sink = BufWriter::new(File::create(&recording).map_err(failure)?);
    let truth = sensorlake_gen::generate(config.seed, config.duration_s, &mut sink)?;
    sink.flush().map_err(failure)?;
    drop(sink);
    let started = Instant::now();
    index::write_index(&recording)?;
    let index_ms = elapsed_ms(started);
    Ok(Prepared {
        recording,
        truth,
        index_ms,
    })
}

fn timed(
    repeats: u32,
    mut answer: impl FnMut() -> Result<QueryOutput, StoreError>,
) -> Result<(Vec<f64>, QueryOutput), Failure> {
    let output = answer()?;
    let mut samples = Vec::new();
    for _ in 0..repeats {
        let started = Instant::now();
        answer()?;
        samples.push(elapsed_ms(started));
    }
    Ok((samples, output))
}

fn case(prepared: &Prepared, query: &Query, repeats: u32) -> Result<Value, Failure> {
    let path = prepared.recording.as_path();
    let (fast, selective) = timed(repeats, || indexed::run(path, query))?;
    let (slow, full) = timed(repeats, || naive::run(path, query))?;
    Ok(json!({
        "window_s": f64::from(query.count) * ROW_PERIOD_NS as f64 / 1e9,
        "start_s": (query.start_ns - prepared.truth.start_ns) as f64 / 1e9,
        "rows": query.count,
        "identical": selective.batch == full.batch && selective.report.topics == full.report.topics,
        "speedup_median": median(&slow) / median(&fast),
        "indexed": { "latency_ms": spread(&fast), "io": selective.report.io },
        "naive": { "latency_ms": spread(&slow), "io": full.report.io },
    }))
}

fn cases(prepared: &Prepared, config: &BenchConfig) -> Result<Vec<Value>, Failure> {
    let duration_ns = prepared.truth.duration_ns;
    let mut windows: Vec<(i64, Vec<i64>)> = WINDOWS_MS
        .iter()
        .map(|ms| {
            let span = ms * 1_000_000;
            (
                span,
                positions(config.seed, duration_ns, span, config.positions),
            )
        })
        .collect();
    windows.push((duration_ns - ROW_PERIOD_NS, vec![ROW_PERIOD_NS / 2]));
    let mut results = Vec::new();
    for (span, starts) in windows {
        for offset_ns in starts {
            let rows = u32::try_from(span / ROW_PERIOD_NS).map_err(failure)?;
            let query = aligned_query(&prepared.truth, &Window { offset_ns, rows }, true);
            results.push(case(prepared, &query, config.repeats)?);
        }
    }
    Ok(results)
}

fn environment(repeats: u32) -> Value {
    json!({
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "logical_cpus": std::thread::available_parallelism().map(usize::from).ok(),
        "build": if cfg!(debug_assertions) { "debug" } else { "release" },
        "cache": "warm: one untimed run of each engine before the timed repeats",
        "repeats_per_case": repeats,
    })
}

pub fn bench(config: &BenchConfig, directory: &Path, out: &Path) -> Result<(), Failure> {
    let prepared = prepare(config, directory)?;
    let recording_bytes = fs::metadata(&prepared.recording).map_err(failure)?.len();
    let index_path = index::sidecar_path(&prepared.recording);
    let index_bytes = fs::metadata(index_path).map_err(failure)?.len();
    let result = json!({
        "label": "measured on generated data",
        "seed": config.seed,
        "duration_s": config.duration_s,
        "environment": environment(config.repeats),
        "recording_bytes": recording_bytes,
        "index": { "bytes": index_bytes, "build_ms": prepared.index_ms },
        "cases": cases(&prepared, config)?,
        "alignment": alignment(&prepared.recording, &prepared.truth)?,
    });
    let bytes = serde_json::to_vec_pretty(&result).map_err(failure)?;
    write_atomic(out, &bytes)?;
    Ok(())
}
