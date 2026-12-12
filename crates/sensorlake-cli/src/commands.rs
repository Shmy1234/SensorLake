use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;

use sensorlake_core::query::Query;
use sensorlake_gen::GenError;
use sensorlake_store::error::{EXIT_INVALID_REQUEST, EXIT_RECORDING, StoreError};
use sensorlake_store::{index, ipc_bytes, query as store_query, with_suffix, write_atomic};

const EXIT_FAILURE: u8 = 1;

#[derive(Debug)]
pub struct Failure {
    pub code: u8,
    pub message: String,
}

impl Failure {
    pub fn new(code: u8, message: impl std::fmt::Display) -> Self {
        Self {
            code,
            message: message.to_string(),
        }
    }
}

impl From<StoreError> for Failure {
    fn from(error: StoreError) -> Self {
        Self::new(error.exit_code(), error)
    }
}

impl From<GenError> for Failure {
    fn from(error: GenError) -> Self {
        let code = match error {
            GenError::DurationTooShort(_) | GenError::DurationTooLong(_) => EXIT_INVALID_REQUEST,
            GenError::Write(_) => EXIT_FAILURE,
        };
        Self::new(code, error)
    }
}

fn write_recording(seed: u64, duration_s: u64, target: &Path) -> Result<Vec<u8>, Failure> {
    let partial = with_suffix(target, ".partial");
    let produce = || -> Result<Vec<u8>, Failure> {
        let file = File::create(&partial).map_err(|error| {
            Failure::new(
                EXIT_FAILURE,
                format!("cannot create {}: {error}", partial.display()),
            )
        })?;
        let mut sink = BufWriter::new(file);
        let truth = sensorlake_gen::generate(seed, duration_s, &mut sink)?;
        sink.flush()
            .map_err(|error| Failure::new(EXIT_FAILURE, error))?;
        Ok(sensorlake_gen::truth_json(&truth)?)
    };
    let truth = produce().inspect_err(|_| {
        let _ = fs::remove_file(&partial);
    })?;
    fs::rename(&partial, target).map_err(|error| Failure::new(EXIT_FAILURE, error))?;
    Ok(truth)
}

pub fn generate(seed: u64, duration_s: u64, out: &Path, truth: &Path) -> Result<(), Failure> {
    let truth_bytes = write_recording(seed, duration_s, out)?;
    write_atomic(truth, &truth_bytes).map_err(|error| {
        let _ = fs::remove_file(out);
        Failure::from(error)
    })
}

pub fn index(recording: &Path) -> Result<(), Failure> {
    index::write_index(recording)?;
    Ok(())
}

fn read_spec(spec: &Path) -> Result<Query, Failure> {
    let bytes = fs::read(spec).map_err(|error| {
        Failure::new(
            EXIT_INVALID_REQUEST,
            format!("cannot read {}: {error}", spec.display()),
        )
    })?;
    Query::parse(&bytes).map_err(|error| Failure::new(EXIT_INVALID_REQUEST, error))
}

pub fn query(
    recording: &Path,
    spec: &Path,
    out: &Path,
    report: &Path,
    include_chunks: bool,
) -> Result<(), Failure> {
    let request = read_spec(spec)?;
    let (output, decoded_chunks) = if include_chunks {
        let (output, chunks) = store_query::run_with_chunk_trace(recording, &request)?;
        (output, Some(chunks))
    } else {
        (store_query::run(recording, &request)?, None)
    };
    let table = ipc_bytes(&output.batch)?;
    let summary = match decoded_chunks {
        Some(chunks) => serde_json::to_value(&output.report).and_then(|mut report| {
            report["decoded_chunks"] = serde_json::json!(chunks);
            serde_json::to_vec_pretty(&report)
        }),
        None => serde_json::to_vec_pretty(&output.report),
    }
    .map_err(|error| Failure::new(EXIT_RECORDING, error))?;
    write_atomic(out, &table)?;
    write_atomic(report, &summary).map_err(|error| {
        let _ = fs::remove_file(out);
        Failure::from(error)
    })
}
