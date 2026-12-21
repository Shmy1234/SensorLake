use std::collections::BTreeMap;
use std::path::Path;

use arrow::array::RecordBatch;
use sensorlake_core::align::{Pick, plan};
use sensorlake_core::column::{Column, LinearInput, linear_column, nearest_column};
use sensorlake_core::query::{Method, Query, TopicRequest};
use sensorlake_core::report::{IoReport, Report, needed_samples, summarize};

use crate::arrow_out::{NamedColumn, build_batch};
use crate::error::StoreError;
use crate::fetch::{Fetched, TopicPayloads, fetch};
use crate::index::sidecar_path;
use crate::recording::Recording;
use crate::sidecar::Sidecar;

#[derive(Debug)]
pub struct QueryOutput {
    pub batch: RecordBatch,
    pub report: Report,
}

pub fn load_sidecar(recording: &Path) -> Result<(Sidecar, u64), StoreError> {
    let path = sidecar_path(recording);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(StoreError::IndexMissing(path.display().to_string()));
        }
        Err(error) => {
            return Err(StoreError::io(
                format!("cannot read {}", path.display()),
                error,
            ));
        }
    };
    let sidecar =
        Sidecar::decode(&bytes).map_err(|error| StoreError::IndexStale(error.to_string()))?;
    Ok((sidecar, bytes.len() as u64))
}

fn check_fingerprint(sidecar: &Sidecar, recording: &mut Recording) -> Result<(), StoreError> {
    let current = recording.summary()?.fingerprint;
    if current == sidecar.fingerprint {
        return Ok(());
    }
    Err(StoreError::IndexStale(
        "the recording changed after it was indexed".into(),
    ))
}

struct Planned<'a> {
    request: &'a TopicRequest,
    topic_at: usize,
    picks: Vec<Pick>,
}

fn plan_topics<'a>(query: &'a Query, sidecar: &Sidecar, rows: &[i64]) -> Vec<Planned<'a>> {
    query
        .topics
        .iter()
        .filter_map(|request| {
            let topic_at = sidecar.position(&request.topic)?;
            let picks = plan(request, &sidecar.topics[topic_at].log_ns, rows);
            Some(Planned {
                request,
                topic_at,
                picks,
            })
        })
        .collect()
}

pub(crate) fn resolve(
    request: &TopicRequest,
    picks: &[Pick],
    log_ns: &[i64],
    rows: &[i64],
    payloads: &TopicPayloads,
) -> Result<Column, StoreError> {
    Ok(match request.method {
        Method::Nearest => nearest_column(picks, log_ns),
        Method::Linear => {
            let input = LinearInput {
                log_ns,
                offset_ns: request.offset_ns,
                rows,
            };
            linear_column(picks, &input, payloads)?
        }
    })
}

fn io_report(recording: &Recording, index_bytes: u64, fetched: &Fetched) -> IoReport {
    IoReport {
        recording_bytes_read: recording.bytes_read(),
        index_bytes_read: index_bytes,
        bytes_decompressed: fetched.counters.bytes_decompressed,
        messages_decoded: fetched.counters.messages_decoded,
        payload_bytes_decoded: fetched.counters.payload_bytes_decoded,
    }
}

pub fn run(recording_path: &Path, query: &Query) -> Result<QueryOutput, StoreError> {
    observe(recording_path, query, |_| {}, |_| {})
}

pub fn run_with_chunk_trace(
    recording_path: &Path,
    query: &Query,
) -> Result<(QueryOutput, Vec<usize>), StoreError> {
    let mut chunks = Vec::new();
    let output = observe(recording_path, query, |chunk| chunks.push(chunk), |_| {})?;
    Ok((output, chunks))
}

#[derive(Clone, Copy)]
pub enum Phase {
    Index,
    Decode,
    Align,
    Arrow,
    Report,
}

