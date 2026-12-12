use std::error::Error;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

type Check = Result<(), Box<dyn Error>>;

fn sensorlake(arguments: &[&str]) -> Result<Output, Box<dyn Error>> {
    Ok(Command::new(env!("CARGO_BIN_EXE_sensorlake"))
        .args(arguments)
        .output()?)
}

fn path(directory: &Path, name: &str) -> String {
    directory.join(name).display().to_string()
}

fn scratch(name: &str) -> Result<PathBuf, Box<dyn Error>> {
    let directory = std::env::temp_dir().join("sensorlake-cli-tests").join(name);
    let _ = std::fs::remove_dir_all(&directory);
    std::fs::create_dir_all(&directory)?;
    Ok(directory)
}

fn generate(directory: &Path, seed: &str, duration: &str) -> Result<Output, Box<dyn Error>> {
    sensorlake(&[
        "generate",
        "--seed",
        seed,
        "--duration-s",
        duration,
        "--out",
        &path(directory, "rec.mcap"),
        "--truth",
        &path(directory, "truth.json"),
    ])
}

fn query(directory: &Path) -> Result<Output, Box<dyn Error>> {
    sensorlake(&[
        "query",
        &path(directory, "rec.mcap"),
        "--spec",
        &path(directory, "spec.json"),
        "--out",
        &path(directory, "out.arrow"),
        "--report",
        &path(directory, "report.json"),
    ])
}

#[test]
fn generate_index_and_query_round_trip() -> Check {
    let directory = scratch("round-trip")?;
    assert!(generate(&directory, "3", "10")?.status.success());
    assert!(
        sensorlake(&["index", &path(&directory, "rec.mcap")])?
            .status
            .success()
    );
    let truth: serde_json::Value =
        serde_json::from_slice(&std::fs::read(directory.join("truth.json"))?)?;
    let start = truth["start_ns"].as_i64().unwrap_or_default() + 4_000_000_000;
    let spec = format!(
        r#"{{"start_ns": {start}, "period_ns": 100000000, "count": 5,
        "topics": [{{"topic": "/imu", "method": "linear", "tolerance_ns": 50000000}}]}}"#
    );
    std::fs::write(directory.join("spec.json"), spec)?;
    let output = query(&directory)?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: serde_json::Value =
        serde_json::from_slice(&std::fs::read(directory.join("report.json"))?)?;
    assert_eq!(report["rows"], 5);
    assert!(report.get("decoded_chunks").is_none());
    assert!(directory.join("out.arrow").exists());
    let traced = sensorlake(&[
        "query",
        &path(&directory, "rec.mcap"),
        "--spec",
        &path(&directory, "spec.json"),
        "--out",
        &path(&directory, "traced.arrow"),
        "--report",
        &path(&directory, "traced.json"),
        "--include-chunks",
    ])?;
    assert!(
        traced.status.success(),
        "{}",
        String::from_utf8_lossy(&traced.stderr)
    );
    let mut trace: serde_json::Value =
        serde_json::from_slice(&std::fs::read(directory.join("traced.json"))?)?;
    assert_eq!(
        trace
            .as_object_mut()
            .and_then(|report| report.remove("decoded_chunks")),
        Some(serde_json::json!([4]))
    );
    assert_eq!(trace, report);
    assert_eq!(
        std::fs::read(directory.join("traced.arrow"))?,
        std::fs::read(directory.join("out.arrow"))?
    );
    Ok(())
}

#[test]
fn a_too_short_duration_exits_with_two_and_writes_nothing() -> Check {
    let directory = scratch("short")?;
    let output = generate(&directory, "1", "5")?;
    assert_eq!(output.status.code(), Some(2));
    assert_ne!(output.stderr.len(), 0);
    assert!(!directory.join("rec.mcap").exists() && !directory.join("truth.json").exists());
    Ok(())
}

#[test]
fn querying_without_an_index_exits_with_three_and_writes_nothing() -> Check {
    let directory = scratch("no-index")?;
    assert!(generate(&directory, "1", "10")?.status.success());
    std::fs::write(
        directory.join("spec.json"),
        r#"{"start_ns": 0, "period_ns": 1, "count": 1,
            "topics": [{"topic": "/imu", "method": "nearest", "tolerance_ns": 0}]}"#,
    )?;
    let output = query(&directory)?;
    assert_eq!(output.status.code(), Some(3));
    assert!(!directory.join("out.arrow").exists() && !directory.join("report.json").exists());
    Ok(())
}

