use std::path::Path;

use sensorlake_gen::Truth;
use sensorlake_store::query::run;
use sensorlake_store::read_back::{struct_f64, struct_i64};
use serde_json::{Value, json};

use crate::commands::Failure;
use crate::stats::errors;
use crate::workload::{ROW_PERIOD_NS, Window, aligned_query, imu_query};

const MILLISECOND_NS: f64 = 1_000_000.0;
const SERIES_ROWS: usize = 60;
const NEAREST_TOPICS: [&str; 2] = ["/camera", "/lidar"];
const IMU_CHANNEL: &str = "ax";
const SWEEP_STEPS_MS: [i64; 21] = [
    -50, -45, -40, -35, -30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50,
];
const EDGE_NS: i64 = 1_000_000_000;

fn row_times(truth: &Truth, window: &Window) -> Vec<i64> {
    (0..i64::from(window.rows))
        .map(|row| truth.start_ns + window.offset_ns + row * ROW_PERIOD_NS)
        .collect()
}

fn topic_errors(times: &[Option<i64>], rows: &[i64], skew_ns: i64) -> Vec<Option<f64>> {
    times
        .iter()
        .zip(rows)
        .map(|(time, row)| time.map(|log| (log - skew_ns - row) as f64 / MILLISECOND_NS))
        .collect()
}

fn summarize(name: &str, unit: &str, per_row: &[Option<f64>]) -> Value {
    let present: Vec<f64> = per_row.iter().flatten().copied().collect();
    let series: Vec<Option<f64>> = per_row.iter().take(SERIES_ROWS).copied().collect();
    json!({
        "topic": name,
        "unit": unit,
        "present": present.len(),
        "missing": per_row.len() - present.len(),
        "error": errors(&present),
        "series": series,
    })
}

fn imu_errors(truth: &Truth, values: &[Option<f64>], rows: &[i64]) -> Vec<Option<f64>> {
    let Some(wave) = truth.imu.get(IMU_CHANNEL) else {
        return vec![None; rows.len()];
    };
    values
        .iter()
        .zip(rows)
        .map(|(value, row)| value.map(|value| value - wave.value(truth.start_ns, *row)))
        .collect()
}

fn mode(
    recording: &Path,
    truth: &Truth,
    window: &Window,
    corrected: bool,
) -> Result<Value, Failure> {
    let output = run(recording, &aligned_query(truth, window, corrected))?;
    let rows = row_times(truth, window);
    let mut topics = Vec::new();
    for name in NEAREST_TOPICS {
        let times = struct_i64(&output.batch, name, "log_ns").unwrap_or_default();
        let skew = truth.topics.get(name).map_or(0, |topic| topic.skew_ns);
        topics.push(summarize(name, "ms", &topic_errors(&times, &rows, skew)));
    }
    let values = struct_f64(&output.batch, "/imu", IMU_CHANNEL).unwrap_or_default();
    topics.push(summarize(
        "/imu",
        "m/s^2 (ax)",
        &imu_errors(truth, &values, &rows),
    ));
    Ok(json!({ "offset_corrected": corrected, "topics": topics }))
}

fn sweep(recording: &Path, truth: &Truth, window: &Window) -> Result<Vec<Value>, Failure> {
    let rows = row_times(truth, window);
    let mut points = Vec::new();
    for step in SWEEP_STEPS_MS {
        let delta_ns = step * 1_000_000;
        let output = run(recording, &imu_query(truth, window, delta_ns))?;
        let values = struct_f64(&output.batch, "/imu", IMU_CHANNEL).unwrap_or_default();
        let present: Vec<f64> = imu_errors(truth, &values, &rows)
            .into_iter()
            .flatten()
            .collect();
        let summary = errors(&present);
        points.push(json!({ "delta_ms": step, "mean_abs": summary["mean_abs"],
                            "p95_abs": summary["p95_abs"] }));
    }
    Ok(points)
}

pub fn alignment(recording: &Path, truth: &Truth) -> Result<Value, Failure> {
    let rows = u32::try_from((truth.duration_ns - 2 * EDGE_NS) / ROW_PERIOD_NS).unwrap_or(0);
    let window = Window {
        offset_ns: EDGE_NS,
        rows,
    };
    Ok(json!({
        "rows": rows,
        "row_period_ns": ROW_PERIOD_NS,
        "first_row_offset_ns": window.offset_ns,
        "imu_skew_ns": truth.topics.get("/imu").map(|topic| topic.skew_ns),
        "imu_offset_sweep": sweep(recording, truth, &window)?,
        "modes": [mode(recording, truth, &window, false)?, mode(recording, truth, &window, true)?],
    }))
}
