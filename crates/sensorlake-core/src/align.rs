use crate::query::{Method, TopicRequest};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pick {
    Missing,
    Nearest { sample: usize },
    Linear { before: usize, after: usize },
}

fn aligned(log_ns: i64, offset_ns: i64) -> i128 {
    i128::from(log_ns) + i128::from(offset_ns)
}

pub fn plan(request: &TopicRequest, log_ns: &[i64], rows: &[i64]) -> Vec<Pick> {
    rows.iter()
        .map(|&row| match request.method {
            Method::Nearest => pick_nearest(request, log_ns, row),
            Method::Linear => pick_linear(request, log_ns, row),
        })
        .collect()
}

struct Neighbours {
    before: Option<usize>,
    after: Option<usize>,
}

fn neighbours(log_ns: &[i64], offset_ns: i64, row: i64) -> Neighbours {
    let row = i128::from(row);
    let first_at_or_after = log_ns.partition_point(|&log| aligned(log, offset_ns) < row);
    let first_after = log_ns.partition_point(|&log| aligned(log, offset_ns) <= row);
    Neighbours {
        before: first_after.checked_sub(1),
        after: (first_at_or_after < log_ns.len()).then_some(first_at_or_after),
    }
}

fn first_with_same_log(log_ns: &[i64], sample: usize) -> usize {
    log_ns.partition_point(|&log| log < log_ns[sample])
}

fn pick_nearest(request: &TopicRequest, log_ns: &[i64], row: i64) -> Pick {
    let offset = request.offset_ns;
    let near = neighbours(log_ns, offset, row);
    let row = i128::from(row);
    let distance = |sample: usize| (aligned(log_ns[sample], offset) - row).abs();
    let chosen = match (near.before, near.after) {
        (Some(before), Some(after)) => {
            if distance(after) < distance(before) {
                after
            } else {
                before
            }
        }
        (Some(only), None) | (None, Some(only)) => only,
        (None, None) => return Pick::Missing,
    };
    if distance(chosen) > i128::from(request.tolerance_ns) {
        return Pick::Missing;
    }
    Pick::Nearest {
        sample: first_with_same_log(log_ns, chosen),
    }
}

