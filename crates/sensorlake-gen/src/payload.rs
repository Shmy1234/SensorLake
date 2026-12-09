use std::collections::BTreeMap;

use jpeg_encoder::{ColorType, Encoder};
use rand::{Rng, RngCore};
use rand_chacha::ChaCha8Rng;

use crate::error::GenError;
use crate::truth::Wave;

const FRAME_WIDTH: u16 = 128;
const FRAME_HEIGHT: u16 = 96;
const JPEG_QUALITY: u8 = 85;
const POINTS_PER_SWEEP: usize = 1024;

pub fn camera_frame(rng: &mut ChaCha8Rng, index: u64) -> Result<Vec<u8>, GenError> {
    let (width, height) = (usize::from(FRAME_WIDTH), usize::from(FRAME_HEIGHT));
    let mut pixels = Vec::with_capacity(width * height * 3);
    for row in 0..height {
        for column in 0..width {
            let shade =
                u8::try_from((row + column + usize::try_from(index % 256).unwrap_or(0)) % 256)
                    .unwrap_or(0);
            let noise = (rng.next_u32() & 0x3f) as u8;
            pixels.extend_from_slice(&[shade.wrapping_add(noise), noise.wrapping_mul(3), shade]);
        }
    }
    let mut jpeg = Vec::new();
    Encoder::new(&mut jpeg, JPEG_QUALITY).encode(
        &pixels,
        FRAME_WIDTH,
        FRAME_HEIGHT,
        ColorType::Rgb,
    )?;
    Ok(jpeg)
}

pub fn lidar_sweep(rng: &mut ChaCha8Rng) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(POINTS_PER_SWEEP * 16);
    for _ in 0..POINTS_PER_SWEEP * 4 {
        let value: f32 = rng.random_range(-50.0..50.0);
        bytes.extend_from_slice(&value.to_le_bytes());
    }
    bytes
}

pub fn imu_sample(
    waves: &BTreeMap<String, Wave>,
    start_ns: i64,
    true_ns: i64,
) -> Result<Vec<u8>, GenError> {
    let values: BTreeMap<&String, f64> = waves
        .iter()
        .map(|(name, wave)| (name, wave.value(start_ns, true_ns)))
        .collect();
    serde_json::to_vec(&values).map_err(|error| GenError::Write(error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::SeedableRng;

    #[test]
    fn camera_frames_are_jpeg_and_deterministic() {
        let frame = camera_frame(&mut ChaCha8Rng::seed_from_u64(1), 0).unwrap();
        assert!(frame.starts_with(&[0xff, 0xd8]) && frame.ends_with(&[0xff, 0xd9]));
        assert_eq!(
            frame,
            camera_frame(&mut ChaCha8Rng::seed_from_u64(1), 0).unwrap()
        );
    }

    #[test]
    fn lidar_sweeps_hold_whole_points() {
        let sweep = lidar_sweep(&mut ChaCha8Rng::seed_from_u64(1));
        assert_eq!(sweep.len(), POINTS_PER_SWEEP * 16);
    }

    #[test]
    fn imu_samples_carry_the_six_channels() {
        let wave = Wave {
            amplitude: 1.0,
            frequency_hz: 1.0,
            phase_rad: 0.0,
        };
        let waves: BTreeMap<String, Wave> = ["ax", "ay", "az", "gx", "gy", "gz"]
            .iter()
            .map(|n| ((*n).to_string(), wave.clone()))
            .collect();
        let sample = imu_sample(&waves, 0, 250_000_000).unwrap();
        let parsed: BTreeMap<String, f64> = serde_json::from_slice(&sample).unwrap();
        assert_eq!(parsed.len(), 6);
        assert!((parsed["ax"] - 1.0).abs() < 1e-12);
    }
}
