use std::sync::Arc;

use arrow::array::{
    Array, ArrayRef, BinaryArray, Float64Array, Int64Array, RecordBatch, StructArray,
};
use arrow::buffer::NullBuffer;
use arrow::datatypes::{DataType, Field, Schema};
use arrow::error::ArrowError;
use arrow::ipc::writer::FileWriter;
use sensorlake_core::column::{Column, LinearCell, NearestCell, PayloadSource};

use crate::error::StoreError;
use crate::fetch::TopicPayloads;

pub struct NamedColumn<'a> {
    pub name: &'a str,
    pub column: &'a Column,
    pub payloads: &'a TopicPayloads,
}

fn arrow_error(error: &ArrowError) -> StoreError {
    StoreError::io(
        "cannot build the result table",
        std::io::Error::other(error.to_string()),
    )
}

fn int64(values: Vec<i64>) -> (Field, ArrayRef) {
    (
        Field::new("", DataType::Int64, false),
        Arc::new(Int64Array::from(values)),
    )
}

fn named(name: &str, (field, array): (Field, ArrayRef)) -> (Arc<Field>, ArrayRef) {
    (Arc::new(field.with_name(name)), array)
}

fn nearest_struct(
    cells: &[Option<NearestCell>],
    payloads: &TopicPayloads,
) -> Vec<(Arc<Field>, ArrayRef)> {
    let log_ns = cells
        .iter()
        .map(|cell| cell.map_or(0, |cell| cell.log_ns))
        .collect();
    let data: Vec<&[u8]> = cells
        .iter()
        .map(|cell| {
            cell.and_then(|cell| payloads.payload(cell.sample))
                .unwrap_or_default()
        })
        .collect();
    let binary: ArrayRef = Arc::new(BinaryArray::from_vec(data));
    vec![
        named("log_ns", int64(log_ns)),
        named("data", (Field::new("", DataType::Binary, false), binary)),
    ]
}

fn linear_struct(fields: &[String], cells: &[Option<LinearCell>]) -> Vec<(Arc<Field>, ArrayRef)> {
    let before = cells
        .iter()
        .map(|cell| cell.as_ref().map_or(0, |cell| cell.before_log_ns))
        .collect();
    let after = cells
        .iter()
        .map(|cell| cell.as_ref().map_or(0, |cell| cell.after_log_ns))
        .collect();
    let mut parts = vec![
        named("before_log_ns", int64(before)),
        named("after_log_ns", int64(after)),
    ];
    for (at, name) in fields.iter().enumerate() {
        let values: Vec<f64> = cells
            .iter()
            .map(|cell| cell.as_ref().map_or(0.0, |cell| cell.values[at]))
            .collect();
        let array: ArrayRef = Arc::new(Float64Array::from(values));
        parts.push(named(
            name,
            (Field::new("", DataType::Float64, false), array),
        ));
    }
    parts
}

fn topic_column(entry: &NamedColumn<'_>) -> Result<(Field, ArrayRef), StoreError> {
    let (parts, present): (Vec<_>, Vec<bool>) = match entry.column {
        Column::Nearest(cells) => (
            nearest_struct(cells, entry.payloads),
            cells.iter().map(Option::is_some).collect(),
        ),
        Column::Linear { fields, cells } => (
            linear_struct(fields, cells),
            cells.iter().map(Option::is_some).collect(),
        ),
    };
    let (fields, arrays): (Vec<_>, Vec<_>) = parts.into_iter().unzip();
    let array = StructArray::try_new(fields.into(), arrays, Some(NullBuffer::from(present)))
        .map_err(|error| arrow_error(&error))?;
    Ok((
        Field::new(entry.name, array.data_type().clone(), true),
        Arc::new(array),
    ))
}

