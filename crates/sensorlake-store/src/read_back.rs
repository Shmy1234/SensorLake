use arrow::array::{Array, AsArray, RecordBatch};
use arrow::datatypes::{Float64Type, Int64Type};

fn field_of<'a>(
    batch: &'a RecordBatch,
    topic: &str,
    field: &str,
) -> Option<(&'a dyn Array, &'a dyn Array)> {
    let cells = batch.column_by_name(topic)?.as_struct_opt()?;
    let values = cells.column_by_name(field)?;
    Some((cells, values.as_ref()))
}

pub fn struct_i64(batch: &RecordBatch, topic: &str, field: &str) -> Option<Vec<Option<i64>>> {
    let (cells, values) = field_of(batch, topic, field)?;
    let values = values.as_primitive_opt::<Int64Type>()?;
    Some(
        (0..cells.len())
            .map(|row| cells.is_valid(row).then(|| values.value(row)))
            .collect(),
    )
}

pub fn struct_f64(batch: &RecordBatch, topic: &str, field: &str) -> Option<Vec<Option<f64>>> {
    let (cells, values) = field_of(batch, topic, field)?;
    let values = values.as_primitive_opt::<Float64Type>()?;
    Some(
        (0..cells.len())
            .map(|row| cells.is_valid(row).then(|| values.value(row)))
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::index::write_index;
    use crate::query::run;
    use crate::test_support::{recording, write_to_temp};
    use sensorlake_core::query::Query;

    #[test]
    fn reads_times_and_values_back_with_nulls_for_missing_rows() {
        let path = write_to_temp("read-back", &recording(3, true).bytes);
        write_index(&path).unwrap();
        let spec = r#"{"start_ns": 2900000000, "period_ns": 100000000, "count": 3,
            "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 0},
                       {"topic": "/b", "method": "linear", "tolerance_ns": 100000000}]}"#;
        let output = run(&path, &Query::parse(spec.as_bytes()).unwrap()).unwrap();
        let times = struct_i64(&output.batch, "/a", "log_ns").unwrap();
        assert_eq!(times, vec![Some(2_900_000_000), None, None]);
        let values = struct_f64(&output.batch, "/b", "v").unwrap();
        assert!(values[0].is_some() && values[2].is_none());
        assert!(struct_i64(&output.batch, "/zzz", "log_ns").is_none());
    }
}
