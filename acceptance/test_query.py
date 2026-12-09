import math
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pyarrow as pa
import pytest
from harness import Query, Recording, Sensorlake, Truth, aligned_topic, row_times, window
from mcap.reader import make_reader
from reference import Cell, expected_cells, read_topics, summarise

pytestmark = pytest.mark.xfail(strict=True, reason="pending: query not implemented yet")

MS = 1_000_000
SECOND = 1_000_000_000


def training_window(truth: Truth) -> Query:
    topics = [
        aligned_topic(truth, "/camera", "nearest", 50 * MS),
        aligned_topic(truth, "/imu", "linear", 20 * MS),
        aligned_topic(truth, "/lidar", "nearest", 60 * MS),
    ]
    return window(truth, 5 * SECOND + 3 * MS, 100 * MS, 20, topics)


def tight_uncorrected(truth: Truth) -> Query:
    topics = [
        {"topic": "/camera", "method": "nearest", "tolerance_ns": 5 * MS},
        {"topic": "/imu", "method": "linear", "tolerance_ns": 5 * MS},
        {"topic": "/lidar", "method": "nearest", "tolerance_ns": 5 * MS},
    ]
    return window(truth, 1 * SECOND, 33 * MS, 200, topics)


def past_both_ends(truth: Truth) -> Query:
    topics = [
        {"topic": "/imu", "method": "nearest", "tolerance_ns": 100 * MS, "offset_ns": 7 * MS},
        {"topic": "/lidar", "method": "nearest", "tolerance_ns": 100 * MS, "offset_ns": -13 * MS},
    ]
    return window(truth, -1 * SECOND, 250 * MS, 90, topics)


def ties_and_tolerance_edge(truth: Truth) -> Query:
    topics = [aligned_topic(truth, "/imu", "nearest", 5 * MS)]
    return window(truth, 5 * SECOND + 5 * MS, 10 * MS, 50, topics)


def exact_hits(truth: Truth) -> Query:
    topics = [aligned_topic(truth, "/imu", "linear", 0)]
    return window(truth, 6 * SECOND, 5 * MS, 40, topics)


QUERIES: list[Callable[[Truth], Query]] = [
    training_window,
    tight_uncorrected,
    past_both_ends,
    ties_and_tolerance_edge,
    exact_hits,
]


def assert_cell(actual: Cell, expected: Cell) -> None:
    if expected is None:
        assert actual is None
        return
    assert actual is not None
    assert list(actual) == list(expected)
    for name, value in expected.items():
        if isinstance(value, float):
            assert actual[name] == pytest.approx(value, abs=1e-9)
        else:
            assert actual[name] == value


def assert_types(table: Any) -> None:
    assert table.schema.field("t_ns").type == pa.int64()
    for name in table.column_names[1:]:
        for field in table.schema.field(name).type:
            wanted = {"data": pa.binary()}.get(field.name)
            if wanted is None:
                wanted = pa.int64() if field.name.endswith("log_ns") else pa.float64()
            assert field.type == wanted


@pytest.mark.parametrize("build", QUERIES)
def test_result_matches_full_decode_reference(
    cli: Sensorlake,
    short_recording: Recording,
    tmp_path: Path,
    build: Callable[[Truth], Query],
) -> None:
    query = build(short_recording.truth)
    outcome = cli.query(short_recording.path, query, tmp_path)
    table, report = outcome.table(), outcome.report()
    expected = expected_cells(read_topics(short_recording.path), query)
    assert table.column_names == ["t_ns", *expected]
    assert table.column("t_ns").to_pylist() == row_times(query)
    assert_types(table)
    for topic, cells in expected.items():
        for actual, wanted in zip(table.column(topic).to_pylist(), cells, strict=True):
            assert_cell(actual, wanted)
    assert report["rows"] == query["count"]
    assert report["topics"] == {topic: summarise(cells) for topic, cells in expected.items()}


