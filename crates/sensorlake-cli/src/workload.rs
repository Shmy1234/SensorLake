use sensorlake_core::query::{Method, Query, TopicRequest};
use sensorlake_gen::Truth;

pub const ROW_PERIOD_NS: i64 = 100_000_000;
const MILLISECOND_NS: i64 = 1_000_000;

pub struct Window {
    pub offset_ns: i64,
    pub rows: u32,
}

fn skew(truth: &Truth, topic: &str) -> i64 {
    truth.topics.get(topic).map_or(0, |entry| entry.skew_ns)
}

fn request(truth: &Truth, topic: &str, method: Method, corrected: bool) -> TopicRequest {
    let tolerance_ms = match (topic, method) {
        (_, Method::Linear) => 20,
        ("/lidar", _) => 60,
        _ => 40,
    };
    TopicRequest {
        topic: topic.to_owned(),
        method,
        tolerance_ns: tolerance_ms * MILLISECOND_NS,
        offset_ns: if corrected { -skew(truth, topic) } else { 0 },
    }
}

pub fn aligned_query(truth: &Truth, window: &Window, corrected: bool) -> Query {
    Query {
        start_ns: truth.start_ns + window.offset_ns,
        period_ns: ROW_PERIOD_NS,
        count: window.rows,
        topics: vec![
            request(truth, "/camera", Method::Nearest, corrected),
            request(truth, "/imu", Method::Linear, corrected),
            request(truth, "/lidar", Method::Nearest, corrected),
        ],
    }
}

pub fn imu_query(truth: &Truth, window: &Window, delta_ns: i64) -> Query {
    let mut query = aligned_query(truth, window, true);
    query.topics.retain(|topic| topic.topic == "/imu");
    query.topics[0].offset_ns += delta_ns;
    query
}

fn splitmix(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9e37_79b9_7f4a_7c15);
    let mut mixed = *state;
    mixed = (mixed ^ (mixed >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    mixed ^ (mixed >> 31)
}

pub fn positions(seed: u64, duration_ns: i64, window_ns: i64, count: u32) -> Vec<i64> {
    let margin = 1_000 * MILLISECOND_NS;
    let room = (duration_ns - window_ns - 2 * margin).max(0) / MILLISECOND_NS;
    let mut state = seed;
    (0..count)
        .map(|_| {
            let step = i64::try_from(splitmix(&mut state) % (room.unsigned_abs() + 1)).unwrap_or(0);
            margin + step * MILLISECOND_NS
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn positions_are_seeded_and_keep_the_window_inside_the_recording() {
        let duration = 60_000 * MILLISECOND_NS;
        let window = 10_000 * MILLISECOND_NS;
        let first = positions(3, duration, window, 20);
        assert_eq!(first, positions(3, duration, window, 20));
        assert_ne!(first, positions(4, duration, window, 20));
        assert!(
            first
                .iter()
                .all(|start| *start >= 1_000 * MILLISECOND_NS && start + window <= duration)
        );
    }
}
