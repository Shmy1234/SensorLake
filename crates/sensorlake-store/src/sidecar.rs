use std::collections::HashMap;

use sensorlake_core::query::TopicInfo;

use crate::codec::{CodecError, Decoder, Encoder};

const MAGIC: &[u8; 6] = b"SLIDX\0";
const VERSION: u32 = 1;
const SAMPLE_BYTES: usize = 12;
const CHUNK_BYTES: usize = 40;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fingerprint {
    pub size: u64,
    pub hash: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChunkEntry {
    pub offset: u64,
    pub length: u64,
    pub start_ns: i64,
    pub end_ns: i64,
    pub uncompressed_size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TopicIndex {
    pub name: String,
    pub encoding: String,
    pub channel_ids: Vec<u16>,
    pub log_ns: Vec<i64>,
    pub chunk: Vec<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sidecar {
    pub fingerprint: Fingerprint,
    pub chunks: Vec<ChunkEntry>,
    pub topics: Vec<TopicIndex>,
}

impl Sidecar {
    pub fn infos(&self) -> Vec<TopicInfo> {
        self.topics
            .iter()
            .map(|topic| TopicInfo {
                name: topic.name.clone(),
                encoding: topic.encoding.clone(),
            })
            .collect()
    }

    pub fn position(&self, name: &str) -> Option<usize> {
        self.topics.iter().position(|topic| topic.name == name)
    }

    pub fn topic_of_channel(&self) -> HashMap<u16, usize> {
        let pairs = self.topics.iter().enumerate();
        pairs
            .flat_map(|(at, topic)| topic.channel_ids.iter().map(move |id| (*id, at)))
            .collect()
    }

    pub fn encode(&self) -> Result<Vec<u8>, CodecError> {
        let mut out = Encoder::default();
        out.put_raw(MAGIC);
        out.put_u32(VERSION);
        out.put_u64(self.fingerprint.size);
        out.put_u64(self.fingerprint.hash);
        out.put_len(self.chunks.len())?;
        for chunk in &self.chunks {
            out.put_u64(chunk.offset);
            out.put_u64(chunk.length);
            out.put_i64(chunk.start_ns);
            out.put_i64(chunk.end_ns);
            out.put_u64(chunk.uncompressed_size);
        }
        out.put_len(self.topics.len())?;
        for topic in &self.topics {
            encode_topic(&mut out, topic)?;
        }
        Ok(out.finish())
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, CodecError> {
        let mut input = Decoder::new(bytes);
        if input.take(MAGIC.len())? != MAGIC || input.u32()? != VERSION {
            return Err(CodecError("unknown format or version"));
        }
        let fingerprint = Fingerprint {
            size: input.u64()?,
            hash: input.u64()?,
        };
        let chunks = (0..input.count(CHUNK_BYTES)?)
            .map(|_| decode_chunk(&mut input))
            .collect::<Result<Vec<_>, _>>()?;
        let topics = (0..input.count(1)?)
            .map(|_| decode_topic(&mut input))
            .collect::<Result<Vec<_>, _>>()?;
        if input.remaining() != 0 {
            return Err(CodecError("trailing bytes"));
        }
        Ok(Self {
            fingerprint,
            chunks,
            topics,
        })
    }
}

fn encode_topic(out: &mut Encoder, topic: &TopicIndex) -> Result<(), CodecError> {
    out.put_str(&topic.name)?;
    out.put_str(&topic.encoding)?;
    out.put_len(topic.channel_ids.len())?;
    for id in &topic.channel_ids {
        out.put_u16(*id);
    }
    out.put_len(topic.log_ns.len())?;
    for (log_ns, chunk) in topic.log_ns.iter().zip(&topic.chunk) {
        out.put_i64(*log_ns);
        out.put_u32(*chunk);
    }
    Ok(())
}

fn decode_chunk(input: &mut Decoder<'_>) -> Result<ChunkEntry, CodecError> {
    Ok(ChunkEntry {
        offset: input.u64()?,
        length: input.u64()?,
        start_ns: input.i64()?,
        end_ns: input.i64()?,
        uncompressed_size: input.u64()?,
    })
}

fn decode_topic(input: &mut Decoder<'_>) -> Result<TopicIndex, CodecError> {
    let name = input.string()?;
    let encoding = input.string()?;
    let channel_ids = (0..input.count(2)?)
        .map(|_| input.u16())
        .collect::<Result<Vec<_>, _>>()?;
    let samples = input.count(SAMPLE_BYTES)?;
    let (mut log_ns, mut chunk) = (Vec::with_capacity(samples), Vec::with_capacity(samples));
    for _ in 0..samples {
        log_ns.push(input.i64()?);
        chunk.push(input.u32()?);
    }
    Ok(TopicIndex {
        name,
        encoding,
        channel_ids,
        log_ns,
        chunk,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Sidecar {
        Sidecar {
            fingerprint: Fingerprint { size: 100, hash: 5 },
            chunks: vec![ChunkEntry {
                offset: 8,
                length: 90,
                start_ns: 1,
                end_ns: 9,
                uncompressed_size: 200,
            }],
            topics: vec![TopicIndex {
                name: "/a".into(),
                encoding: "json".into(),
                channel_ids: vec![1, 4],
                log_ns: vec![1, 5, 9],
                chunk: vec![0, 0, 0],
            }],
        }
    }

    #[test]
    fn encoding_round_trips_and_is_deterministic() {
        let bytes = sample().encode().unwrap();
        assert_eq!(bytes, sample().encode().unwrap());
        assert_eq!(Sidecar::decode(&bytes).unwrap(), sample());
    }

    #[test]
    fn unknown_versions_and_damage_are_refused() {
        let mut bytes = sample().encode().unwrap();
        assert!(Sidecar::decode(&bytes[..bytes.len() - 1]).is_err());
        bytes[6] = 9;
        assert!(Sidecar::decode(&bytes).is_err());
        assert!(Sidecar::decode(b"junk").is_err());
    }

    #[test]
    fn channels_map_back_to_topics() {
        let map = sample().topic_of_channel();
        assert_eq!((map[&1], map[&4]), (0, 0));
        assert_eq!(sample().position("/a"), Some(0));
    }
}