@pytest.mark.parametrize(
    "case",
    [("/camera", "nearest", 50 * MS), ("/imu", "linear", 20 * MS), ("/lidar", "nearest", 50 * MS)],
)
def test_dropout_is_reported_not_filled(
    cli: Sensorlake, short_recording: Recording, tmp_path: Path, case: tuple[str, str, int]
) -> None:
    topic, method, tolerance = case
    truth = short_recording.truth
    clock = truth["topics"][topic]
    low, high = clock["dropouts_ns"][0]
    after = low - truth["start_ns"] - 300 * MS
    count = (high - low + 600 * MS) // (20 * MS)
    query = window(truth, after, 20 * MS, count, [aligned_topic(truth, topic, method, tolerance)])
    outcome = cli.query(short_recording.path, query, tmp_path)
    cells = outcome.table().column(topic).to_pylist()
    missing = outcome.report()["topics"][topic]["missing"]
    times = row_times(query)
    inside = [r for r, t in enumerate(times) if low + tolerance <= t < high - tolerance]
    margin = clock["period_ns"]
    outside = [
        r
        for r, t in enumerate(times)
        if not any(a - margin <= t < b + margin for a, b in clock["dropouts_ns"])
    ]
    assert inside
    assert outside
    assert all(cells[row] is None and row in missing for row in inside)
    assert all(cells[row] is not None and row not in missing for row in outside)


def worst_errors(table: Any, truth: Truth) -> dict[str, float]:
    worst = dict.fromkeys(truth["imu"], 0.0)
    rows = zip(table.column("t_ns").to_pylist(), table.column("/imu").to_pylist(), strict=True)
    for time, cell in rows:
        if cell is None:
            continue
        seconds = (time - truth["start_ns"]) / SECOND
        for channel, wave in truth["imu"].items():
            angle = 2 * math.pi * wave["frequency_hz"] * seconds + wave["phase_rad"]
            error = abs(cell[channel] - wave["amplitude"] * math.sin(angle))
            worst[channel] = max(worst[channel], error)
    return worst


def test_offset_correction_removes_skew_error(
    cli: Sensorlake, short_recording: Recording, tmp_path: Path
) -> None:
    truth = short_recording.truth
    topic = aligned_topic(truth, "/imu", "linear", 20 * MS)
    query = window(truth, 4 * SECOND, 7 * MS, 500, [topic])
    corrected = cli.query(short_recording.path, query, tmp_path / "corrected").table()
    for channel, error in worst_errors(corrected, truth).items():
        wave = truth["imu"][channel]
        bound = wave["amplitude"] * (2 * math.pi * wave["frequency_hz"] * 0.01) ** 2 / 8
        assert error <= bound + 1e-9
    query["topics"][0]["offset_ns"] = 0
    skewed = cli.query(short_recording.path, query, tmp_path / "skewed").table()
    assert max(worst_errors(skewed, truth).values()) > 0.01


def quiet_offset(truth: Truth, topic: str, length: int) -> int:
    for after in range(2 * SECOND, truth["duration_ns"] - length, 100 * MS):
        start = truth["start_ns"] + after
        dropouts = truth["topics"][topic]["dropouts_ns"]
        if all(high < start - SECOND or low > start + length + SECOND for low, high in dropouts):
            return after
    raise AssertionError("no window without dropouts")


def test_faster_grid_reuses_frames_and_counts_them(
    cli: Sensorlake, short_recording: Recording, tmp_path: Path
) -> None:
    truth = short_recording.truth
    topic = aligned_topic(truth, "/camera", "nearest", 50 * MS)
    query = window(truth, quiet_offset(truth, "/camera", SECOND), 10 * MS, 100, [topic])
    outcome = cli.query(short_recording.path, query, tmp_path)
    used = [cell["log_ns"] for cell in outcome.table().column("/camera").to_pylist()]
    summary = outcome.report()["topics"]["/camera"]
    assert summary["present"] == 100
    assert len(set(used)) <= 17
    assert summary["reused"] == 100 - len(set(used))


