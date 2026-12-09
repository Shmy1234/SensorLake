use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use mcap::MAGIC;
use mcap::records::{Record, op};

use crate::error::StoreError;
use crate::sidecar::{ChunkEntry, Fingerprint};

const FOOTER_RECORD_BYTES: u64 = 29;
const TAIL_BYTES: u64 = FOOTER_RECORD_BYTES + MAGIC.len() as u64;
const RECORD_HEADER_BYTES: usize = 9;
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChannelInfo {
    pub id: u16,
    pub topic: String,
    pub encoding: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordingSummary {
    pub channels: Vec<ChannelInfo>,
    pub chunks: Vec<ChunkEntry>,
    pub fingerprint: Fingerprint,
}

#[derive(Debug)]
pub struct Recording {
    file: File,
    length: u64,
    bytes_read: u64,
}

fn fnv(seed: u64, bytes: &[u8]) -> u64 {
    bytes.iter().fold(seed, |hash, byte| {
        (hash ^ u64::from(*byte)).wrapping_mul(FNV_PRIME)
    })
}

fn le_u64(bytes: &[u8]) -> u64 {
    bytes
        .iter()
        .rev()
        .fold(0, |value, byte| (value << 8) | u64::from(*byte))
}

fn to_ns(time: u64) -> Result<i64, StoreError> {
    i64::try_from(time).map_err(|_| StoreError::recording("a time is beyond the supported range"))
}

impl Recording {
    pub fn open(path: &Path) -> Result<Self, StoreError> {
        let context = format!("cannot open {}", path.display());
        let file = File::open(path).map_err(|error| StoreError::io(context.clone(), error))?;
        let length = file
            .metadata()
            .map_err(|error| StoreError::io(context, error))?
            .len();
        Ok(Self {
            file,
            length,
            bytes_read: 0,
        })
    }

    pub fn bytes_read(&self) -> u64 {
        self.bytes_read
    }

    fn read_at(&mut self, offset: u64, count: u64) -> Result<Vec<u8>, StoreError> {
        if offset
            .checked_add(count)
            .is_none_or(|end| end > self.length)
        {
            return Err(StoreError::recording(
                "a record lies beyond the end of the file",
            ));
        }
        let size = usize::try_from(count).map_err(|_| StoreError::recording("record too large"))?;
        let mut buffer = vec![0; size];
        self.file
            .seek(SeekFrom::Start(offset))
            .and_then(|_| self.file.read_exact(&mut buffer))
            .map_err(|error| StoreError::io("cannot read the recording", error))?;
        self.bytes_read += count;
        Ok(buffer)
    }

    pub fn summary(&mut self) -> Result<RecordingSummary, StoreError> {
        let magic = MAGIC.len() as u64;
        if self.length < magic + TAIL_BYTES {
            return Err(StoreError::recording(
                "the file is too short to be a recording",
            ));
        }
        let head = self.read_at(0, magic)?;
        let tail = self.read_at(self.length - TAIL_BYTES, TAIL_BYTES)?;
        if head != MAGIC || !tail.ends_with(MAGIC) || tail[0] != op::FOOTER {
            return Err(StoreError::recording("the file is not an MCAP recording"));
        }
        let summary_start = le_u64(&tail[RECORD_HEADER_BYTES..RECORD_HEADER_BYTES + 8]);
        if summary_start == 0 {
            return Err(StoreError::recording(
                "the recording has no summary section",
            ));
        }
        let end = self.length - TAIL_BYTES;
        let section = self.read_at(summary_start, end.saturating_sub(summary_start))?;
        let hash = fnv(fnv(FNV_OFFSET, &section), &tail);
        let (channels, chunks) = parse_summary(&section, self.length)?;
        let fingerprint = Fingerprint {
            size: self.length,
            hash,
        };
        Ok(RecordingSummary {
            channels,
            chunks,
            fingerprint,
        })
    }

    pub fn read_chunk(&mut self, entry: &ChunkEntry) -> Result<Vec<u8>, StoreError> {
        self.read_at(entry.offset, entry.length)
    }
}

pub fn parse_summary(
    section: &[u8],
    file_length: u64,
) -> Result<(Vec<ChannelInfo>, Vec<ChunkEntry>), StoreError> {
    let (mut channels, mut chunks) = (Vec::new(), Vec::new());
    let mut rest = section;
    while !rest.is_empty() {
        if rest.len() < RECORD_HEADER_BYTES {
            return Err(StoreError::recording("the summary section is truncated"));
        }
        let size = usize::try_from(le_u64(&rest[1..RECORD_HEADER_BYTES]))
            .ok()
            .and_then(|size| size.checked_add(RECORD_HEADER_BYTES))
            .filter(|size| *size <= rest.len())
            .ok_or_else(|| StoreError::recording("the summary section is truncated"))?;
        match mcap::parse_record(rest[0], &rest[RECORD_HEADER_BYTES..size])? {
            Record::Channel(channel) => channels.push(ChannelInfo {
                id: channel.id,
                topic: channel.topic,
                encoding: channel.message_encoding,
            }),
            Record::ChunkIndex(index) => chunks.push(chunk_entry(&index, file_length)?),
            _ => {}
        }
        rest = &rest[size..];
    }
    if chunks.is_empty() {
        return Err(StoreError::recording("the recording is not chunked"));
    }
    chunks.sort_by_key(|chunk| chunk.offset);
    Ok((channels, chunks))
}

fn chunk_entry(
    index: &mcap::records::ChunkIndex,
    file_length: u64,
) -> Result<ChunkEntry, StoreError> {
    let end = index.chunk_start_offset.checked_add(index.chunk_length);
    if end.is_none_or(|end| end > file_length) {
        return Err(StoreError::recording(
            "a chunk index points beyond the file",
        ));
    }
    Ok(ChunkEntry {
        offset: index.chunk_start_offset,
        length: index.chunk_length,
        start_ns: to_ns(index.message_start_time)?,
        end_ns: to_ns(index.message_end_time)?,
        uncompressed_size: index.uncompressed_size,
    })
}
