use std::collections::BTreeSet;

use serde::Deserialize;

use crate::error::CoreError;

pub const MAX_ROWS: u32 = 100_000;
pub const JSON_ENCODING: &str = "json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Method {
    Nearest,
    Linear,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct TopicRequest {
    pub topic: String,
    pub method: Method,
    pub tolerance_ns: i64,
    #[serde(default)]
    pub offset_ns: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Query {
    pub start_ns: i64,
    pub period_ns: i64,
    pub count: u32,
    pub topics: Vec<TopicRequest>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TopicInfo {
    pub name: String,
    pub encoding: String,
}

impl Query {
    pub fn parse(json: &[u8]) -> Result<Self, CoreError> {
        let query: Self =
            serde_json::from_slice(json).map_err(|error| CoreError::invalid(error.to_string()))?;
        query.validate()?;
        Ok(query)
    }

    fn validate(&self) -> Result<(), CoreError> {
        if self.period_ns <= 0 {
            return Err(CoreError::invalid("period_ns must be positive"));
        }
        if self.count == 0 || self.count > MAX_ROWS {
            return Err(CoreError::invalid(format!("count must be 1..={MAX_ROWS}")));
        }
        if self.topics.is_empty() {
            return Err(CoreError::invalid("at least one topic is required"));
        }
        let mut seen = BTreeSet::new();
        for request in &self.topics {
            if request.tolerance_ns < 0 {
                return Err(CoreError::invalid("tolerance_ns must not be negative"));
            }
            if !seen.insert(request.topic.as_str()) {
                return Err(CoreError::invalid(format!(
                    "topic {} is repeated",
                    request.topic
                )));
            }
        }
        Ok(())
    }

    pub fn check_topics(&self, available: &[TopicInfo]) -> Result<(), CoreError> {
        for request in &self.topics {
            let Some(info) = available.iter().find(|info| info.name == request.topic) else {
                return Err(CoreError::invalid(format!(
                    "unknown topic {}",
                    request.topic
                )));
            };
            if request.method == Method::Linear && info.encoding != JSON_ENCODING {
                return Err(CoreError::invalid(format!(
                    "topic {} cannot be interpolated: encoding is {}",
                    request.topic, info.encoding
                )));
            }
        }
        Ok(())
    }

    pub fn row_times(&self) -> Result<Vec<i64>, CoreError> {
        (0..i64::from(self.count))
            .map(|row| {
                row.checked_mul(self.period_ns)
                    .and_then(|span| self.start_ns.checked_add(span))
                    .ok_or_else(|| CoreError::invalid("row times overflow"))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GOOD: &str = r#"{"start_ns": 10, "period_ns": 5, "count": 3,
        "topics": [{"topic": "/a", "method": "nearest", "tolerance_ns": 2}]}"#;

    fn parse(json: &str) -> Result<Query, CoreError> {
        Query::parse(json.as_bytes())
    }

    #[test]
    fn accepts_a_well_formed_query_and_defaults_the_offset() {
        let query = parse(GOOD).unwrap();
        assert_eq!(query.topics[0].offset_ns, 0);
        assert_eq!(query.row_times().unwrap(), vec![10, 15, 20]);
    }

    #[test]
    fn refuses_bad_numbers_methods_and_shapes() {
        for (from, to) in [
            ("\"count\": 3", "\"count\": 0"),
            ("\"count\": 3", "\"count\": 100001"),
            ("\"count\": 3", "\"count\": -1"),
            ("\"period_ns\": 5", "\"period_ns\": 0"),
            ("\"period_ns\": 5", "\"period_ns\": 1.5"),
            ("\"nearest\"", "\"cubic\""),
            ("\"tolerance_ns\": 2", "\"tolerance_ns\": -1"),
            ("\"topics\": [{", "\"topics\": [], \"x\": [{"),
        ] {
            assert!(parse(&GOOD.replace(from, to)).is_err(), "{to}");
        }
    }

    #[test]
    fn refuses_repeated_topics() {
        let twice = GOOD.replace(
            "}]}",
            "}, {\"topic\": \"/a\", \"method\": \"nearest\", \"tolerance_ns\": 1}]}",
        );
        assert!(parse(&twice).is_err());
    }

    #[test]
    fn row_times_refuse_overflow() {
        let query =
            parse(&GOOD.replace("\"start_ns\": 10", "\"start_ns\": 9223372036854775800")).unwrap();
        assert!(query.row_times().is_err());
    }

    #[test]
    fn topics_must_exist_and_linear_needs_json() {
        let info = |name: &str, encoding: &str| TopicInfo {
            name: name.into(),
            encoding: encoding.into(),
        };
        let query = parse(GOOD).unwrap();
        assert!(query.check_topics(&[info("/b", "json")]).is_err());
        assert!(query.check_topics(&[info("/a", "jpeg")]).is_ok());
        let linear = parse(&GOOD.replace("nearest", "linear")).unwrap();
        assert!(linear.check_topics(&[info("/a", "jpeg")]).is_err());
        assert!(linear.check_topics(&[info("/a", "json")]).is_ok());
    }
}
