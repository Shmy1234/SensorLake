use serde_json::{Value, json};

fn percentile(sorted: &[f64], fraction: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let position = fraction * (sorted.len() - 1) as f64;
    let low = (0..sorted.len())
        .take_while(|at| *at as f64 <= position)
        .last()
        .unwrap_or(0);
    let high = (low + 1).min(sorted.len() - 1);
    sorted[low] + (sorted[high] - sorted[low]) * (position - low as f64)
}

pub fn sorted(values: &[f64]) -> Vec<f64> {
    let mut ordered = values.to_vec();
    ordered.sort_by(f64::total_cmp);
    ordered
}

pub fn median(values: &[f64]) -> f64 {
    percentile(&sorted(values), 0.5)
}

pub fn spread(values: &[f64]) -> Value {
    let ordered = sorted(values);
    json!({
        "n": ordered.len(),
        "median": percentile(&ordered, 0.5),
        "p25": percentile(&ordered, 0.25),
        "p75": percentile(&ordered, 0.75),
        "min": ordered.first(),
        "max": ordered.last(),
    })
}

pub fn errors(values: &[f64]) -> Value {
    let absolute: Vec<f64> = values.iter().map(|value| value.abs()).collect();
    let ordered = sorted(&absolute);
    let count = values.len().max(1) as f64;
    json!({
        "n": values.len(),
        "mean": values.iter().sum::<f64>() / count,
        "mean_abs": absolute.iter().sum::<f64>() / count,
        "p95_abs": percentile(&ordered, 0.95),
        "max_abs": ordered.last(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn median_and_quartiles_interpolate() {
        let summary = spread(&[4.0, 1.0, 3.0, 2.0]);
        assert_eq!(summary["median"], json!(2.5));
        assert_eq!(summary["p25"], json!(1.75));
        assert_eq!(summary["max"], json!(4.0));
        assert_eq!(median(&[5.0]), 5.0);
    }

    #[test]
    fn errors_report_signed_bias_and_absolute_size() {
        let summary = errors(&[-2.0, 2.0, -2.0, -2.0]);
        assert_eq!(summary["mean"], json!(-1.0));
        assert_eq!(summary["mean_abs"], json!(2.0));
        assert_eq!(summary["max_abs"], json!(2.0));
    }
}
