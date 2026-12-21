use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize)]
pub struct LocalRunOutput {
    pub recording_path: String,
    pub arrow_path: String,
    pub report_path: String,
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
    let binary = match std::env::var_os("SENSORLAKE_BIN") {
        Some(path) => std::path::absolute(path).map_err(|err| err.to_string())?,
        None => std::env::current_exe()
            .map_err(|err| err.to_string())?
            .with_file_name(format!("sensorlake{}", std::env::consts::EXE_SUFFIX)),
    };
    if binary.is_file() {
        Ok(binary)
    } else {
        Err(format!("Missing engine at {}. Restore the CLI beside the app or set SENSORLAKE_BIN to its full path.", binary.display()))
    }
}

fn new_run() -> Result<PathBuf, String> {
    let base = std::env::temp_dir();
    let pid = std::process::id();
    for attempt in 0..10000 {
        let dir = base.join(format!("sensorlake-desktop-{pid}-{attempt}"));
        match std::fs::create_dir(&dir) {
            Ok(()) => return Ok(dir),
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(err) => return Err(format!("Cannot create {}: {err}", dir.display())),
        }
    }
    Err("No free run directory. Clear old SensorLake runs from temporary storage.".into())
}

fn invoke_cli(binary: &Path, args: &[&str]) -> Result<(), String> {
    let mut command = Command::new(binary);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let output = command
        .args(args)
        .output()
        .map_err(|err| format!("failed to run sensorlake CLI: {err}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "sensorlake exited with {}: {}",
            output.status,
            stderr.trim()
        ));
    }
    Ok(())
}

#[tauri::command]
pub fn run_local_demo(seed: u64, duration_s: u64, start_ms: u64) -> Result<LocalRunOutput, String> {
    if !(10..=600).contains(&duration_s) {
        return Err("Use a duration of 10 to 600 seconds.".into());
    }
    if start_ms > duration_s * 1000 - 500 {
        return Err("The half-second window must fit inside the recording.".into());
    }
    let binary = find_sensorlake_binary()?;
    let work_dir = new_run()?;
    generate(&binary, &work_dir, seed, duration_s)?;
    query(&binary, &work_dir, start_ms)
}

fn generate(binary: &Path, work_dir: &Path, seed: u64, duration_s: u64) -> Result<(), String> {
    let mcap = work_dir.join("recording.mcap");
    let truth = work_dir.join("truth.json");
    let inspect_out = work_dir.join("inspect.json");

    let seed_s = seed.to_string();
    let dur_s = duration_s.to_string();
    invoke_cli(
        binary,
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
    invoke_cli(binary, &["index", mcap.to_str().ok_or("invalid path")?])?;
    invoke_cli(
        binary,
        &[
            "inspect",
            mcap.to_str().ok_or("invalid path")?,
            "--truth",
            truth.to_str().ok_or("invalid path")?,
            "--out",
            inspect_out.to_str().ok_or("invalid path")?,
        ],
    )?;

    Ok(())
}

fn read_json(path: &Path) -> Result<Value, String> {
    let bytes = std::fs::read(path).map_err(|err| format!("{}: {err}", path.display()))?;
    serde_json::from_slice(&bytes).map_err(|err| format!("{}: {err}", path.display()))
}

fn write_spec(truth: &Path, spec_path: &Path, start_ms: u64) -> Result<(), String> {
    let truth_json = read_json(truth)?;
    let origin_ns = truth_json["start_ns"]
        .as_i64()
        .ok_or("Missing start time")?;
    let topics = ["/camera", "/imu", "/lidar"]
        .iter()
        .map(|topic| {
            let skew = truth_json["topics"][*topic]["skew_ns"]
                .as_i64()
                .ok_or("Missing topic skew")?;
            Ok(serde_json::json!({
                "topic": topic,
                "method": "nearest",
                "tolerance_ns": 40_000_000_i64,
                "offset_ns": -skew
            }))
        })
        .collect::<Result<Vec<_>, String>>()?;

    let spec = serde_json::json!({
        "start_ns": origin_ns + (start_ms as i64) * 1_000_000,
        "period_ns": 50_000_000_i64,
        "count": 10,
        "topics": topics
    });
    std::fs::write(spec_path, spec.to_string()).map_err(|err| err.to_string())
}

fn query(binary: &Path, work_dir: &Path, start_ms: u64) -> Result<LocalRunOutput, String> {
    let mcap = work_dir.join("recording.mcap");
    let truth = work_dir.join("truth.json");
    let spec_path = work_dir.join("spec.json");
    let arrow_out = work_dir.join("out.arrow");
    let report_out = work_dir.join("report.json");
    write_spec(&truth, &spec_path, start_ms)?;
    invoke_cli(
        binary,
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

    Ok(LocalRunOutput {
        recording_path: mcap.display().to_string(),
        truth_path: truth.display().to_string(),
        arrow_path: arrow_out.display().to_string(),
        report_path: report_out.display().to_string(),
        inspect: read_json(&work_dir.join("inspect.json"))?,
        query_report: read_json(&report_out)?,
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