pub fn observe(
    recording_path: &Path,
    query: &Query,
    on_chunk: impl FnMut(usize),
    mut phase: impl FnMut(Phase),
) -> Result<QueryOutput, StoreError> {
    let (sidecar, index_bytes) = load_sidecar(recording_path)?;
    query.check_topics(&sidecar.infos())?;
    let mut recording = Recording::open(recording_path)?;
    check_fingerprint(&sidecar, &mut recording)?;
    phase(Phase::Align);
    let rows = query.row_times()?;
    let planned = plan_topics(query, &sidecar, &rows);
    let needed: Vec<(usize, Vec<usize>)> = planned
        .iter()
        .map(|topic| {
            (
                topic.topic_at,
                needed_samples(&topic.picks).into_iter().collect(),
            )
        })
        .collect();
    phase(Phase::Decode);
    let fetched = fetch(&mut recording, &sidecar, &needed, on_chunk)?;
    phase(Phase::Align);
    let columns = planned
        .iter()
        .map(|topic| {
            let log_ns = &sidecar.topics[topic.topic_at].log_ns;
            let payloads = &fetched.payloads[topic.topic_at];
            resolve(topic.request, &topic.picks, log_ns, &rows, payloads)
        })
        .collect::<Result<Vec<_>, _>>()?;
    let named: Vec<NamedColumn<'_>> = planned
        .iter()
        .zip(&columns)
        .map(|(topic, column)| NamedColumn {
            name: &topic.request.topic,
            column,
            payloads: &fetched.payloads[topic.topic_at],
        })
        .collect();
    phase(Phase::Arrow);
    let batch = build_batch(&rows, &named)?;
    phase(Phase::Report);
    let topics: BTreeMap<_, _> = planned
        .iter()
        .map(|topic| (topic.request.topic.clone(), summarize(&topic.picks)))
        .collect();
    let report = Report {
        rows: u64::from(query.count),
        topics,
        io: io_report(&recording, index_bytes, &fetched),
    };
    measured!(drop_payloads, drop(fetched));
    Ok(QueryOutput { batch, report })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index::write_index;
    use crate::test_support::{recording, write_to_temp};
    use arrow::array::{Array, AsArray};

    fn query(json: &str) -> Query {
        Query::parse(json.as_bytes()).unwrap()
    }

    const NEAREST: &str = r#"{"start_ns": 1000000000, "period_ns": 100000000, "count": 5,
        "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 1000}]}"#;

    #[test]
    fn answers_from_one_chunk_and_reports_the_io() {
        let path = write_to_temp("query-basic", &recording(5, true).bytes);
        write_index(&path).unwrap();
        let output = run(&path, &query(NEAREST)).unwrap();
        assert_eq!(output.batch.num_rows(), 5);
        let topic = &output.report.topics["/a"];
        assert_eq!((topic.present, topic.reused), (5, 0));
        assert_eq!(output.report.io.messages_decoded, 5);
        assert!(output.report.io.recording_bytes_read < std::fs::metadata(&path).unwrap().len());
        let cells = output.batch.column_by_name("/a").unwrap().as_struct();
        assert_eq!(
            cells
                .column_by_name("data")
                .unwrap()
                .as_binary::<i32>()
                .value(0),
            br#"{"v": 10}"#
        );
        assert!(!cells.is_null(0));
    }

    #[test]
    fn a_missing_index_is_refused_and_not_built() {
        let path = write_to_temp("query-missing", &recording(3, true).bytes);
        let error = run(&path, &query(NEAREST)).unwrap_err();
        assert_eq!(error.exit_code(), 3);
        assert!(!sidecar_path(&path).exists());
    }

    #[test]
    fn a_replaced_recording_makes_the_index_stale() {
        let path = write_to_temp("query-stale", &recording(3, true).bytes);
        write_index(&path).unwrap();
        std::fs::write(&path, recording(4, true).bytes).unwrap();
        assert_eq!(run(&path, &query(NEAREST)).unwrap_err().exit_code(), 3);
    }

    #[test]
    fn unknown_topics_and_unsuitable_interpolation_are_invalid_requests() {
        let path = write_to_temp("query-invalid", &recording(3, true).bytes);
        write_index(&path).unwrap();
        let unknown = NEAREST.replace("\"/a\"", "\"/zzz\"");
        assert_eq!(run(&path, &query(&unknown)).unwrap_err().exit_code(), 2);
    }

    #[test]
    fn linear_topics_interpolate_between_samples() {
        let path = write_to_temp("query-linear", &recording(3, true).bytes);
        write_index(&path).unwrap();
        let spec = r#"{"start_ns": 25000000, "period_ns": 100000000, "count": 2,
            "topics": [{"topic": "/b", "method": "linear", "tolerance_ns": 100000000}]}"#;
        let output = run(&path, &query(spec)).unwrap();
        let cells = output.batch.column_by_name("/b").unwrap().as_struct();
        let value = cells
            .column_by_name("v")
            .unwrap()
            .as_primitive::<arrow::datatypes::Float64Type>()
            .value(0);
        assert!((value - 1000.25).abs() < 1e-9, "{value}");
    }

    #[test]
    fn empty_coverage_window_decodes_zero_chunks_and_leaves_all_rows_null() {
        let path = write_to_temp("query-empty-window", &recording(3, true).bytes);
        write_index(&path).unwrap();
        let spec = r#"{"start_ns": 50000000000, "period_ns": 100000000, "count": 4,
            "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 10000000},
                       {"topic": "/b", "method": "linear", "tolerance_ns": 10000000}]}"#;
        let output = run(&path, &query(spec)).unwrap();
        assert_eq!(output.batch.num_rows(), 4);
        assert_eq!(output.report.io.bytes_decompressed, 0);
        assert_eq!(output.report.io.messages_decoded, 0);
        assert_eq!(output.report.io.payload_bytes_decoded, 0);
        for topic_name in ["/a", "/b"] {
            let topic = &output.report.topics[topic_name];
            assert_eq!(topic.present, 0);
            assert_eq!(topic.reused, 0);
            assert_eq!(topic.missing, vec![0, 1, 2, 3]);
            let column = output.batch.column_by_name(topic_name).unwrap().as_struct();
            assert_eq!(column.null_count(), 4);
        }
    }

    #[test]
    fn chunk_boundary_linear_interpolation_fetches_only_adjacent_chunks() {
        let path = write_to_temp("query-chunk-boundary", &recording(5, true).bytes);
        write_index(&path).unwrap();
        let spec = r#"{"start_ns": 950000000, "period_ns": 100000000, "count": 1,
            "topics": [{"topic": "/b", "method": "linear", "tolerance_ns": 60000000}]}"#;
        let output = run(&path, &query(spec)).unwrap();
        let cells = output.batch.column_by_name("/b").unwrap().as_struct();
        assert!(!cells.is_null(0));
        let value = cells
            .column_by_name("v")
            .unwrap()
            .as_primitive::<arrow::datatypes::Float64Type>()
            .value(0);
        assert!((value - 1009.5).abs() < 1e-9, "{value}");
        assert_eq!(output.report.io.messages_decoded, 2);
    }

    #[test]
    fn clock_offset_alignment_shifts_nearest_and_linear_selection() {
        let path = write_to_temp("query-clock-offset", &recording(3, true).bytes);
        write_index(&path).unwrap();
        let spec = r#"{"start_ns": 1050000000, "period_ns": 100000000, "count": 2,
            "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 0, "offset_ns": 50000000},
                       {"topic": "/b", "method": "linear", "tolerance_ns": 100000000, "offset_ns": -25000000}]}"#;
        let output = run(&path, &query(spec)).unwrap();
        let nearest_col = output.batch.column_by_name("/a").unwrap().as_struct();
        assert_eq!(
            nearest_col
                .column_by_name("log_ns")
                .unwrap()
                .as_primitive::<arrow::datatypes::Int64Type>()
                .value(0),
            1_000_000_000
        );
        let linear_col = output.batch.column_by_name("/b").unwrap().as_struct();
        let interpolated = linear_col
            .column_by_name("v")
            .unwrap()
            .as_primitive::<arrow::datatypes::Float64Type>()
            .value(0);
        assert!((interpolated - 1010.75).abs() < 1e-9, "{interpolated}");
    }

    #[test]
    fn oversampled_nearest_query_reports_frame_reuse_and_linear_does_not() {
        let path = write_to_temp("query-reuse", &recording(2, true).bytes);
        write_index(&path).unwrap();
        let spec = r#"{"start_ns": 0, "period_ns": 25000000, "count": 5,
            "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 60000000},
                       {"topic": "/b", "method": "linear", "tolerance_ns": 100000000}]}"#;
        let output = run(&path, &query(spec)).unwrap();
        assert_eq!(output.report.topics["/a"].present, 5);
        assert_eq!(output.report.topics["/a"].reused, 3);
        assert_eq!(output.report.topics["/b"].present, 5);
        assert_eq!(output.report.topics["/b"].reused, 0);
    }
}
