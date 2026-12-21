#[cfg(feature = "profile-fetch")]
pub mod profile;

macro_rules! measured {
    ($field:ident, $work:expr) => {{
        #[cfg(feature = "profile-fetch")]
        {
            crate::profile::measure(|p| &mut p.$field, || $work)
        }
        #[cfg(not(feature = "profile-fetch"))]
        {
            $work
        }
    }};
}

mod arrow_out;
mod chunk;
mod codec;
#[cfg(test)]
mod duplicates;
pub mod error;
mod fetch;
mod files;
pub mod index;
pub mod naive;
pub mod official;
pub mod query;
pub mod read_back;
pub mod recording;
mod selection;
pub mod sidecar;
#[cfg(test)]
mod test_support;

pub use arrow_out::ipc_bytes;
pub use files::{with_suffix, write_atomic};
