use std::fs;
use std::path::Path;

use sensorlake_store::query::load_sidecar;
use sensorlake_store::sidecar::Sidecar;
use sensorlake_store::write_atomic;
use serde_json::{Value, json};

use crate::commands::Failure;

const EXIT_FAILURE: u8 = 1;

fn origin(sidecar: &Sidecar) -> i64 {
    sidecar
        .chunks
        .iter()
        .map(|chunk| chunk.start_ns)
        .min()
        .unwrap_or(0)
}

fn topics(sidecar: &Sidecar, origin: i64) -> Vec<Value> {
    sidecar
        .topics
        .iter()
        .map(|topic| {
            let times: Vec<i64> = topic.log_ns.iter().map(|log| log - origin).collect();
            json!({ "name": topic.name, "encoding": topic.encoding,
                    "messages": times.len(), "log_ns": times })
        })
        .collect()
}

fn chunks(sidecar: &Sidecar, origin: i64) -> Vec<Value> {
    sidecar
        .chunks
        .iter()
        .map(|chunk| {
            json!({ "offset": chunk.offset, "length": chunk.length,
                    "start_ns": chunk.start_ns - origin, "end_ns": chunk.end_ns - origin,
                    "uncompressed_size": chunk.uncompressed_size })
        })
        .collect()
}

fn shift(value: &Value, origin: i64) -> Value {
    value
        .as_i64()
        .map_or(Value::Null, |time| json!(time - origin))
}

fn relative_truth(truth: &Value, origin: i64) -> Value {
    let topics = truth["topics"].as_object().cloned().unwrap_or_default();
    let shifted: serde_json::Map<String, Value> = topics
        .into_iter()
        .map(|(name, topic)| {
            let dropouts: Vec<Value> = topic["dropouts_ns"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|pair| json!([shift(&pair[0], origin), shift(&pair[1], origin)]))
                .collect();
            let entry = json!({ "period_ns": topic["period_ns"], "skew_ns": topic["skew_ns"],
                                "dropouts_ns": dropouts });
            (name, entry)
        })
        .collect();
    json!({ "seed": truth["seed"], "start_ns": shift(&truth["start_ns"], origin),
            "duration_ns": truth["duration_ns"], "topics": shifted, "imu": truth["imu"] })
}

fn read_truth(path: &Path) -> Result<Value, Failure> {
    let bytes = fs::read(path).map_err(|error| {
        Failure::new(
            EXIT_FAILURE,
            format!("cannot read {}: {error}", path.display()),
        )
    })?;
    serde_json::from_slice(&bytes).map_err(|error| Failure::new(EXIT_FAILURE, error))
}

pub fn inspect(recording: &Path, truth: Option<&Path>, out: &Path) -> Result<(), Failure> {
    let (sidecar, index_bytes) = load_sidecar(recording)?;
    let truth = truth.map(read_truth).transpose()?;
    let origin = truth
        .as_ref()
        .and_then(|value| value["start_ns"].as_i64())
        .unwrap_or_else(|| origin(&sidecar));
    let truth = truth.map(|value| relative_truth(&value, origin));
    let overview = json!({
        "recording": recording.file_name().map(|name| name.to_string_lossy().to_string()),
        "origin_ns": origin.to_string(),
        "recording_bytes": sidecar.fingerprint.size,
        "index_bytes": index_bytes,
        "topics": topics(&sidecar, origin),
        "chunks": chunks(&sidecar, origin),
        "truth": truth,
    });
    let bytes = serde_json::to_vec(&overview).map_err(|error| Failure::new(EXIT_FAILURE, error))?;
    write_atomic(out, &bytes)?;
    Ok(())
}
