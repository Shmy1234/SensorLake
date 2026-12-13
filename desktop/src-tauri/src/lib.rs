use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize)]
pub struct LocalRunOutput {
    pub recording_path: String,
    pub truth_path: String,
    pub inspect: Value,
    pub query_report: Value,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DeviceCodeResponse {
    #[serde(rename = "userCode")]
    pub user_code: String,
    #[serde(rename = "deviceCode")]
    pub device_code: String,
    #[serde(rename = "verificationUri")]
    pub verification_uri: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DevicePollResponse {
    pub status: String,
    #[serde(rename = "accessToken")]
    pub access_token: Option<String>,
}

fn find_sensorlake_binary() -> Result<PathBuf, String> {
    if let Ok(env_bin) = std::env::var("SENSORLAKE_BIN") {
        let p = PathBuf::from(env_bin);
        if p.is_file() {
            return Ok(p);
        }
    }
    let exe = if cfg!(windows) { "sensorlake.exe" } else { "sensorlake" };
    let candidates = [
        PathBuf::from("target").join("release").join(exe),
        PathBuf::from("..").join("target").join("release").join(exe),
        PathBuf::from("..").join("..").join("target").join("release").join(exe),
        PathBuf::from("target").join("debug").join(exe),
        PathBuf::from("..").join("target").join("debug").join(exe),
        PathBuf::from("..").join("..").join("target").join("debug").join(exe),
    ];
    for candidate in candidates {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    Ok(PathBuf::from(exe))
}

fn invoke_cli(binary: &Path, args: &[&str]) -> Result<(), String> {
    let output = Command::new(binary)
        .args(args)
        .output()
        .map_err(|err| format!("failed to run sensorlake CLI: {err}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("sensorlake exited with {}: {}", output.status, stderr.trim()));
    }
    Ok(())
}

#[tauri::command]
pub fn run_local_demo(seed: u64, duration_s: u64, start_ms: u64) -> Result<LocalRunOutput, String> {
    let binary = find_sensorlake_binary()?;
    let work_dir = std::env::temp_dir().join(format!("sensorlake-desktop-seed-{seed}"));
    std::fs::create_dir_all(&work_dir).map_err(|err| err.to_string())?;

    let mcap = work_dir.join("recording.mcap");
    let truth = work_dir.join("truth.json");
    let inspect_out = work_dir.join("inspect.json");
    let spec_path = work_dir.join("spec.json");
    let arrow_out = work_dir.join("out.arrow");
    let report_out = work_dir.join("report.json");

    let seed_s = seed.to_string();
    let dur_s = duration_s.to_string();
    invoke_cli(
        &binary,
        &[
            "generate",
            "--seed",
            &seed_s,
            "--duration-s",
            &dur_s,
            "--out",
            mcap.to_str().ok_or("invalid path")?,
            "--truth",
            truth.to_str().ok_or("invalid path")?,
        ],
    )?;
    invoke_cli(&binary, &["index", mcap.to_str().ok_or("invalid path")?])?;
    invoke_cli(
        &binary,
        &[
            "inspect",
            mcap.to_str().ok_or("invalid path")?,
            "--truth",
            truth.to_str().ok_or("invalid path")?,
            "--out",
            inspect_out.to_str().ok_or("invalid path")?,
        ],
    )?;

    let truth_json: Value = serde_json::from_str(
        &std::fs::read_to_string(&truth).map_err(|err| err.to_string())?,
    )
    .map_err(|err| err.to_string())?;
    let origin_ns = truth_json["start_ns"].as_i64().unwrap_or(0);
    let topics: Vec<Value> = ["/camera", "/imu", "/lidar"]
        .iter()
        .map(|topic| {
            let skew = truth_json["topics"][*topic]["skew_ns"].as_i64().unwrap_or(0);
            serde_json::json!({
                "topic": topic,
                "method": "nearest",
                "tolerance_ns": 40_000_000_i64,
                "offset_ns": -skew
            })
        })
        .collect();

    let spec = serde_json::json!({
        "start_ns": origin_ns + (start_ms as i64) * 1_000_000,
        "period_ns": 50_000_000_i64,
        "count": 10,
        "topics": topics
    });
    std::fs::write(&spec_path, serde_json::to_string_pretty(&spec).map_err(|e| e.to_string())?)
        .map_err(|err| err.to_string())?;

    invoke_cli(
        &binary,
        &[
            "query",
            mcap.to_str().ok_or("invalid path")?,
            "--spec",
            spec_path.to_str().ok_or("invalid path")?,
            "--out",
            arrow_out.to_str().ok_or("invalid path")?,
            "--report",
            report_out.to_str().ok_or("invalid path")?,
            "--include-chunks",
        ],
    )?;

    let inspect: Value = serde_json::from_str(
        &std::fs::read_to_string(&inspect_out).map_err(|err| err.to_string())?,
    )
    .map_err(|err| err.to_string())?;
    let query_report: Value = serde_json::from_str(
        &std::fs::read_to_string(&report_out).map_err(|err| err.to_string())?,
    )
    .map_err(|err| err.to_string())?;

    Ok(LocalRunOutput {
        recording_path: mcap.display().to_string(),
        truth_path: truth.display().to_string(),
        inspect,
        query_report,
    })
}

#[tauri::command]
pub async fn request_device_code(site_url: String) -> Result<DeviceCodeResponse, String> {
    let url = format!("{}/api/device/code", site_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let res = client
        .post(url)
        .send()
        .await
        .map_err(|err| err.to_string())?;
    if !res.status().is_success() {
        return Err(format!("device code request failed with {}", res.status()));
    }
    res.json::<DeviceCodeResponse>()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn poll_device_code(
    site_url: String,
    device_code: String,
) -> Result<DevicePollResponse, String> {
    let url = format!(
        "{}/api/device/code?deviceCode={}",
        site_url.trim_end_matches('/'),
        device_code
    );
    let client = reqwest::Client::new();
    let res = client
        .get(url)
        .send()
        .await
        .map_err(|err| err.to_string())?;
    if !res.status().is_success() {
        return Err(format!("device poll failed with {}", res.status()));
    }
    res.json::<DevicePollResponse>()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn push_to_library(
    site_url: String,
    access_token: String,
    name: String,
    run_id: String,
    metadata: Value,
) -> Result<Value, String> {
    let url = format!("{}/api/device/push", site_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let res = client
        .post(url)
        .bearer_auth(access_token)
        .json(&serde_json::json!({
            "name": name,
            "subtitle": "Live run pushed from SensorLake Desktop",
            "feature": "recordings",
            "kind": "recording",
            "runId": run_id,
            "metadata": metadata
        }))
        .send()
        .await
        .map_err(|err| err.to_string())?;
    if !res.status().is_success() {
        return Err(format!("push to library failed with {}", res.status()));
    }
    res.json::<Value>().await.map_err(|err| err.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            run_local_demo,
            request_device_code,
            poll_device_code,
            push_to_library
        ])
        .run(tauri::generate_context!())
        .expect("error while running SensorLake Desktop");
}