def chunk_indexes(recording: Path) -> list[Any]:
    with recording.open("rb") as stream:
        summary = make_reader(stream).get_summary()
    assert summary is not None
    return list(summary.chunk_indexes)


def damage(recording: Path, chunks: list[Any]) -> None:
    data = bytearray(recording.read_bytes())
    for chunk in chunks:
        start = chunk.chunk_start_offset + chunk.chunk_length // 2
        end = chunk.chunk_start_offset + chunk.chunk_length
        data[start:end] = b"\xa5" * (end - start)
    recording.write_bytes(bytes(data))


def test_chunks_away_from_the_window_are_not_read(
    cli: Sensorlake, long_recording: Recording, tmp_path: Path
) -> None:
    query = window(
        long_recording.truth,
        30 * SECOND,
        100 * MS,
        20,
        training_window(long_recording.truth)["topics"],
    )
    intact = cli.query(long_recording.path, query, tmp_path / "intact")
    copy = long_recording.copy_to(tmp_path / "data")
    first, last = row_times(query)[0] - 2 * SECOND, row_times(query)[-1] + 2 * SECOND
    away = [
        c
        for c in chunk_indexes(copy.path)
        if c.message_end_time < first or c.message_start_time > last
    ]
    assert len(away) > 20
    damage(copy.path, away)
    damaged = cli.query(copy.path, query, tmp_path / "damaged")
    assert damaged.table().equals(intact.table())
    assert damaged.report() == intact.report()


def test_corrupt_chunk_in_the_window_is_refused(
    cli: Sensorlake, long_recording: Recording, tmp_path: Path
) -> None:
    truth = long_recording.truth
    topic = aligned_topic(truth, "/camera", "nearest", 50 * MS)
    query = window(truth, 30 * SECOND, 100 * MS, 20, [topic])
    copy = long_recording.copy_to(tmp_path / "data")
    middle = row_times(query)[10]
    hit = [
        c for c in chunk_indexes(copy.path) if c.message_start_time <= middle <= c.message_end_time
    ]
    assert hit
    damage(copy.path, hit)
    cli.query(copy.path, query, tmp_path / "out").assert_refused(4)


def test_short_window_reads_a_small_fraction(
    cli: Sensorlake, long_recording: Recording, tmp_path: Path
) -> None:
    truth = long_recording.truth
    query = window(truth, 30 * SECOND, 100 * MS, 20, training_window(truth)["topics"])
    io = cli.query(long_recording.path, query, tmp_path).report()["io"]
    uncompressed = sum(c.uncompressed_size for c in chunk_indexes(long_recording.path))
    total = sum(len(samples) for samples in read_topics(long_recording.path).values())
    assert 0 < io["recording_bytes_read"] <= 0.15 * long_recording.path.stat().st_size
    assert 0 < io["index_bytes_read"] <= long_recording.sidecar.stat().st_size
    assert 0 < io["bytes_decompressed"] <= 0.15 * uncompressed
    assert 0 < io["messages_decoded"] <= total // 5
    assert 0 < io["payload_bytes_decoded"] <= io["bytes_decompressed"]


GOOD_TOPIC = {"topic": "/camera", "method": "nearest", "tolerance_ns": 50 * MS}


@pytest.mark.parametrize(
    "change",
    [
        {"topics": []},
        {"topics": [{**GOOD_TOPIC, "topic": "/absent"}]},
        {"topics": [{**GOOD_TOPIC, "method": "cubic"}]},
        {"topics": [{**GOOD_TOPIC, "method": "linear"}]},
        {"topics": [{**GOOD_TOPIC, "tolerance_ns": -1}]},
        {"period_ns": 0},
        {"count": 0},
        {"count": 100_001},
    ],
)
def test_invalid_query_is_refused(
    cli: Sensorlake, short_recording: Recording, tmp_path: Path, change: dict[str, Any]
) -> None:
    query = window(short_recording.truth, 5 * SECOND, 100 * MS, 10, [GOOD_TOPIC])
    cli.query(short_recording.path, {**query, **change}, tmp_path).assert_refused(2)
