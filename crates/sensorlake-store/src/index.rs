use std::collections::HashMap;
use std::path::{Path, PathBuf};

use crate::chunk::scan_chunk;
use crate::error::StoreError;
use crate::files::{with_suffix, write_atomic};
use crate::recording::{Recording, RecordingSummary};
use crate::sidecar::{Sidecar, TopicIndex};

pub fn sidecar_path(recording: &Path) -> PathBuf {
    with_suffix(recording, ".slidx")
}

pub(crate) fn topic_skeletons(summary: &RecordingSummary) -> Result<Vec<TopicIndex>, StoreError> {
    let mut topics: Vec<TopicIndex> = Vec::new();
    for channel in &summary.channels {
        match topics.iter_mut().find(|topic| topic.name == channel.topic) {
            Some(topic) if topic.encoding != channel.encoding => {
                return Err(StoreError::recording(format!(
                    "topic {} mixes message encodings",
                    channel.topic
                )));
            }
            Some(topic) => topic.channel_ids.push(channel.id),
            None => topics.push(TopicIndex {
                name: channel.topic.clone(),
                encoding: channel.encoding.clone(),
                channel_ids: vec![channel.id],
                log_ns: Vec::new(),
                chunk: Vec::new(),
            }),
        }
    }
    Ok(topics)
}

fn sort_samples(topic: &mut TopicIndex) {
    let mut pairs: Vec<(i64, u32)> = topic
        .log_ns
        .iter()
        .copied()
        .zip(topic.chunk.iter().copied())
        .collect();
    pairs.sort_by_key(|pair| pair.0);
    (topic.log_ns, topic.chunk) = pairs.into_iter().unzip();
}

pub fn build(recording: &mut Recording) -> Result<Sidecar, StoreError> {
    let summary = recording.summary()?;
    let mut topics = topic_skeletons(&summary)?;
    let by_channel: HashMap<u16, usize> = topics
        .iter()
        .enumerate()
        .flat_map(|(at, topic)| topic.channel_ids.iter().map(move |id| (*id, at)))
        .collect();
    for (chunk_id, entry) in summary.chunks.iter().enumerate() {
        let chunk =
            u32::try_from(chunk_id).map_err(|_| StoreError::recording("too many chunks"))?;
        let bytes = recording.read_chunk(entry)?;
        scan_chunk(&bytes, |channel, log_time, _| {
            let at = *by_channel
                .get(&channel)
                .ok_or_else(|| StoreError::recording("a message names an unknown channel"))?;
            let log_ns = i64::try_from(log_time)
                .map_err(|_| StoreError::recording("a time is beyond the supported range"))?;
            topics[at].log_ns.push(log_ns);
            topics[at].chunk.push(chunk);
            Ok(())
        })?;
    }
    topics.iter_mut().for_each(sort_samples);
    Ok(Sidecar {
        fingerprint: summary.fingerprint,
        chunks: summary.chunks,
        topics,
    })
}

pub fn write_index(recording_path: &Path) -> Result<PathBuf, StoreError> {
    let mut recording = Recording::open(recording_path)?;
    let sidecar = build(&mut recording)?;
    let bytes = sidecar
        .encode()
        .map_err(|error| StoreError::recording(error.to_string()))?;
    let target = sidecar_path(recording_path);
    write_atomic(&target, &bytes)?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{SECOND, recording, write_to_temp};

    #[test]
    fn indexes_every_message_by_topic_with_its_chunk() {
        let path = write_to_temp("index-basic", &recording(3, true).bytes);
        let sidecar = build(&mut Recording::open(&path).unwrap()).unwrap();
        assert_eq!(sidecar.chunks.len(), 3);
        assert_eq!(sidecar.topics.len(), 2);
        let topic = &sidecar.topics[0];
        assert_eq!(topic.log_ns.len(), 30);
        assert!(topic.log_ns.windows(2).all(|pair| pair[0] <= pair[1]));
        assert_eq!(topic.chunk[0], 0);
        assert_eq!(topic.chunk[29], 2);
        assert_eq!(i64::try_from(SECOND).unwrap(), sidecar.chunks[1].start_ns);
    }

    #[test]
    fn writes_a_deterministic_sidecar_beside_the_recording() {
        let path = write_to_temp("index-write", &recording(3, true).bytes);
        let target = write_index(&path).unwrap();
        assert_eq!(target.file_name().unwrap(), "recording.mcap.slidx");
        let first = std::fs::read(&target).unwrap();
        write_index(&path).unwrap();
        assert_eq!(first, std::fs::read(&target).unwrap());
    }

    #[test]
    fn unchunked_and_garbage_recordings_write_no_sidecar() {
        for (name, bytes) in [
            ("index-unchunked", recording(2, false).bytes),
            ("index-garbage", b"not a recording".repeat(100)),
        ] {
            let path = write_to_temp(name, &bytes);
            let error = write_index(&path).unwrap_err();
            assert_eq!(error.exit_code(), 4, "{error}");
            assert!(!sidecar_path(&path).exists());
        }
    }

    #[test]
    fn a_damaged_chunk_is_refused_while_indexing() {
        let mut bytes = recording(3, true).bytes;
        let path = write_to_temp("index-damaged", &bytes);
        let summary = Recording::open(&path).unwrap().summary().unwrap();
        let chunk = summary.chunks[1];
        let middle = usize::try_from(chunk.offset + chunk.length / 2).unwrap();
        let end = usize::try_from(chunk.offset + chunk.length).unwrap();
        bytes[middle..end].fill(0xa5);
        let path = write_to_temp("index-damaged", &bytes);
        assert_eq!(write_index(&path).unwrap_err().exit_code(), 4);
    }
}
