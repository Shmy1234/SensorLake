use std::fs;
use std::path::{Path, PathBuf};

use crate::error::StoreError;

pub fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn staging_path(path: &Path) -> PathBuf {
    with_suffix(path, ".partial")
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), StoreError> {
    let staging = staging_path(path);
    let context = format!("cannot write {}", path.display());
    let written = fs::write(&staging, bytes).and_then(|()| fs::rename(&staging, path));
    written.map_err(|error| {
        let _ = fs::remove_file(&staging);
        StoreError::io(context, error)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_whole_file_and_leaves_no_staging_file() {
        let directory = std::env::temp_dir().join("sensorlake-files-test");
        fs::create_dir_all(&directory).unwrap();
        let target = directory.join("out.bin");
        write_atomic(&target, b"abc").unwrap();
        write_atomic(&target, b"abcd").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"abcd");
        assert!(!staging_path(&target).exists());
    }

    #[test]
    fn a_missing_directory_is_an_error() {
        let target = std::env::temp_dir()
            .join("sensorlake-absent-dir")
            .join("out.bin");
        assert!(write_atomic(&target, b"abc").is_err());
    }
}
