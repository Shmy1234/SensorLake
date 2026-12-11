use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
#[error("malformed index: {0}")]
pub struct CodecError(pub &'static str);

#[derive(Debug, Default)]
pub struct Encoder {
    bytes: Vec<u8>,
}

impl Encoder {
    pub fn put_u16(&mut self, value: u16) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }

    pub fn put_u32(&mut self, value: u32) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }

    pub fn put_u64(&mut self, value: u64) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }

    pub fn put_i64(&mut self, value: i64) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }

    pub fn put_raw(&mut self, raw: &[u8]) {
        self.bytes.extend_from_slice(raw);
    }

    pub fn put_len(&mut self, length: usize) -> Result<(), CodecError> {
        self.put_u32(u32::try_from(length).map_err(|_| CodecError("length overflow"))?);
        Ok(())
    }

    pub fn put_str(&mut self, text: &str) -> Result<(), CodecError> {
        self.put_len(text.len())?;
        self.put_raw(text.as_bytes());
        Ok(())
    }

    pub fn finish(self) -> Vec<u8> {
        self.bytes
    }
}

#[derive(Debug)]
pub struct Decoder<'a> {
    bytes: &'a [u8],
    position: usize,
}

impl<'a> Decoder<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, position: 0 }
    }

    pub fn remaining(&self) -> usize {
        self.bytes.len() - self.position
    }

    pub fn take(&mut self, count: usize) -> Result<&'a [u8], CodecError> {
        if count > self.remaining() {
            return Err(CodecError("unexpected end"));
        }
        let taken = &self.bytes[self.position..self.position + count];
        self.position += count;
        Ok(taken)
    }

    fn array<const N: usize>(&mut self) -> Result<[u8; N], CodecError> {
        self.take(N)?
            .try_into()
            .map_err(|_| CodecError("unexpected end"))
    }

    pub fn u16(&mut self) -> Result<u16, CodecError> {
        Ok(u16::from_le_bytes(self.array()?))
    }

    pub fn u32(&mut self) -> Result<u32, CodecError> {
        Ok(u32::from_le_bytes(self.array()?))
    }

    pub fn u64(&mut self) -> Result<u64, CodecError> {
        Ok(u64::from_le_bytes(self.array()?))
    }

    pub fn i64(&mut self) -> Result<i64, CodecError> {
        Ok(i64::from_le_bytes(self.array()?))
    }

    pub fn count(&mut self, entry_size: usize) -> Result<usize, CodecError> {
        let count = usize::try_from(self.u32()?).map_err(|_| CodecError("count overflow"))?;
        if count.saturating_mul(entry_size) > self.remaining() {
            return Err(CodecError("count exceeds data"));
        }
        Ok(count)
    }

    pub fn string(&mut self) -> Result<String, CodecError> {
        let length = self.count(1)?;
        String::from_utf8(self.take(length)?.to_vec()).map_err(|_| CodecError("text is not utf-8"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_round_trip() {
        let mut encoder = Encoder::default();
        encoder.put_u16(7);
        encoder.put_u32(9);
        encoder.put_u64(11);
        encoder.put_i64(-13);
        encoder.put_str("topic").unwrap();
        let bytes = encoder.finish();
        let mut decoder = Decoder::new(&bytes);
        assert_eq!(decoder.u16().unwrap(), 7);
        assert_eq!(decoder.u32().unwrap(), 9);
        assert_eq!(decoder.u64().unwrap(), 11);
        assert_eq!(decoder.i64().unwrap(), -13);
        assert_eq!(decoder.string().unwrap(), "topic");
        assert_eq!(decoder.remaining(), 0);
    }

    #[test]
    fn truncated_or_oversized_input_is_refused() {
        assert!(Decoder::new(&[1, 2]).u32().is_err());
        assert!(Decoder::new(&[255, 255, 255, 255]).count(8).is_err());
        assert!(Decoder::new(&[3, 0, 0, 0, b'a']).string().is_err());
    }
}
