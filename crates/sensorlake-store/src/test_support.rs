use std::collections::BTreeMap;
use std::io::Cursor;

use mcap::records::MessageHeader;
use mcap::{Compression, WriteOptions};

pub const SECOND: u64 = 1_000_000_000;

pub struct Fixture {
    pub bytes: Vec<u8>,
}

pub fn payload(topic: usize, index: u64) -> Vec<u8> {
    format!("{{\"v\": {}}}", topic as u64 * 1000 + index).into_bytes()
}

pub fn recording(seconds: u64, chunked: bool) -> Fixture {
    timed_recording(seconds, chunked, |step| step * SECOND / 10)
}

pub fn timed_recording(seconds: u64, chunked: bool, stamp: impl Fn(u64) -> u64) -> Fixture {
    let mut sink = Cursor::new(Vec::new());
    let options = WriteOptions::new()
        .compression(Some(Compression::Zstd))
        .use_chunks(chunked)
        .chunk_size(None);
    let mut writer = options.create(&mut sink).unwrap();
    let none = BTreeMap::new();
    let channels = [
        writer.add_channel(0, "/a", "json", &none).unwrap(),
        writer.add_channel(0, "/b", "json", &none).unwrap(),
    ];
    for second in 0..seconds {
        for step in 0..10u64 {
            let log_time = second * SECOND + stamp(step);
            for (topic, channel) in channels.iter().enumerate() {
                let header = MessageHeader {
                    channel_id: *channel,
                    sequence: 0,
                    log_time,
                    publish_time: log_time,
                };
                writer
                    .write_to_known_channel(&header, &payload(topic, second * 10 + step))
                    .unwrap();
            }
        }
        writer.flush().unwrap();
    }
    writer.finish().unwrap();
    drop(writer);
    Fixture {
        bytes: sink.into_inner(),
    }
}

pub fn write_to_temp(name: &str, bytes: &[u8]) -> std::path::PathBuf {
    let directory = std::env::temp_dir()
        .join("sensorlake-store-tests")
        .join(name);
    std::fs::create_dir_all(&directory).unwrap();
    let path = directory.join("recording.mcap");
    for stale in std::fs::read_dir(&directory).unwrap() {
        std::fs::remove_file(stale.unwrap().path()).unwrap();
    }
    std::fs::write(&path, bytes).unwrap();
    path
}
