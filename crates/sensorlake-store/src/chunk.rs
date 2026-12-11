use mcap::records::{Record, op};
use mcap::sans_io::linear_reader::{LinearReadEvent, LinearReader, LinearReaderOptions};

use crate::error::StoreError;

const RECORD_LENGTH_LIMIT: usize = 1 << 30;

fn reader() -> LinearReader {
    let options = LinearReaderOptions::default()
        .with_skip_start_magic(true)
        .with_skip_end_magic(true)
        .with_prevalidate_chunk_crcs(true)
        .with_record_length_limit(RECORD_LENGTH_LIMIT);
    LinearReader::new_with_options(options)
}

pub fn scan_chunk(
    record: &[u8],
    mut on_message: impl FnMut(u16, u64, &[u8]) -> Result<(), StoreError>,
) -> Result<(), StoreError> {
    if record.first() != Some(&op::CHUNK) {
        return Err(StoreError::recording(
            "a chunk index does not point at a chunk",
        ));
    }
    let mut reader = reader();
    let mut remaining = record;
    while let Some(event) = reader.next_event() {
        match event? {
            LinearReadEvent::ReadRequest(wanted) => {
                let count = wanted.min(remaining.len());
                reader.insert(count).copy_from_slice(&remaining[..count]);
                reader.notify_read(count);
                remaining = &remaining[count..];
            }
            LinearReadEvent::Record { data, opcode } => {
                if let Record::Message { header, data } = mcap::parse_record(opcode, data)? {
                    on_message(header.channel_id, header.log_time, &data)?;
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::recording::Recording;
    use crate::test_support::{recording, write_to_temp};

    fn first_chunk(name: &str, damage: bool) -> Vec<u8> {
        let mut bytes = recording(2, true).bytes;
        let path = write_to_temp(name, &bytes);
        let chunk = Recording::open(&path).unwrap().summary().unwrap().chunks[0];
        let (start, end) = (
            usize::try_from(chunk.offset).unwrap(),
            usize::try_from(chunk.offset + chunk.length).unwrap(),
        );
        if damage {
            bytes[start + (end - start) / 2..end].fill(0xa5);
        }
        bytes[start..end].to_vec()
    }

    #[test]
    fn yields_every_message_of_an_intact_chunk() {
        let mut seen = 0;
        scan_chunk(&first_chunk("chunk-intact", false), |_, _, _| {
            seen += 1;
            Ok(())
        })
        .unwrap();
        assert_eq!(seen, 20);
    }

    #[test]
    fn a_damaged_chunk_is_an_error_before_any_message_is_yielded() {
        let mut seen = 0;
        let result = scan_chunk(&first_chunk("chunk-damaged", true), |_, _, _| {
            seen += 1;
            Ok(())
        });
        assert!(result.is_err());
        assert_eq!(seen, 0);
    }

    #[test]
    fn something_that_is_not_a_chunk_is_refused() {
        assert!(scan_chunk(&[1, 2, 3], |_, _, _| Ok(())).is_err());
    }
}
