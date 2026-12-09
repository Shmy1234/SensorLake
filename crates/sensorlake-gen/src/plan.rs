use std::collections::BTreeMap;

use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;

use crate::error::GenError;
use crate::truth::{CAMERA, IMU, LIDAR, SECOND_NS, START_NS, TopicTruth, Truth, Wave};

pub const MIN_DURATION_S: u64 = 10;
const MAX_SKEW_NS: i64 = 50_000_000;
const MIN_IMU_SKEW_NS: i64 = 20_000_000;
const MIN_SKEW_NS: i64 = 1_000_000;
const DROPOUT_MARGIN_NS: i64 = 2 * SECOND_NS;
const CHANNELS: [&str; 6] = ["ax", "ay", "az", "gx", "gy", "gz"];
const RATES_HZ: [(&str, i64); 3] = [(CAMERA, 15), (IMU, 100), (LIDAR, 10)];

fn period_ns(rate_hz: i64) -> i64 {
    (SECOND_NS + rate_hz / 2) / rate_hz
}

fn draw_skew(rng: &mut ChaCha8Rng, lowest: i64, taken: &[i64]) -> i64 {
    loop {
        let size = rng.random_range(lowest..=MAX_SKEW_NS);
        let skew = if rng.random_bool(0.5) { size } else { -size };
        if !taken.contains(&skew) {
            return skew;
        }
    }
}

fn draw_dropout(rng: &mut ChaCha8Rng, duration_ns: i64) -> [i64; 2] {
    let length = rng.random_range(SECOND_NS / 2..=SECOND_NS);
    let earliest = START_NS + DROPOUT_MARGIN_NS;
    let latest = START_NS + duration_ns - DROPOUT_MARGIN_NS - length;
    let from = rng.random_range(earliest..=latest);
    [from, from + length]
}

fn draw_wave(rng: &mut ChaCha8Rng) -> Wave {
    Wave {
        amplitude: rng.random_range(0.5..=2.0),
        frequency_hz: rng.random_range(0.5..=2.0),
        phase_rad: rng.random_range(0.0..std::f64::consts::TAU),
    }
}

pub fn plan_truth(seed: u64, duration_s: u64) -> Result<Truth, GenError> {
    if duration_s < MIN_DURATION_S {
        return Err(GenError::DurationTooShort(duration_s));
    }
    let span_ns = i64::try_from(duration_s)
        .ok()
        .and_then(|seconds| seconds.checked_mul(SECOND_NS))
        .ok_or(GenError::DurationTooLong(duration_s))?;
    let mut rng = ChaCha8Rng::seed_from_u64(seed);
    let mut skews = Vec::new();
    let mut topics = BTreeMap::new();
    for (topic, rate_hz) in RATES_HZ {
        let lowest = if topic == IMU {
            MIN_IMU_SKEW_NS
        } else {
            MIN_SKEW_NS
        };
        let skew_ns = draw_skew(&mut rng, lowest, &skews);
        skews.push(skew_ns);
        let dropouts_ns = vec![draw_dropout(&mut rng, span_ns)];
        topics.insert(
            topic.to_string(),
            TopicTruth {
                period_ns: period_ns(rate_hz),
                skew_ns,
                dropouts_ns,
            },
        );
    }
    let imu = CHANNELS
        .iter()
        .map(|name| ((*name).to_string(), draw_wave(&mut rng)))
        .collect();
    Ok(Truth {
        seed,
        start_ns: START_NS,
        duration_ns: span_ns,
        topics,
        imu,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plans_are_deterministic_and_seed_dependent() {
        assert_eq!(plan_truth(3, 20).unwrap(), plan_truth(3, 20).unwrap());
        assert_ne!(plan_truth(3, 20).unwrap(), plan_truth(4, 20).unwrap());
    }

    #[test]
    fn short_durations_are_refused() {
        assert_eq!(plan_truth(1, 9), Err(GenError::DurationTooShort(9)));
    }

    #[test]
    fn clocks_and_dropouts_follow_the_spec_for_many_seeds() {
        for seed in 0..200 {
            let truth = plan_truth(seed, 10).unwrap();
            let skews: Vec<i64> = truth.topics.values().map(|t| t.skew_ns).collect();
            assert!(skews.iter().all(|s| *s != 0 && s.abs() <= MAX_SKEW_NS));
            assert!(skews[0] != skews[1] && skews[1] != skews[2] && skews[0] != skews[2]);
            assert!(truth.topics[IMU].skew_ns.abs() >= MIN_IMU_SKEW_NS);
            for topic in truth.topics.values() {
                for [from, to] in &topic.dropouts_ns {
                    assert!((SECOND_NS / 2..=SECOND_NS).contains(&(to - from)));
                    assert!(*from >= START_NS + DROPOUT_MARGIN_NS);
                    assert!(*to <= START_NS + truth.duration_ns - DROPOUT_MARGIN_NS);
                }
            }
        }
    }

    #[test]
    fn periods_are_rounded_to_the_nearest_nanosecond() {
        let truth = plan_truth(1, 10).unwrap();
        assert_eq!(truth.topics[CAMERA].period_ns, 66_666_667);
        assert_eq!(truth.topics[IMU].period_ns, 10_000_000);
        assert_eq!(truth.topics[LIDAR].period_ns, 100_000_000);
    }
}
