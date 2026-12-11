use std::collections::BTreeMap;
use std::io::{Seek, Write};

use mcap::records::MessageHeader;
use mcap::{Compression, WriteOptions};
use rand::SeedableRng;
use rand_chacha::ChaCha8Rng;

use crate::error::GenError;
use crate::payload::{camera_frame, imu_sample, lidar_sweep};
use crate::truth::{CAMERA, IMU, LIDAR, SECOND_NS, Truth};

const ENCODINGS: [(&str, &str); 3] = [(CAMERA, "jpeg"), (IMU, "json"), (LIDAR, "xyzi32le")];
const MAX_CHUNK_SPAN_NS: i64 = SECOND_NS - 1;

#[derive(Debug, Clone, Copy)]
struct Event {
    log_ns: i64,
    true_ns: i64,
    topic: usize,
    index: u64,
}

fn events(truth: &Truth) -> Vec<Event> {
    let mut all = Vec::new();
    for (topic, (name, _)) in ENCODINGS.iter().enumerate() {
        let clock = &truth.topics[*name];
        for (index, true_ns) in clock
            .true_times(truth.start_ns, truth.duration_ns)
            .into_iter()
            .enumerate()
        {
            all.push(Event {
                log_ns: true_ns + clock.skew_ns,
                true_ns,
                topic,
                index: index as u64,
            });
        }
    }
    all.sort_by_key(|event| (event.log_ns, event.topic));
    all
}

fn payload_for(truth: &Truth, rngs: &mut [ChaCha8Rng], event: Event) -> Result<Vec<u8>, GenError> {
    let rng = &mut rngs[event.topic];
    match ENCODINGS[event.topic].0 {
        CAMERA => camera_frame(rng, event.index),
        IMU => imu_sample(&truth.imu, truth.start_ns, event.true_ns),
        _ => Ok(lidar_sweep(rng)),
    }
}

fn payload_rngs(seed: u64) -> Vec<ChaCha8Rng> {
    (0..ENCODINGS.len() as u64)
        .map(|topic| ChaCha8Rng::seed_from_u64(seed ^ (topic + 1).rotate_left(56)))
        .collect()
}

pub fn write_recording<W: Write + Seek>(truth: &Truth, sink: W) -> Result<(), GenError> {
    let options = WriteOptions::new()
        .compression(Some(Compression::Zstd))
        .chunk_size(None)
        .profile("")
        .library("sensorlake-gen");
    let mut writer = options.create(sink)?;
    let no_metadata = BTreeMap::new();
    let mut channels = Vec::new();
    for (topic, encoding) in ENCODINGS {
        channels.push(writer.add_channel(0, topic, encoding, &no_metadata)?);
    }
    let mut rngs = payload_rngs(truth.seed);
    let mut sequences = [0u32; 3];
    let mut chunk_start: Option<i64> = None;
    for event in events(truth) {
        if chunk_start.is_some_and(|start| event.log_ns - start > MAX_CHUNK_SPAN_NS) {
            writer.flush()?;
            chunk_start = None;
        }
        chunk_start.get_or_insert(event.log_ns);
        let log_time =
            u64::try_from(event.log_ns).map_err(|error| GenError::Write(error.to_string()))?;
        let header = MessageHeader {
            channel_id: channels[event.topic],
            sequence: sequences[event.topic],
            log_time,
            publish_time: log_time,
        };
        sequences[event.topic] += 1;
        writer.write_to_known_channel(&header, &payload_for(truth, &mut rngs, event)?)?;
    }
    writer.finish()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan::plan_truth;
    use std::io::Cursor;

    fn recording(seed: u64) -> Vec<u8> {
        let truth = plan_truth(seed, 10).unwrap();
        let mut sink = Cursor::new(Vec::new());
        write_recording(&truth, &mut sink).unwrap();
        sink.into_inner()
    }

    #[test]
    fn the_same_seed_gives_the_same_bytes_and_another_seed_differs() {
        assert_eq!(recording(1), recording(1));
        assert_ne!(recording(1), recording(2));
    }

    #[test]
    fn the_recording_is_chunked_with_short_chunks_and_all_three_topics() {
        let bytes = recording(1);
        let summary = mcap::Summary::read(&bytes).unwrap().unwrap();
        assert!(summary.chunk_indexes.len() >= 10);
        for chunk in &summary.chunk_indexes {
            assert_eq!(chunk.compression, "zstd");
            assert!(chunk.message_end_time - chunk.message_start_time <= SECOND_NS as u64);
        }
        let mut topics: Vec<_> = summary.channels.values().map(|c| c.topic.clone()).collect();
        topics.sort();
        assert_eq!(topics, vec!["/camera", "/imu", "/lidar"]);
    }

    #[test]
    fn messages_are_stored_in_recorded_time_order() {
        let bytes = recording(1);
        let times: Vec<u64> = mcap::MessageStream::new(&bytes)
            .unwrap()
            .map(|message| message.unwrap().log_time)
            .collect();
        assert!(times.windows(2).all(|pair| pair[0] <= pair[1]));
        assert!(times.len() > 1000);
    }
}