pub fn build_batch(rows: &[i64], columns: &[NamedColumn<'_>]) -> Result<RecordBatch, StoreError> {
    let mut fields = vec![Field::new("t_ns", DataType::Int64, false)];
    let mut arrays: Vec<ArrayRef> = vec![Arc::new(Int64Array::from(rows.to_vec()))];
    for entry in columns {
        let (field, array) = topic_column(entry)?;
        fields.push(field);
        arrays.push(array);
    }
    RecordBatch::try_new(Arc::new(Schema::new(fields)), arrays).map_err(|error| arrow_error(&error))
}

pub fn ipc_bytes(batch: &RecordBatch) -> Result<Vec<u8>, StoreError> {
    let mut bytes = Vec::new();
    let mut writer =
        FileWriter::try_new(&mut bytes, &batch.schema()).map_err(|e| arrow_error(&e))?;
    writer.write(batch).map_err(|error| arrow_error(&error))?;
    writer.finish().map_err(|error| arrow_error(&error))?;
    drop(writer);
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use arrow::array::{Array, AsArray};
    use arrow::datatypes::Int64Type;

    fn payloads() -> TopicPayloads {
        TopicPayloads([(0, b"abc".to_vec())].into())
    }

    #[test]
    fn nearest_columns_hold_log_time_and_bytes_with_null_structs_for_gaps() {
        let nearest = Column::Nearest(vec![
            Some(NearestCell {
                log_ns: 7,
                sample: 0,
            }),
            None,
        ]);
        let store = payloads();
        let entry = NamedColumn {
            name: "/cam",
            column: &nearest,
            payloads: &store,
        };
        let batch = build_batch(&[10, 20], &[entry]).unwrap();
        assert_eq!(batch.schema().field(0).data_type(), &DataType::Int64);
        let column = batch.column_by_name("/cam").unwrap().as_struct();
        assert_eq!((column.is_null(0), column.is_null(1)), (false, true));
        assert_eq!(
            column
                .column_by_name("log_ns")
                .unwrap()
                .as_primitive::<Int64Type>()
                .value(0),
            7
        );
        assert_eq!(
            column
                .column_by_name("data")
                .unwrap()
                .as_binary::<i32>()
                .value(0),
            b"abc"
        );
    }

    #[test]
    fn linear_columns_list_both_times_then_the_fields() {
        let cell = LinearCell {
            before_log_ns: 1,
            after_log_ns: 2,
            values: vec![0.5, 1.5],
        };
        let linear = Column::Linear {
            fields: vec!["a".into(), "b".into()],
            cells: vec![Some(cell)],
        };
        let store = TopicPayloads::default();
        let entry = NamedColumn {
            name: "/imu",
            column: &linear,
            payloads: &store,
        };
        let batch = build_batch(&[10], &[entry]).unwrap();
        let DataType::Struct(fields) = batch.schema().field(1).data_type().clone() else {
            panic!("not a struct")
        };
        let names: Vec<&str> = fields.iter().map(|field| field.name().as_str()).collect();
        assert_eq!(names, ["before_log_ns", "after_log_ns", "a", "b"]);
    }

    #[test]
    fn the_table_serialises_to_an_ipc_file() {
        let batch = build_batch(&[1, 2], &[]).unwrap();
        let bytes = ipc_bytes(&batch).unwrap();
        assert!(bytes.starts_with(b"ARROW1"));
    }

    #[test]
    fn ipc_round_trip_preserves_schema_null_masks_and_values_for_mixed_columns() {
        let nearest = Column::Nearest(vec![
            Some(NearestCell {
                log_ns: 100,
                sample: 0,
            }),
            None,
            Some(NearestCell {
                log_ns: 300,
                sample: 0,
            }),
        ]);
        let linear = Column::Linear {
            fields: vec!["ax".into(), "ay".into()],
            cells: vec![
                None,
                Some(LinearCell {
                    before_log_ns: 150,
                    after_log_ns: 250,
                    values: vec![1.25, -2.5],
                }),
                Some(LinearCell {
                    before_log_ns: 300,
                    after_log_ns: 300,
                    values: vec![3.0, 4.0],
                }),
            ],
        };
        let nearest_payloads = payloads();
        let empty_payloads = TopicPayloads::default();
        let batch = build_batch(
            &[100, 200, 300],
            &[
                NamedColumn {
                    name: "/cam",
                    column: &nearest,
                    payloads: &nearest_payloads,
                },
                NamedColumn {
                    name: "/imu",
                    column: &linear,
                    payloads: &empty_payloads,
                },
            ],
        )
        .unwrap();
        let encoded = ipc_bytes(&batch).unwrap();
        let mut reader =
            arrow::ipc::reader::FileReader::try_new(std::io::Cursor::new(encoded), None).unwrap();
        let decoded = reader.next().unwrap().unwrap();
        assert!(reader.next().is_none());
        assert_eq!(decoded.schema(), batch.schema());
        assert_eq!(decoded, batch);
        assert!(!decoded.schema().field(0).is_nullable());
        assert_eq!(decoded.column_by_name("/cam").unwrap().null_count(), 1);
        assert_eq!(decoded.column_by_name("/imu").unwrap().null_count(), 1);
        let imu = decoded.column_by_name("/imu").unwrap().as_struct();
        assert!(imu.is_null(0));
        assert!(!imu.is_null(1));
        assert!(
            (imu.column_by_name("ax")
                .unwrap()
                .as_primitive::<arrow::datatypes::Float64Type>()
                .value(1)
                - 1.25)
                .abs()
                < 1e-12
        );
    }

    #[test]
    fn all_null_columns_round_trip_with_full_null_counts() {
        let nearest = Column::Nearest(vec![None, None]);
        let linear = Column::Linear {
            fields: vec!["ax".into()],
            cells: vec![None, None],
        };
        let empty = TopicPayloads::default();
        let batch = build_batch(
            &[10, 20],
            &[
                NamedColumn {
                    name: "/cam",
                    column: &nearest,
                    payloads: &empty,
                },
                NamedColumn {
                    name: "/imu",
                    column: &linear,
                    payloads: &empty,
                },
            ],
        )
        .unwrap();
        let encoded = ipc_bytes(&batch).unwrap();
        let mut reader =
            arrow::ipc::reader::FileReader::try_new(std::io::Cursor::new(encoded), None).unwrap();
        let decoded = reader.next().unwrap().unwrap();
        assert_eq!(decoded.num_rows(), 2);
        assert_eq!(decoded.column_by_name("/cam").unwrap().null_count(), 2);
        assert_eq!(decoded.column_by_name("/imu").unwrap().null_count(), 2);
    }
}
