use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum GenError {
    #[error("duration must be at least 10 seconds, got {0}")]
    DurationTooShort(u64),
    #[error("duration of {0} seconds is too long")]
    DurationTooLong(u64),
    #[error("writing the recording failed: {0}")]
    Write(String),
}

impl From<mcap::McapError> for GenError {
    fn from(error: mcap::McapError) -> Self {
        Self::Write(error.to_string())
    }
}

impl From<jpeg_encoder::EncodingError> for GenError {
    fn from(error: jpeg_encoder::EncodingError) -> Self {
        Self::Write(error.to_string())
    }
}
