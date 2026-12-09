mod error;
mod payload;
mod plan;
mod truth;
mod writer;

use std::io::{Seek, Write};

pub use error::GenError;
pub use truth::Truth;

pub fn generate<W: Write + Seek>(seed: u64, duration_s: u64, sink: W) -> Result<Truth, GenError> {
    let truth = plan::plan_truth(seed, duration_s)?;
    writer::write_recording(&truth, sink)?;
    Ok(truth)
}

pub fn truth_json(truth: &Truth) -> Result<Vec<u8>, GenError> {
    serde_json::to_vec_pretty(truth).map_err(|error| GenError::Write(error.to_string()))
}
