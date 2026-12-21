use std::collections::{BTreeMap, HashMap, VecDeque};

use sensorlake_core::column::PayloadSource;

use crate::chunk::scan_chunk;
use crate::error::StoreError;
use crate::recording::Recording;
use crate::sidecar::Sidecar;

#[derive(Debug, Default)]
pub struct TopicPayloads(pub HashMap<usize, Vec<u8>>);

impl PayloadSource for TopicPayloads {
    fn payload(&self, sample: usize) -> Option<&[u8]> {
        self.0.get(&sample).map(Vec::as_slice)
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct DecodeCounters {
    pub bytes_decompressed: u64,
    pub messages_decoded: u64,
    pub payload_bytes_decoded: u64,
}

#[derive(Debug)]
pub struct Fetched {
    pub payloads: Vec<TopicPayloads>,
    pub counters: DecodeCounters,
}

type Wanted = HashMap<(usize, i64), VecDeque<usize>>;

fn group_by_chunk(
    sidecar: &Sidecar,
    needed: &[(usize, Vec<usize>)],
) -> Result<BTreeMap<u32, Wanted>, StoreError> {
    let mut chunks: BTreeMap<u32, Wanted> = BTreeMap::new();
    for (topic_at, samples) in needed {
        let topic = &sidecar.topics[*topic_at];
        for sample in samples {
            let (chunk, log_ns) = topic
                .chunk
                .get(*sample)
                .zip(topic.log_ns.get(*sample))
                .ok_or_else(|| StoreError::IndexStale("a sample is out of range".into()))?;
            let queue = chunks
                .entry(*chunk)
                .or_default()
                .entry((*topic_at, *log_ns))
                .or_default();
            measured!(enqueue, queue.push_back(*sample));
        }
    }
    Ok(chunks)
}

fn collect_chunk(
    bytes: &[u8],
    by_channel: &HashMap<u16, usize>,
    mut wanted: Wanted,
    fetched: &mut Fetched,
) -> Result<(), StoreError> {
    measured!(
        scan,
        scan_chunk(bytes, |channel, log_time, data| {
            let (Some(topic_at), Ok(log_ns)) = (by_channel.get(&channel), i64::try_from(log_time))
            else {
                return Ok(());
            };
            if let Some(sample) = measured!(
                lookup,
                wanted
                    .get_mut(&(*topic_at, log_ns))
                    .and_then(VecDeque::pop_front)
            ) {
                measured!(
                    copy_insert,
                    fetched.payloads[*topic_at].0.insert(sample, data.to_vec())
                );
                fetched.counters.messages_decoded += 1;
                fetched.counters.payload_bytes_decoded += data.len() as u64;
            }
            Ok(())
        })
    )?;
    #[cfg(feature = "profile-fetch")]
    measured!(scan_only, scan_chunk(bytes, |_, _, _| Ok(())))?;
    if wanted.values().any(|samples| !samples.is_empty()) {
        return Err(StoreError::recording(
            "an indexed message is missing from its chunk",
        ));
    }
    measured!(drop_selection, drop(wanted));
    Ok(())
}

pub fn fetch(
    recording: &mut Recording,
    sidecar: &Sidecar,
    needed: &[(usize, Vec<usize>)],
    mut on_chunk: impl FnMut(usize),
) -> Result<Fetched, StoreError> {
    let by_channel = sidecar.topic_of_channel();
    let mut fetched = Fetched {
        payloads: sidecar
            .topics
            .iter()
            .map(|_| TopicPayloads::default())
            .collect(),
        counters: DecodeCounters::default(),
    };
    for (chunk_at, wanted) in measured!(group, group_by_chunk(sidecar, needed))? {
        let chunk_at = usize::try_from(chunk_at).unwrap_or(usize::MAX);
        let entry = sidecar
            .chunks
            .get(chunk_at)
            .ok_or_else(|| StoreError::IndexStale("a sample names an unknown chunk".into()))?;
        let bytes = measured!(read, recording.read_chunk(entry))?;
        fetched.counters.bytes_decompressed += entry.uncompressed_size;
        collect_chunk(&bytes, &by_channel, wanted, &mut fetched)?;
        on_chunk(chunk_at);
    }
    Ok(fetched)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index::build;
    use crate::test_support::{payload, recording, write_to_temp};

    #[test]
    fn reads_only_the_chunks_holding_wanted_samples() {
        let path = write_to_temp("fetch-chunks", &recording(5, true).bytes);
        let mut file = Recording::open(&path).unwrap();
        let sidecar = build(&mut file).unwrap();
        let before = file.bytes_read();
        let fetched = fetch(&mut file, &sidecar, &[(1, vec![22, 23])], |_| {}).unwrap();
        assert_eq!(fetched.payloads[1].payload(22).unwrap(), payload(1, 22));
        assert_eq!(fetched.payloads[1].payload(23).unwrap(), payload(1, 23));
        assert_eq!(fetched.counters.messages_decoded, 2);
        assert_eq!(
            fetched.counters.bytes_decompressed,
            sidecar.chunks[2].uncompressed_size
        );
        assert_eq!(file.bytes_read() - before, sidecar.chunks[2].length);
        assert!(fetched.payloads[0].0.is_empty());
    }

    #[test]
    fn an_out_of_range_sample_means_a_stale_index() {
        let path = write_to_temp("fetch-range", &recording(2, true).bytes);
        let mut file = Recording::open(&path).unwrap();
        let sidecar = build(&mut file).unwrap();
        let error = fetch(&mut file, &sidecar, &[(0, vec![999])], |_| {}).unwrap_err();
        assert_eq!(error.exit_code(), 3);
    }
}
