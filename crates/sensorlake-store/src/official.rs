use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use mcap::sans_io::indexed_reader::{
    IndexedReadEvent, IndexedReader, IndexedReaderOptions, ReadOrder,
};
use mcap::sans_io::summary_reader::{SummaryReadEvent, SummaryReader};
use sensorlake_core::query::{Query, TopicInfo};
use sensorlake_core::report::IoReport;

use crate::error::StoreError;
use crate::naive::{Samples, finish};
use crate::query::{Phase, QueryOutput};

fn disk(error: std::io::Error) -> StoreError {
    StoreError::io("reading indexed MCAP", error)
}

fn summary(file: &mut File, io: &mut IoReport) -> Result<mcap::Summary, StoreError> {
    let mut reader = SummaryReader::new();
    while let Some(event) = reader.next_event() {
        match event? {
            SummaryReadEvent::ReadRequest(size) => {
                let read = file.read(reader.insert(size)).map_err(disk)?;
                io.recording_bytes_read += read as u64;
                reader.notify_read(read);
            }
            SummaryReadEvent::SeekRequest(to) => reader.notify_seeked(file.seek(to).map_err(disk)?),
        }
    }
    let summary = reader
        .finish()
        .ok_or_else(|| StoreError::recording("missing MCAP summary"))?;
    if summary.chunk_indexes.is_empty() {
        return Err(StoreError::recording("missing chunk index"));
    }
    Ok(summary)
}

fn options(query: &Query) -> Result<IndexedReaderOptions, StoreError> {
    let rows = query.row_times()?;
    let last = rows
        .last()
        .ok_or_else(|| StoreError::recording("empty query"))?;
    let mut start = i128::from(i64::MAX);
    let mut end = 0;
    for topic in &query.topics {
        let offset = i128::from(topic.offset_ns);
        let tolerance = i128::from(topic.tolerance_ns);
        start = start.min(i128::from(query.start_ns) - offset - tolerance);
        end = end.max(i128::from(*last) - offset + tolerance);
    }
    Ok(IndexedReaderOptions::new()
        .with_order(ReadOrder::File)
        .include_topics(query.topics.iter().map(|t| &t.topic))
        .starting_at(u64::try_from(start).unwrap_or_default())
        .ending_at(u64::try_from(end).unwrap_or(u64::MAX)))
}

pub fn run(
    path: &Path,
    query: &Query,
    mut phase: impl FnMut(Phase),
) -> Result<QueryOutput, StoreError> {
    let mut file = File::open(path).map_err(disk)?;
    let mut io = IoReport::default();
    let summary = summary(&mut file, &mut io)?;
    let infos: Vec<_> = summary
        .channels
        .values()
        .map(|c| TopicInfo {
            name: c.topic.clone(),
            encoding: c.message_encoding.clone(),
        })
        .collect();
    query.check_topics(&infos)?;
    let mut samples: Samples = query
        .topics
        .iter()
        .map(|t| (t.topic.clone(), Vec::new()))
        .collect();
    let mut sizes = HashMap::new();
    for index in &summary.chunk_indexes {
        sizes.insert(index.compressed_data_offset()?, index.uncompressed_size);
    }
    let mut reader = IndexedReader::new_with_options(&summary, options(query)?)?;
    phase(Phase::Decode);
    let mut buffer = Vec::new();
    while let Some(event) = reader.next_event() {
        match event? {
            IndexedReadEvent::ReadChunkRequest { offset, length } => {
                file.seek(SeekFrom::Start(offset)).map_err(disk)?;
                buffer.resize(length, 0);
                file.read_exact(&mut buffer).map_err(disk)?;
                reader.insert_chunk_record_data(offset, &buffer)?;
                io.recording_bytes_read += length as u64;
                io.bytes_decompressed += sizes
                    .get(&offset)
                    .ok_or_else(|| StoreError::recording("unknown chunk"))?;
            }
            IndexedReadEvent::Message { header, data } => {
                let channel = summary
                    .channels
                    .get(&header.channel_id)
                    .ok_or_else(|| StoreError::recording("unknown channel"))?;
                let time = i64::try_from(header.log_time)
                    .map_err(|_| StoreError::recording("timestamp overflow"))?;
                samples
                    .get_mut(&channel.topic)
                    .ok_or_else(|| StoreError::recording("unexpected channel"))?
                    .push((time, data.to_vec()));
                io.messages_decoded += 1;
                io.payload_bytes_decoded += data.len() as u64;
            }
        }
    }
    finish(query, samples, io, phase)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{recording, write_to_temp};

    #[test]
    fn includes_both_tolerance_edges_across_chunks_with_offset() {
        let path = write_to_temp("official-edges", &recording(3, true).bytes);
        let spec = Query::parse(
            br#"{"start_ns":1000000000,"period_ns":100000000,"count":1,
        "topics":[{"topic":"/b","method":"linear","offset_ns":50000000,"tolerance_ns":50000000}]}"#,
        )
        .unwrap();
        let output = run(&path, &spec, |_| {}).unwrap();
        assert_eq!(output.report.io.messages_decoded, 2);
        assert_eq!(output.report.topics["/b"].present, 1);
        assert_eq!(output.batch, crate::naive::run(&path, &spec).unwrap().batch);
    }
}
