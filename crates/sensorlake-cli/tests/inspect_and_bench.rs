use std::error::Error;
use std::path::PathBuf;
use std::process::{Command, Output};

type Check = Result<(), Box<dyn Error>>;

fn sensorlake(arguments: &[&str]) -> Result<Output, Box<dyn Error>> {
    Ok(Command::new(env!("CARGO_BIN_EXE_sensorlake"))
        .args(arguments)
        .output()?)
}

fn scratch(name: &str) -> Result<PathBuf, Box<dyn Error>> {
    let directory = std::env::temp_dir().join("sensorlake-cli-tests").join(name);
    let _ = std::fs::remove_dir_all(&directory);
    std::fs::create_dir_all(&directory)?;
    Ok(directory)
}

fn text(directory: &std::path::Path, name: &str) -> String {
    directory.join(name).display().to_string()
}

#[test]
fn inspect_lists_topics_chunks_and_relative_truth() -> Check {
    let directory = scratch("inspect")?;
    let (recording, truth, overview) = (
        text(&directory, "rec.mcap"),
        text(&directory, "truth.json"),
        text(&directory, "overview.json"),
    );
    sensorlake(&[
        "generate",
        "--seed",
        "2",
        "--duration-s",
        "10",
        "--out",
        &recording,
        "--truth",
        &truth,
    ])?;
    sensorlake(&["index", &recording])?;
    let output = sensorlake(&["inspect", &recording, "--truth", &truth, "--out", &overview])?;
    assert!(output.status.success());
    let value: serde_json::Value = serde_json::from_slice(&std::fs::read(&overview)?)?;
    assert_eq!(value["topics"].as_array().map(Vec::len), Some(3));
    assert_eq!(value["truth"]["start_ns"], 0);
    assert!(
        value["chunks"]
            .as_array()
            .is_some_and(|chunks| chunks.len() >= 10)
    );
    Ok(())
}

#[test]
fn inspect_without_an_index_exits_with_three() -> Check {
    let directory = scratch("inspect-no-index")?;
    let (recording, truth) = (text(&directory, "rec.mcap"), text(&directory, "truth.json"));
    sensorlake(&[
        "generate",
        "--seed",
        "2",
        "--duration-s",
        "10",
        "--out",
        &recording,
        "--truth",
        &truth,
    ])?;
    let output = sensorlake(&["inspect", &recording, "--out", &text(&directory, "o.json")])?;
    assert_eq!(output.status.code(), Some(3));
    Ok(())
}

#[test]
fn bench_compares_the_indexed_query_with_the_naive_scan() -> Check {
    let directory = scratch("bench")?;
    let out = text(&directory, "bench.json");
    let work = text(&directory, "work");
    let output = sensorlake(&[
        "bench",
        "--seed",
        "1",
        "--duration-s",
        "20",
        "--repeats",
        "1",
        "--positions",
        "1",
        "--work-dir",
        &work,
        "--out",
        &out,
    ])?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let value: serde_json::Value = serde_json::from_slice(&std::fs::read(&out)?)?;
    let cases = value["cases"].as_array().ok_or("no cases")?;
    assert_eq!(cases.len(), 4);
    assert!(cases.iter().all(|case| case["identical"] == true));
    let short = &cases[0];
    assert!(
        short["indexed"]["io"]["bytes_decompressed"].as_u64()
            < short["naive"]["io"]["bytes_decompressed"].as_u64()
    );
    assert_eq!(
        value["alignment"]["modes"].as_array().map(Vec::len),
        Some(2)
    );
    Ok(())
}

#[test]
fn bench_rejects_too_short_duration_with_exit_code_two() -> Check {
    let directory = scratch("bench-short")?;
    let out = text(&directory, "bench.json");
    let work = text(&directory, "work");
    let output = sensorlake(&[
        "bench",
        "--seed",
        "1",
        "--duration-s",
        "5",
        "--repeats",
        "1",
        "--positions",
        "1",
        "--work-dir",
        &work,
        "--out",
        &out,
    ])?;
    assert_eq!(output.status.code(), Some(2));
    assert!(!directory.join("bench.json").exists());
    Ok(())
}
