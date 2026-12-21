use std::collections::{BTreeMap, HashMap};

use crate::error::StoreError;
use crate::sidecar::{Sidecar, TopicIndex};

struct Target {
    log_ns: i64,
    sample: Option<usize>,
    skip: usize,
}

#[derive(Default)]
pub struct Wanted(HashMap<usize, Vec<Target>>);

impl Wanted {
    pub fn take(&mut self, topic: usize, time: i64) -> Option<usize> {
        let targets = self.0.get_mut(&topic)?;
        let at = targets
            .partition_point(|t| t.log_ns < time || (t.log_ns == time && t.sample.is_none()));
        let target = targets.get_mut(at).filter(|t| t.log_ns == time)?;
        if target.skip > 0 {
            target.skip -= 1;
            return None;
        }
        target.sample.take()
    }

    pub fn incomplete(&self) -> bool {
        self.0.values().flatten().any(|t| t.sample.is_some())
    }
}

fn skipped(topic: &TopicIndex, sample: usize, last: Option<&Target>) -> usize {
    let time = topic.log_ns[sample];
    if sample == 0 || topic.log_ns[sample - 1] != time {
        return 0;
    }
    if let Some(previous) = last.filter(|t| t.log_ns == time).and_then(|t| t.sample) {
        return sample - previous - 1;
    }
    let first = topic.log_ns[..sample].partition_point(|&log| log < time);
    let earlier = &topic.chunk[first..sample];
    earlier.len() - earlier.partition_point(|&chunk| chunk < topic.chunk[sample])
}

pub fn group_by_chunk(
    sidecar: &Sidecar,
    needed: &[(usize, Vec<usize>)],
) -> Result<BTreeMap<u32, Wanted>, StoreError> {
    let mut chunks: BTreeMap<u32, Wanted> = BTreeMap::new();
    for (topic_at, samples) in needed {
        let topic = &sidecar.topics[*topic_at];
        for &sample in samples {
            let (chunk, log_ns) = topic
                .chunk
                .get(sample)
                .zip(topic.log_ns.get(sample))
                .ok_or_else(|| StoreError::IndexStale("a sample is out of range".into()))?;
            let targets = chunks
                .entry(*chunk)
                .or_default()
                .0
                .entry(*topic_at)
                .or_default();
            let skip = skipped(topic, sample, targets.last());
            measured!(
                enqueue,
                targets.push(Target {
                    log_ns: *log_ns,
                    sample: Some(sample),
                    skip
                })
            );
        }
    }
    Ok(chunks)
}
