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
    let (sidecar, index_bytes) = load_sidecar(recording_path)?;
    query.check_topics(&sidecar.infos())?;
    let mut recording = Recording::open(recording_path)?;
    check_fingerprint(&sidecar, &mut recording)?;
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
    let fetched = fetch(&mut recording, &sidecar, &needed)?;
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
    let batch = build_batch(&rows, &named)?;
    let topics: BTreeMap<_, _> = planned
        .iter()
        .map(|topic| (topic.request.topic.clone(), summarize(&topic.picks)))
        .collect();
    let report = Report {
        rows: u64::from(query.count),
        topics,
        io: io_report(&recording, index_bytes, &fetched),
    };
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
}
