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

fn engine_path(override_path: Option<PathBuf>, app: &Path) -> Result<PathBuf, String> {
    match override_path {
        Some(path) if path.is_absolute() => Ok(path),
        Some(_) => Err("Set SENSORLAKE_BIN to an absolute path or clear it and relaunch.".into()),
        None => Ok(app.with_file_name(format!("sensorlake{}", std::env::consts::EXE_SUFFIX))),
    }
}

fn find_sensorlake_binary() -> Result<PathBuf, String> {
    let app = std::env::current_exe().map_err(|err| err.to_string())?;
    let binary = engine_path(std::env::var_os("SENSORLAKE_BIN").map(PathBuf::from), &app)?;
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

fn endpoint(site: &str, bound: &str, action: &str) -> Result<reqwest::Url, String> {
    let invalid = "Enter a valid website origin.";
    let mut url = reqwest::Url::parse(site.trim()).map_err(|_| invalid)?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(url.scheme() == "https" || (url.scheme() == "http" && local))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
        || url.origin().ascii_serialization() != bound
    {
        return Err(invalid.into());
    }
    url.set_path(&format!("/api/device/{action}"));
    Ok(url)
}

fn account_client() -> Result<reqwest::Client, String> {
    let builder = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20));
    #[cfg(test)]
    let builder = builder
        .no_proxy()
        .timeout(std::time::Duration::from_secs(2));
    builder
        .build()
        .map_err(|_| "Cannot create website client.".into())
}

fn account_error(err: reqwest::Error) -> String {
    err.without_url().to_string()
}

#[tauri::command]
pub async fn request_device_code(site_url: String) -> Result<DeviceCodeResponse, String> {
    let url = endpoint(&site_url, &site_url, "code")?;
    let res = account_client()?
        .post(url)
        .send()
        .await
        .map_err(account_error)?;
    if !res.status().is_success() {
        return Err(format!("device code request failed with {}", res.status()));
    }
    res.json().await.map_err(account_error)
}

#[tauri::command]
pub async fn poll_device_code(
    site_url: String,
    bound_origin: String,
    device_code: String,
) -> Result<DevicePollResponse, String> {
    let mut url = endpoint(&site_url, &bound_origin, "code")?;
    url.query_pairs_mut()
        .append_pair("deviceCode", &device_code);
    let res = account_client()?
        .get(url)
        .send()
        .await
        .map_err(account_error)?;
    if matches!(res.status().as_u16(), 404 | 410) {
        return Ok(DevicePollResponse {
            status: "expired".into(),
            access_token: None,
        });
    }
    if !res.status().is_success() {
        return Err(format!("device poll failed with {}", res.status()));
    }
    res.json().await.map_err(account_error)
}

#[tauri::command]
pub async fn push_to_library(
    site_url: String,
    bound_origin: String,
    access_token: String,
    name: String,
    run_id: String,
    metadata: Value,
) -> Result<Value, String> {
    let url = endpoint(&site_url, &bound_origin, "push")?;
    let res = account_client()?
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
        .map_err(account_error)?;
    if matches!(res.status().as_u16(), 401 | 403) {
        return Err("session-ended".into());
    }
    if !res.status().is_success() {
        return Err(format!("push to library failed with {}", res.status()));
    }
    res.json().await.map_err(account_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    #[test]
    fn engine_override_must_be_absolute() {
        let app = std::env::current_exe().unwrap();
        for value in [
            "",
            " ",
            "sensorlake.exe",
            "./engine",
            "../engine",
            r"C:engine",
            r"\engine",
        ] {
            assert!(engine_path(Some(value.into()), &app).is_err(), "{value}");
        }
        #[cfg(windows)]
        assert!(engine_path(Some("/engine".into()), &app).is_err());
        let custom = app.with_file_name("custom engine.exe");
        assert_eq!(engine_path(Some(custom.clone()), &app).unwrap(), custom);
        assert_eq!(
            engine_path(None, &app).unwrap(),
            app.parent()
                .unwrap()
                .join(format!("sensorlake{}", std::env::consts::EXE_SUFFIX))
        );
    }

    #[test]
    fn device_redirects_are_rejected() {
        let source = TcpListener::bind("127.0.0.1:0").unwrap();
        let other = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", source.local_addr().unwrap());
        let target = other.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut socket, _) = source.accept().unwrap();
            let mut request = String::new();
            BufReader::new(&socket).read_line(&mut request).unwrap();
            write!(socket, "HTTP/1.1 307 Temporary Redirect\r\nLocation: http://{target}/\r\nContent-Length: 0\r\n\r\n").unwrap();
            request
        });
        let result = tauri::async_runtime::block_on(poll_device_code(
            origin.clone(),
            origin,
            "fixture&code".into(),
        ));
        assert!(result.unwrap_err().contains("307"));
        assert!(server
            .join()
            .unwrap()
            .starts_with("GET /api/device/code?deviceCode=fixture%26code "));
        other.set_nonblocking(true).unwrap();
        assert_eq!(
            other.accept().unwrap_err().kind(),
            std::io::ErrorKind::WouldBlock
        );
    }

    #[test]
    fn check_destination_before_using_credentials() {
        let site = "https://one.test";
        assert!(endpoint(" HTTPS://ONE.TEST:443/ ", site, "code").is_ok());
        for value in ["https://two.test", "https://one.test:444"] {
            assert!(endpoint(value, site, "push").is_err());
        }
        for value in [
            "https://user@one.test",
            "https://one.test/path",
            "https://one.test?q",
            "http://one.test",
        ] {
            assert!(endpoint(value, value, "code").is_err());
        }
    }
}