fn pick_linear(request: &TopicRequest, log_ns: &[i64], row: i64) -> Pick {
    let offset = request.offset_ns;
    let near = neighbours(log_ns, offset, row);
    let (Some(before), Some(after)) = (near.before, near.after) else {
        return Pick::Missing;
    };
    let row = i128::from(row);
    let tolerance = i128::from(request.tolerance_ns);
    if aligned(log_ns[after], offset) == row {
        return Pick::Linear {
            before: after,
            after,
        };
    }
    let within = row - aligned(log_ns[before], offset) <= tolerance
        && aligned(log_ns[after], offset) - row <= tolerance;
    if within {
        Pick::Linear { before, after }
    } else {
        Pick::Missing
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn request(method: Method, tolerance_ns: i64, offset_ns: i64) -> TopicRequest {
        TopicRequest {
            topic: "/t".into(),
            method,
            tolerance_ns,
            offset_ns,
        }
    }

    #[test]
    fn nearest_prefers_the_earlier_sample_on_a_tie() {
        let picks = plan(&request(Method::Nearest, 10, 0), &[0, 10], &[5]);
        assert_eq!(picks, vec![Pick::Nearest { sample: 0 }]);
    }

    #[test]
    fn nearest_is_missing_beyond_the_tolerance_and_present_on_the_edge() {
        let picks = plan(&request(Method::Nearest, 4, 0), &[0, 10], &[4, 5, 6]);
        assert_eq!(
            picks,
            vec![
                Pick::Nearest { sample: 0 },
                Pick::Missing,
                Pick::Nearest { sample: 1 }
            ]
        );
    }

    #[test]
    fn nearest_applies_the_offset() {
        let picks = plan(&request(Method::Nearest, 0, 3), &[0, 10], &[3, 13]);
        assert_eq!(
            picks,
            vec![Pick::Nearest { sample: 0 }, Pick::Nearest { sample: 1 }]
        );
    }

    #[test]
    fn linear_uses_an_exact_sample_alone_and_never_extrapolates() {
        let picks = plan(
            &request(Method::Linear, 0, 0),
            &[0, 10, 20],
            &[10, -5, 25, 5],
        );
        assert_eq!(
            picks,
            vec![
                Pick::Linear {
                    before: 1,
                    after: 1
                },
                Pick::Missing,
                Pick::Missing,
                Pick::Missing
            ]
        );
    }

    #[test]
    fn linear_needs_both_neighbours_within_the_tolerance() {
        let picks = plan(&request(Method::Linear, 6, 0), &[0, 10], &[4, 5]);
        assert_eq!(
            picks[1],
            Pick::Linear {
                before: 0,
                after: 1
            }
        );
        let tight = plan(&request(Method::Linear, 5, 0), &[0, 11], &[5]);
        assert_eq!(tight, vec![Pick::Missing]);
    }

    #[test]
    fn nearest_picks_the_first_of_equal_log_times() {
        let picks = plan(&request(Method::Nearest, 0, 0), &[5, 5, 5], &[5]);
        assert_eq!(picks, vec![Pick::Nearest { sample: 0 }]);
    }

    #[test]
    fn dropout_window_leaves_interior_rows_missing_for_nearest_and_linear() {
        let samples = [0, 10, 20, 100, 110];
        let rows = [10, 20, 40, 60, 80, 100];
        let nearest = plan(&request(Method::Nearest, 15, 0), &samples, &rows);
        assert_eq!(
            nearest,
            vec![
                Pick::Nearest { sample: 1 },
                Pick::Nearest { sample: 2 },
                Pick::Missing,
                Pick::Missing,
                Pick::Missing,
                Pick::Nearest { sample: 3 },
            ]
        );
        let linear = plan(&request(Method::Linear, 15, 0), &samples, &rows);
        assert_eq!(
            linear,
            vec![
                Pick::Linear {
                    before: 1,
                    after: 1
                },
                Pick::Linear {
                    before: 2,
                    after: 2
                },
                Pick::Missing,
                Pick::Missing,
                Pick::Missing,
                Pick::Linear {
                    before: 3,
                    after: 3
                },
            ]
        );
    }

    #[test]
    fn linear_applies_positive_and_negative_clock_offsets() {
        let positive = plan(&request(Method::Linear, 6, 5), &[0, 10], &[5, 10, 15]);
        assert_eq!(
            positive,
            vec![
                Pick::Linear {
                    before: 0,
                    after: 0
                },
                Pick::Linear {
                    before: 0,
                    after: 1
                },
                Pick::Linear {
                    before: 1,
                    after: 1
                },
            ]
        );
        let negative = plan(&request(Method::Linear, 6, -5), &[10, 20], &[5, 10, 15]);
        assert_eq!(
            negative,
            vec![
                Pick::Linear {
                    before: 0,
                    after: 0
                },
                Pick::Linear {
                    before: 0,
                    after: 1
                },
                Pick::Linear {
                    before: 1,
                    after: 1
                },
            ]
        );
    }

    #[test]
    fn extreme_i64_timestamps_with_offsets_do_not_overflow() {
        let near_max = plan(
            &request(Method::Nearest, 10, 50),
            &[i64::MAX - 20],
            &[i64::MAX],
        );
        assert_eq!(near_max, vec![Pick::Missing]);

        let near_min = plan(
            &request(Method::Nearest, 10, -50),
            &[i64::MIN + 20],
            &[i64::MIN],
        );
        assert_eq!(near_min, vec![Pick::Missing]);

        let exact_after_shift = plan(
            &request(Method::Linear, 5, -100),
            &[i64::MAX - 10, i64::MAX],
            &[i64::MAX - 105],
        );
        assert_eq!(
            exact_after_shift,
            vec![Pick::Linear {
                before: 0,
                after: 1
            }]
        );
    }

    #[test]
    fn empty_sample_stream_returns_all_missing() {
        assert_eq!(
            plan(&request(Method::Nearest, 100, 0), &[], &[0, 10]),
            vec![Pick::Missing, Pick::Missing]
        );
        assert_eq!(
            plan(&request(Method::Linear, 100, 0), &[], &[0, 10]),
            vec![Pick::Missing, Pick::Missing]
        );
    }

    fn brute_nearest(log_ns: &[i64], offset: i64, tolerance: i64, row: i64) -> Option<usize> {
        let distance =
            |s: usize| (i128::from(log_ns[s]) + i128::from(offset) - i128::from(row)).abs();
        let best = (0..log_ns.len()).min_by_key(|&s| (distance(s), log_ns[s], s))?;
        (distance(best) <= i128::from(tolerance)).then_some(best)
    }

    proptest! {
        #[test]
        fn nearest_matches_a_brute_force_search(
            mut logs in proptest::collection::vec(-1000i64..1000, 0..40),
            rows in proptest::collection::vec(-1200i64..1200, 1..20),
            offset in -50i64..50,
            tolerance in 0i64..60,
        ) {
            logs.sort_unstable();
            let picks = plan(&request(Method::Nearest, tolerance, offset), &logs, &rows);
            for (pick, row) in picks.iter().zip(&rows) {
                let expected = brute_nearest(&logs, offset, tolerance, *row);
                match (pick, expected) {
                    (Pick::Missing, None) => {}
                    (Pick::Nearest { sample }, Some(want)) => prop_assert_eq!(*sample, want),
                    other => prop_assert!(false, "{other:?}"),
                }
            }
        }

        #[test]
        fn linear_picks_bracket_the_row_within_tolerance(
            mut logs in proptest::collection::vec(-1000i64..1000, 0..40),
            rows in proptest::collection::vec(-1200i64..1200, 1..20),
            offset in -50i64..50,
            tolerance in 0i64..60,
        ) {
            logs.sort_unstable();
            let picks = plan(&request(Method::Linear, tolerance, offset), &logs, &rows);
            for (pick, row) in picks.iter().zip(&rows) {
                if let Pick::Linear { before, after } = pick {
                    let (low, high) = (logs[*before] + offset, logs[*after] + offset);
                    prop_assert!(low <= *row && *row <= high);
                    prop_assert!(row - low <= tolerance && high - row <= tolerance);
                }
            }
        }
    }
}
