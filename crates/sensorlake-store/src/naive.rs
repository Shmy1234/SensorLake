use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use sensorlake_core::align::plan;
use sensorlake_core::query::{Query, TopicInfo};
use sensorlake_core::report::{IoReport, Report, summarize};

use crate::arrow_out::{NamedColumn, build_batch};
use crate::chunk::scan_chunk;
use crate::error::StoreError;
use crate::fetch::TopicPayloads;
use crate::index::topic_skeletons;
use crate::query::{Phase, QueryOutput, resolve};
use crate::recording::Recording;
use crate::sidecar::TopicIndex;

struct Decoded {
    topic: TopicIndex,
    wanted: bool,
    messages: Vec<(i64, Vec<u8>)>,
}

fn decode_everything(
    recording: &mut Recording,
    topics: Vec<TopicIndex>,
    wanted: &[String],
) -> Result<(Vec<Decoded>, IoReport), StoreError> {
    let summary = recording.summary()?;
    let by_channel: HashMap<u16, usize> = topics
        .iter()
        .enumerate()
        .flat_map(|(at, topic)| topic.channel_ids.iter().map(move |id| (*id, at)))
        .collect();
    let mut decoded: Vec<Decoded> = topics
        .into_iter()
        .map(|topic| Decoded {
            wanted: wanted.contains(&topic.name),
            topic,
            messages: Vec::new(),
        })
        .collect();
    let mut io = IoReport::default();
    for entry in &summary.chunks {
        let bytes = recording.read_chunk(entry)?;
        io.bytes_decompressed += entry.uncompressed_size;
        scan_chunk(&bytes, |channel, log_time, data| {
            let at = *by_channel
                .get(&channel)
                .ok_or_else(|| StoreError::recording("a message names an unknown channel"))?;
            let log_ns = i64::try_from(log_time)
                .map_err(|_| StoreError::recording("a time is beyond the supported range"))?;
            io.messages_decoded += 1;
            io.payload_bytes_decoded += data.len() as u64;
            decoded[at].messages.push((log_ns, data.to_vec()));
            Ok(())
        })?;
    }
    io.recording_bytes_read = recording.bytes_read();
    Ok((decoded, io))
}

pub(crate) type Samples = HashMap<String, Vec<(i64, Vec<u8>)>>;

fn ordered(mut messages: Vec<(i64, Vec<u8>)>) -> (Vec<i64>, TopicPayloads) {
    messages.sort_by_key(|message| message.0);
    let log_ns = messages.iter().map(|message| message.0).collect();
    let payloads = TopicPayloads(
        messages
            .into_iter()
            .enumerate()
            .map(|(at, message)| (at, message.1))
            .collect(),
    );
    (log_ns, payloads)
}

pub fn run(recording_path: &Path, query: &Query) -> Result<QueryOutput, StoreError> {
    observe(recording_path, query, |_| {})
}

pub fn observe(
    recording_path: &Path,
    query: &Query,
    mut phase: impl FnMut(Phase),
) -> Result<QueryOutput, StoreError> {
    let mut recording = Recording::open(recording_path)?;
    let topics = topic_skeletons(&recording.summary()?)?;
    let infos: Vec<TopicInfo> = topics
        .iter()
        .map(|topic| TopicInfo {
            name: topic.name.clone(),
            encoding: topic.encoding.clone(),
        })
        .collect();
    query.check_topics(&infos)?;
    let requested: Vec<String> = query.topics.iter().map(|t| t.topic.clone()).collect();
    phase(Phase::Decode);
    let (decoded, io) = decode_everything(&mut recording, topics, &requested)?;
    let samples = decoded
        .into_iter()
        .filter(|entry| entry.wanted)
        .map(|entry| (entry.topic.name, entry.messages))
        .collect();
    finish(query, samples, io, phase)
}

