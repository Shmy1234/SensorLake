use std::collections::BTreeMap;

use serde::Serialize;

pub const SECOND_NS: i64 = 1_000_000_000;
pub const START_NS: i64 = 1_700_000_000_000_000_000;

pub const CAMERA: &str = "/camera";
pub const IMU: &str = "/imu";
pub const LIDAR: &str = "/lidar";

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TopicTruth {
    pub period_ns: i64,
    pub skew_ns: i64,
    pub dropouts_ns: Vec<[i64; 2]>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Wave {
    pub amplitude: f64,
    pub frequency_hz: f64,
    pub phase_rad: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Truth {
    pub seed: u64,
    pub start_ns: i64,
    pub duration_ns: i64,
    pub topics: BTreeMap<String, TopicTruth>,
    pub imu: BTreeMap<String, Wave>,
}

impl TopicTruth {
    pub fn true_times(&self, start_ns: i64, duration_ns: i64) -> Vec<i64> {
        let end = start_ns + duration_ns;
        std::iter::successors(Some(start_ns), |time| Some(time + self.period_ns))
            .take_while(|time| *time < end)
            .filter(|time| {
                !self
                    .dropouts_ns
                    .iter()
                    .any(|[from, to]| (*from..*to).contains(time))
            })
            .collect()
    }
}

impl Wave {
    pub fn value(&self, start_ns: i64, true_ns: i64) -> f64 {
        let seconds = (true_ns - start_ns) as f64 / SECOND_NS as f64;
        self.amplitude
            * (2.0 * std::f64::consts::PI * self.frequency_hz * seconds + self.phase_rad).sin()
    }
}
