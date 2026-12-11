use std::collections::BTreeMap;

use crate::align::Pick;
use crate::error::CoreError;

pub trait PayloadSource {
    fn payload(&self, sample: usize) -> Option<&[u8]>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NearestCell {
    pub log_ns: i64,
    pub sample: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LinearCell {
    pub before_log_ns: i64,
    pub after_log_ns: i64,
    pub values: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Column {
    Nearest(Vec<Option<NearestCell>>),
    Linear {
        fields: Vec<String>,
        cells: Vec<Option<LinearCell>>,
    },
}

type Fields = BTreeMap<String, f64>;

pub fn nearest_column(picks: &[Pick], log_ns: &[i64]) -> Column {
    let cells = picks
        .iter()
        .map(|pick| match *pick {
            Pick::Nearest { sample } => Some(NearestCell {
                log_ns: log_ns[sample],
                sample,
            }),
            _ => None,
        })
        .collect();
    Column::Nearest(cells)
}

fn parse_fields(sample: usize, bytes: &[u8]) -> Result<Fields, CoreError> {
    serde_json::from_slice(bytes).map_err(|error| {
        CoreError::invalid(format!(
            "sample {sample} is not a JSON object of numbers: {error}"
        ))
    })
}

struct Interpolator<'a, S: PayloadSource> {
    source: &'a S,
    parsed: BTreeMap<usize, Fields>,
    names: Option<Vec<String>>,
}

impl<S: PayloadSource> Interpolator<'_, S> {
    fn fields(&mut self, sample: usize) -> Result<&Fields, CoreError> {
        if !self.parsed.contains_key(&sample) {
            let bytes = self
                .source
                .payload(sample)
                .ok_or(CoreError::MissingPayload(sample))?;
            let fields = parse_fields(sample, bytes)?;
            let names: Vec<String> = fields.keys().cloned().collect();
            if self.names.get_or_insert_with(|| names.clone()) != &names {
                return Err(CoreError::invalid("samples do not share the same keys"));
            }
            self.parsed.insert(sample, fields);
        }
        Ok(&self.parsed[&sample])
    }

    fn cell(
        &mut self,
        log_ns: &[i64],
        offset_ns: i64,
        ends: (usize, usize),
        row: i64,
    ) -> Result<LinearCell, CoreError> {
        let (before, after) = ends;
        let low = self.fields(before)?.clone();
        let high = self.fields(after)?;
        let start = i128::from(log_ns[before]) + i128::from(offset_ns);
        let end = i128::from(log_ns[after]) + i128::from(offset_ns);
        let weight = if end == start {
            0.0
        } else {
            (i128::from(row) - start) as f64 / (end - start) as f64
        };
        let values = low
            .iter()
            .map(|(name, low)| low + (high[name] - low) * weight)
            .collect();
        Ok(LinearCell {
            before_log_ns: log_ns[before],
            after_log_ns: log_ns[after],
            values,
        })
    }
}

pub struct LinearInput<'a> {
    pub log_ns: &'a [i64],
    pub offset_ns: i64,
    pub rows: &'a [i64],
}

pub fn linear_column<S: PayloadSource>(
    picks: &[Pick],
    input: &LinearInput<'_>,
    source: &S,
) -> Result<Column, CoreError> {
    let mut interpolator = Interpolator {
        source,
        parsed: BTreeMap::new(),
        names: None,
    };
    let mut cells = Vec::with_capacity(picks.len());
    for (pick, &row) in picks.iter().zip(input.rows) {
        cells.push(match *pick {
            Pick::Linear { before, after } => {
                Some(interpolator.cell(input.log_ns, input.offset_ns, (before, after), row)?)
            }
            _ => None,
        });
    }
    Ok(Column::Linear {
        fields: interpolator.names.unwrap_or_default(),
        cells,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixed(Vec<Vec<u8>>);

    impl PayloadSource for Fixed {
        fn payload(&self, sample: usize) -> Option<&[u8]> {
            self.0.get(sample).map(Vec::as_slice)
        }
    }

    fn source(payloads: &[&str]) -> Fixed {
        Fixed(
            payloads
                .iter()
                .map(|text| text.as_bytes().to_vec())
                .collect(),
        )
    }

    fn input<'a>(log_ns: &'a [i64], rows: &'a [i64]) -> LinearInput<'a> {
        LinearInput {
            log_ns,
            offset_ns: 0,
            rows,
        }
    }

    #[test]
    fn interpolates_every_field_in_name_order() {
        let payloads = source(&[r#"{"b": 10, "a": 0}"#, r#"{"b": 20, "a": 4}"#]);
        let picks = [
            Pick::Linear {
                before: 0,
                after: 1,
            },
            Pick::Missing,
        ];
        let column = linear_column(&picks, &input(&[0, 10], &[2, 50]), &payloads).unwrap();
        let Column::Linear { fields, cells } = column else {
            panic!("not linear")
        };
        assert_eq!(fields, vec!["a", "b"]);
        let cell = cells[0].clone().unwrap();
        assert_eq!((cell.before_log_ns, cell.after_log_ns), (0, 10));
        assert!((cell.values[0] - 0.8).abs() < 1e-12 && (cell.values[1] - 12.0).abs() < 1e-12);
        assert!(cells[1].is_none());
    }

    #[test]
    fn an_exact_sample_is_used_alone() {
        let payloads = source(&[r#"{"a": 1.5}"#]);
        let picks = [Pick::Linear {
            before: 0,
            after: 0,
        }];
        let Column::Linear { cells, .. } =
            linear_column(&picks, &input(&[7], &[7]), &payloads).unwrap()
        else {
            panic!("not linear")
        };
        assert_eq!(cells[0].clone().unwrap().values, vec![1.5]);
    }

    #[test]
    fn refuses_payloads_that_are_not_numeric_objects_or_differ_in_keys() {
        let picks = [Pick::Linear {
            before: 0,
            after: 1,
        }];
        for payloads in [
            &[r"[1]", r#"{"a": 1}"#],
            &[r#"{"a": "x"}"#, r#"{"a": 1}"#],
            &[r#"{"a": 1}"#, r#"{"b": 1}"#],
        ] {
            let result = linear_column(&picks, &input(&[0, 10], &[5]), &source(payloads));
            assert!(result.is_err(), "{payloads:?}");
        }
    }

    #[test]
    fn nearest_column_keeps_the_sample_and_its_log_time() {
        let picks = [Pick::Nearest { sample: 1 }, Pick::Missing];
        let Column::Nearest(cells) = nearest_column(&picks, &[5, 9]) else {
            panic!("not nearest")
        };
        assert_eq!(
            cells[0],
            Some(NearestCell {
                log_ns: 9,
                sample: 1
            })
        );
        assert_eq!(cells[1], None);
    }
}