pub(crate) fn finish(
    query: &Query,
    samples: Samples,
    io: IoReport,
    mut phase: impl FnMut(Phase),
) -> Result<QueryOutput, StoreError> {
    phase(Phase::Align);
    let aligned: HashMap<_, _> = samples
        .into_iter()
        .map(|(name, messages)| (name, ordered(messages)))
        .collect();
    let rows = query.row_times()?;
    let mut named_columns = Vec::new();
    let mut summaries = BTreeMap::new();
    for request in &query.topics {
        let (log_ns, payloads) = &aligned[&request.topic];
        let picks = plan(request, log_ns, &rows);
        let column = resolve(request, &picks, log_ns, &rows, payloads)?;
        summaries.insert(request.topic.clone(), summarize(&picks));
        named_columns.push((request.topic.as_str(), column));
    }
    let named: Vec<NamedColumn<'_>> = named_columns
        .iter()
        .map(|(name, column)| NamedColumn {
            name,
            column,
            payloads: &aligned[*name].1,
        })
        .collect();
    phase(Phase::Arrow);
    let batch = build_batch(&rows, &named)?;
    phase(Phase::Report);
    let report = Report {
        rows: u64::from(query.count),
        topics: summaries,
        io,
    };
    Ok(QueryOutput { batch, report })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index::write_index;
    use crate::query::run as indexed;
    use crate::test_support::{recording, write_to_temp};

    fn query(json: &str) -> Query {
        Query::parse(json.as_bytes()).unwrap()
    }

    const MIXED: &str = r#"{"start_ns": 25000000, "period_ns": 100000000, "count": 20,
        "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 30000000},
                   {"topic": "/b", "method": "linear", "tolerance_ns": 100000000}]}"#;

    #[test]
    fn matches_the_indexed_answer_and_decodes_everything() {
        let path = write_to_temp("naive-equal", &recording(5, true).bytes);
        write_index(&path).unwrap();
        let spec = query(MIXED);
        let fast = indexed(&path, &spec).unwrap();
        let slow = run(&path, &spec).unwrap();
        let official = crate::official::run(&path, &spec, |_| {}).unwrap();
        assert_eq!(fast.batch, official.batch);
        assert_eq!(fast.report.topics, official.report.topics);
        assert!(official.report.io.bytes_decompressed < slow.report.io.bytes_decompressed);
        assert_eq!(fast.batch, slow.batch);
        assert_eq!(fast.report.topics, slow.report.topics);
        assert_eq!(slow.report.io.messages_decoded, 100);
        assert!(fast.report.io.messages_decoded < slow.report.io.messages_decoded);
        assert!(fast.report.io.bytes_decompressed < slow.report.io.bytes_decompressed);
    }

    #[test]
    fn needs_no_index_and_refuses_unknown_topics() {
        let path = write_to_temp("naive-noindex", &recording(2, true).bytes);
        let unknown = MIXED.replace("\"/a\"", "\"/zzz\"");
        assert_eq!(run(&path, &query(&unknown)).unwrap_err().exit_code(), 2);
        assert!(run(&path, &query(MIXED)).is_ok());
    }

    #[test]
    fn indexed_and_naive_match_on_empty_window_and_clock_offset_queries() {
        let path = write_to_temp("naive-edge-parity", &recording(4, true).bytes);
        write_index(&path).unwrap();

        let empty = query(
            r#"{"start_ns": 90000000000, "period_ns": 100000000, "count": 3,
                "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 10000000},
                           {"topic": "/b", "method": "linear", "tolerance_ns": 10000000}]}"#,
        );
        let fast_empty = indexed(&path, &empty).unwrap();
        let slow_empty = run(&path, &empty).unwrap();
        assert_eq!(fast_empty.batch, slow_empty.batch);
        assert_eq!(
            fast_empty.batch,
            crate::official::run(&path, &empty, |_| {}).unwrap().batch
        );
        assert_eq!(fast_empty.report.topics, slow_empty.report.topics);
        assert_eq!(fast_empty.report.io.bytes_decompressed, 0);
        assert!(slow_empty.report.io.bytes_decompressed > 0);

        let shifted = query(
            r#"{"start_ns": 950000000, "period_ns": 100000000, "count": 4,
                "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 40000000, "offset_ns": -30000000},
                           {"topic": "/b", "method": "linear", "tolerance_ns": 100000000, "offset_ns": 20000000}]}"#,
        );
        let fast_shifted = indexed(&path, &shifted).unwrap();
        let slow_shifted = run(&path, &shifted).unwrap();
        assert_eq!(fast_shifted.batch, slow_shifted.batch);
        assert_eq!(
            fast_shifted.batch,
            crate::official::run(&path, &shifted, |_| {}).unwrap().batch
        );
        assert_eq!(fast_shifted.report.topics, slow_shifted.report.topics);
    }
}
