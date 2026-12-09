use sensorlake_core::error::CoreError;
use thiserror::Error;

pub const EXIT_INVALID_REQUEST: u8 = 2;
pub const EXIT_INDEX: u8 = 3;
pub const EXIT_RECORDING: u8 = 4;

#[derive(Debug, Error)]
pub enum StoreError {
    #[error(transparent)]
    Request(#[from] CoreError),
    #[error("no index at {0}; run `sensorlake index` first")]
    IndexMissing(String),
    #[error("the index does not match the recording: {0}")]
    IndexStale(String),
    #[error("the recording cannot be used: {0}")]
    Recording(String),
    #[error("{context}: {source}")]
    Io {
        context: String,
        source: std::io::Error,
    },
}

impl StoreError {
    pub fn io(context: impl Into<String>, source: std::io::Error) -> Self {
        Self::Io {
            context: context.into(),
            source,
        }
    }

    pub fn recording(reason: impl Into<String>) -> Self {
        Self::Recording(reason.into())
    }

    pub fn exit_code(&self) -> u8 {
        match self {
            Self::Request(CoreError::InvalidRequest(_)) => EXIT_INVALID_REQUEST,
            Self::IndexMissing(_) | Self::IndexStale(_) => EXIT_INDEX,
            Self::Request(CoreError::MissingPayload(_)) | Self::Recording(_) | Self::Io { .. } => {
                EXIT_RECORDING
            }
        }
    }
}

impl From<mcap::McapError> for StoreError {
    fn from(error: mcap::McapError) -> Self {
        Self::Recording(error.to_string())
    }
}
