use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;

use crate::align::Pick;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TopicReport {
    pub present: u64,
    pub missing: Vec<u64>,
    pub reused: u64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct IoReport {
    pub recording_bytes_read: u64,
    pub index_bytes_read: u64,
    pub bytes_decompressed: u64,
    pub messages_decoded: u64,
    pub payload_bytes_decoded: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    pub rows: u64,
    pub topics: BTreeMap<String, TopicReport>,
    pub io: IoReport,
}

pub fn summarize(picks: &[Pick]) -> TopicReport {
    let mut report = TopicReport {
        present: 0,
        missing: Vec::new(),
        reused: 0,
    };
    let mut served = BTreeSet::new();
    for (row, pick) in picks.iter().enumerate() {
        match pick {
            Pick::Missing => report.missing.push(row as u64),
            Pick::Nearest { sample } => {
                report.present += 1;
                if !served.insert(*sample) {
                    report.reused += 1;
                }
            }
            Pick::Linear { .. } => report.present += 1,
        }
    }
    report
}

pub fn needed_samples(picks: &[Pick]) -> BTreeSet<usize> {
    picks
        .iter()
        .flat_map(|pick| match *pick {
            Pick::Missing => vec![],
            Pick::Nearest { sample } => vec![sample],
            Pick::Linear { before, after } => vec![before, after],
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_present_missing_and_reused_rows() {
        let picks = [
            Pick::Nearest { sample: 3 },
            Pick::Missing,
            Pick::Nearest { sample: 3 },
            Pick::Nearest { sample: 3 },
            Pick::Nearest { sample: 4 },
        ];
        let report = summarize(&picks);
        assert_eq!((report.present, report.reused), (4, 2));
        assert_eq!(report.missing, vec![1]);
    }

    #[test]
    fn linear_rows_never_count_as_reused() {
        let picks = [
            Pick::Linear {
                before: 1,
                after: 2,
            },
            Pick::Linear {
                before: 1,
                after: 2,
            },
        ];
        assert_eq!(summarize(&picks).reused, 0);
    }

    #[test]
    fn needed_samples_lists_each_sample_once() {
        let picks = [
            Pick::Linear {
                before: 1,
                after: 2,
            },
            Pick::Nearest { sample: 2 },
            Pick::Missing,
        ];
        assert_eq!(
            needed_samples(&picks).into_iter().collect::<Vec<_>>(),
            vec![1, 2]
        );
    }

    #[test]
    fn all_missing_picks_report_zero_present_and_empty_needed_samples() {
        let picks = [Pick::Missing, Pick::Missing, Pick::Missing];
        let report = summarize(&picks);
        assert_eq!(report.present, 0);
        assert_eq!(report.reused, 0);
        assert_eq!(report.missing, vec![0, 1, 2]);
        assert!(needed_samples(&picks).is_empty());
    }
}
