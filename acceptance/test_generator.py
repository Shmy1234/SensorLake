import json
import math
from pathlib import Path

import pytest
from harness import Recording, Sensorlake, Truth
from mcap.reader import make_reader
from mcap.records import Chunk
from mcap.stream_reader import StreamReader
from reference import read_topics

pytestmark = pytest.mark.xfail(strict=True, reason="pending: generator not implemented yet")

SECOND = 1_000_000_000
RATES_HZ = {"/camera": 15, "/imu": 100, "/lidar": 10}
ENCODINGS = {"/camera": "jpeg", "/imu": "json", "/lidar": "xyzi32le"}
CHANNELS = {"ax", "ay", "az", "gx", "gy", "gz"}


def true_times(truth: Truth, topic: str) -> list[int]:
    clock = truth["topics"][topic]
    start, end = truth["start_ns"], truth["start_ns"] + truth["duration_ns"]
    return [
        time
        for time in range(start, end, clock["period_ns"])
        if not any(low <= time < high for low, high in clock["dropouts_ns"])
    ]


def assert_clocks_and_dropouts(truth: Truth) -> None:
    skews = [truth["topics"][topic]["skew_ns"] for topic in RATES_HZ]
    assert len(set(skews)) == 3
    assert all(0 < abs(skew) <= 50_000_000 for skew in skews)
    assert abs(truth["topics"]["/imu"]["skew_ns"]) >= 20_000_000
    for topic, rate in RATES_HZ.items():
        clock = truth["topics"][topic]
        assert clock["period_ns"] == round(SECOND / rate)
        assert clock["dropouts_ns"]
        for low, high in clock["dropouts_ns"]:
            assert SECOND // 2 <= high - low <= SECOND
            assert low >= truth["start_ns"] + 2 * SECOND
            assert high <= truth["start_ns"] + truth["duration_ns"] - 2 * SECOND


def signal(truth: Truth, channel: str, time: int) -> float:
    wave = truth["imu"][channel]
    seconds = (time - truth["start_ns"]) / SECOND
    angle = 2 * math.pi * wave["frequency_hz"] * seconds + wave["phase_rad"]
    return float(wave["amplitude"] * math.sin(angle))


def test_recording_matches_its_ground_truth(short_recording: Recording) -> None:
    truth = short_recording.truth
    assert (truth["seed"], truth["duration_ns"]) == (7, 20 * SECOND)
    assert_clocks_and_dropouts(truth)
    with short_recording.path.open("rb") as stream:
        summary = make_reader(stream).get_summary()
        assert summary is not None
        encodings = {c.topic: c.message_encoding for c in summary.channels.values()}
    assert encodings == ENCODINGS
    topics = read_topics(short_recording.path)
    for topic in RATES_HZ:
        skew = truth["topics"][topic]["skew_ns"]
        assert [log_ns - skew for log_ns, _ in topics[topic]] == true_times(truth, topic)
    assert all(d.startswith(b"\xff\xd8") and d.endswith(b"\xff\xd9") for _, d in topics["/camera"])
    assert all(data and len(data) % 16 == 0 for _, data in topics["/lidar"])
    assert set(truth["imu"]) == CHANNELS
    for wave in truth["imu"].values():
        assert 0.5 <= wave["amplitude"] <= 2
        assert 0.5 <= wave["frequency_hz"] <= 2
    for log_ns, data in topics["/imu"]:
        time = log_ns - truth["topics"]["/imu"]["skew_ns"]
        values = json.loads(data)
        assert set(values) == CHANNELS
        for channel, value in values.items():
            assert value == pytest.approx(signal(truth, channel, time), abs=1e-9)


def test_recording_is_chunked_compressed_with_short_chunks(short_recording: Recording) -> None:
    with short_recording.path.open("rb") as stream:
        summary = make_reader(stream).get_summary()
    assert summary is not None
    assert len(summary.chunk_indexes) >= 20
    for chunk in summary.chunk_indexes:
        assert chunk.compression == "zstd"
        assert chunk.message_end_time - chunk.message_start_time <= SECOND
    with short_recording.path.open("rb") as stream:
        records = StreamReader(stream, emit_chunks=True).records
        assert all(r.uncompressed_crc != 0 for r in records if isinstance(r, Chunk))
    with short_recording.path.open("rb") as stream:
        messages = make_reader(stream).iter_messages(log_time_order=False)
        times = [message.log_time for _, _, message in messages]
    assert times == sorted(times)


def test_same_seed_is_byte_identical_and_seed_changes_content(
    cli: Sensorlake, tmp_path: Path
) -> None:
    runs = {}
    for name, seed in (("first", 5), ("again", 5), ("other", 6)):
        directory = tmp_path / name
        directory.mkdir()
        recording = cli.generate(directory, seed=seed, duration_s=10)
        truth = (directory / "truth.json").read_bytes()
        runs[name] = (recording.path.read_bytes(), truth)
    assert runs["first"] == runs["again"]
    assert runs["first"][0] != runs["other"][0]