#[test]
fn dropout_crossing_query_reports_missing_rows_and_writes_valid_arrow_file() -> Check {
    let directory = scratch("dropout-query")?;
    assert!(generate(&directory, "7", "20")?.status.success());
    assert!(
        sensorlake(&["index", &path(&directory, "rec.mcap")])?
            .status
            .success()
    );
    let truth: serde_json::Value =
        serde_json::from_slice(&std::fs::read(directory.join("truth.json"))?)?;
    let dropout_start = truth["topics"]["/camera"]["dropouts_ns"][0][0]
        .as_i64()
        .ok_or("missing camera dropout")?;
    let cam_offset = -truth["topics"]["/camera"]["skew_ns"]
        .as_i64()
        .unwrap_or_default();
    let imu_offset = -truth["topics"]["/imu"]["skew_ns"]
        .as_i64()
        .unwrap_or_default();
    let start = dropout_start - 200_000_000;
    let spec = format!(
        r#"{{"start_ns": {start}, "period_ns": 100000000, "count": 20,
        "topics": [
            {{"topic": "/camera", "method": "nearest", "tolerance_ns": 40000000, "offset_ns": {cam_offset}}},
            {{"topic": "/imu", "method": "linear", "tolerance_ns": 20000000, "offset_ns": {imu_offset}}}
        ]}}"#
    );
    std::fs::write(directory.join("spec.json"), spec)?;
    let output = query(&directory)?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: serde_json::Value =
        serde_json::from_slice(&std::fs::read(directory.join("report.json"))?)?;
    let camera = &report["topics"]["/camera"];
    let present = camera["present"].as_u64().ok_or("missing present")?;
    let missing = camera["missing"].as_array().ok_or("missing array")?.len() as u64;
    assert!(missing > 0);
    assert_eq!(present + missing, 20);
    let arrow_bytes = std::fs::read(directory.join("out.arrow"))?;
    assert!(arrow_bytes.starts_with(b"ARROW1"));
    assert!(arrow_bytes.ends_with(b"ARROW1"));
    Ok(())
}

#[test]
fn invalid_spec_and_linear_on_camera_exit_with_two_and_write_nothing() -> Check {
    let directory = scratch("invalid-spec")?;
    assert!(generate(&directory, "2", "10")?.status.success());
    assert!(
        sensorlake(&["index", &path(&directory, "rec.mcap")])?
            .status
            .success()
    );
    for bad_spec in [
        "{not valid json",
        r#"{"start_ns": 0, "period_ns": 1000, "count": 2,
            "topics": [{"topic": "/camera", "method": "linear", "tolerance_ns": 100}]}"#,
        r#"{"start_ns": 0, "period_ns": 1000, "count": 0,
            "topics": [{"topic": "/imu", "method": "nearest", "tolerance_ns": 100}]}"#,
    ] {
        std::fs::write(directory.join("spec.json"), bad_spec)?;
        let output = query(&directory)?;
        assert_eq!(output.status.code(), Some(2));
        assert!(!directory.join("out.arrow").exists() && !directory.join("report.json").exists());
    }
    Ok(())
}

#[test]
fn stale_index_after_recording_regeneration_exits_with_three() -> Check {
    let directory = scratch("stale-index")?;
    assert!(generate(&directory, "1", "10")?.status.success());
    assert!(
        sensorlake(&["index", &path(&directory, "rec.mcap")])?
            .status
            .success()
    );
    assert!(generate(&directory, "2", "10")?.status.success());
    std::fs::write(
        directory.join("spec.json"),
        r#"{"start_ns": 0, "period_ns": 1000, "count": 1,
            "topics": [{"topic": "/imu", "method": "nearest", "tolerance_ns": 0}]}"#,
    )?;
    let output = query(&directory)?;
    assert_eq!(output.status.code(), Some(3));
    Ok(())
}

#[test]
fn unknown_cli_flag_exits_with_two() -> Check {
    let output = sensorlake(&["--not-a-flag"])?;
    assert_eq!(output.status.code(), Some(2));
    assert_ne!(output.stderr.len(), 0);
    Ok(())
}
