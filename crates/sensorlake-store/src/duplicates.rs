use arrow::array::{Array, AsArray};
use arrow::datatypes::Float64Type;
use sensorlake_core::column::PayloadSource;
use sensorlake_core::query::Query;

use crate::fetch::fetch;
use crate::index::{build, write_index};
use crate::query::run;
use crate::recording::Recording;
use crate::test_support::{payload, recording, timed_recording, write_to_temp};

#[test]
fn interpolation_uses_the_last_duplicate_even_when_earlier_ones_are_not_requested() {
    let fixture = timed_recording(1, true, |step| {
        [20, 0, 0, 0, 40, 50, 60, 70, 80, 90][usize::try_from(step).unwrap()]
    });
    let path = write_to_temp("partial-duplicate", &fixture.bytes);
    write_index(&path).unwrap();
    let spec = Query::parse(
        br#"{"start_ns":10,"period_ns":5,"count":3,"topics":[
        {"topic":"/a","method":"linear","tolerance_ns":20},
        {"topic":"/b","method":"nearest","tolerance_ns":10}]}"#,
    )
    .unwrap();
    let output = run(&path, &spec).unwrap();
    let linear = output.batch.column_by_name("/a").unwrap().as_struct();
    let values = linear
        .column_by_name("v")
        .unwrap()
        .as_primitive::<Float64Type>();
    assert_eq!(values.values().as_ref(), &[1.5, 0.75, 0.0]);
    let nearest = output.batch.column_by_name("/b").unwrap().as_struct();
    let bytes = nearest.column_by_name("data").unwrap().as_binary::<i32>();
    assert_eq!(bytes.value(0), payload(1, 1));
    assert_eq!(bytes.value(1), payload(1, 0));
    assert_eq!(bytes.value(2), payload(1, 0));
    assert_eq!(output.report.topics["/b"].reused, 1);
    assert_eq!(output.report.io.messages_decoded, 4);
    assert_eq!(linear.null_count(), 0);
}

#[test]
fn sparse_duplicate_groups_keep_file_order_across_chunks() {
    let fixture = timed_recording(2, true, |step| if step < 3 { 0 } else { 1_000_000_000 });
    let path = write_to_temp("split-duplicates", &fixture.bytes);
    let mut file = Recording::open(&path).unwrap();
    let sidecar = build(&mut file).unwrap();
    let selected = vec![0, 2, 4, 7, 9, 11, 12, 18];
    let result = fetch(&mut file, &sidecar, &[(0, selected.clone())], |_| {}).unwrap();
    for sample in selected {
        assert_eq!(
            result.payloads[0].payload(sample).unwrap(),
            payload(0, u64::try_from(sample).unwrap())
        );
    }
    assert_eq!(result.counters.messages_decoded, 8);
}

#[test]
fn an_absent_indexed_occurrence_fails_the_fetch() {
    let path = write_to_temp("missing-duplicate", &recording(1, true).bytes);
    let mut file = Recording::open(&path).unwrap();
    let mut sidecar = build(&mut file).unwrap();
    sidecar.topics[0].log_ns[1] = 0;
    let error = fetch(&mut file, &sidecar, &[(0, vec![1])], |_| {}).unwrap_err();
    assert_eq!(error.exit_code(), 4);
}

#[test]
fn a_bad_chunk_crc_fails_even_when_only_the_first_payload_is_requested() {
    let mut bytes = recording(1, true).bytes;
    let path = write_to_temp("crc-only", &bytes);
    let sidecar = build(&mut Recording::open(&path).unwrap()).unwrap();
    let crc = usize::try_from(sidecar.chunks[0].offset).unwrap() + 9 + 3 * 8;
    assert_ne!(&bytes[crc..crc + 4], &[0; 4]);
    bytes[crc] ^= 128;
    std::fs::write(&path, bytes).unwrap();
    let mut file = Recording::open(&path).unwrap();
    let error = fetch(&mut file, &sidecar, &[(0, vec![0])], |_| {}).unwrap_err();
    assert_eq!(error.exit_code(), 4);
}
