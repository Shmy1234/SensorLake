import os
from pathlib import Path

import pytest
from harness import Query, Recording, Sensorlake, aligned_topic, window
from mcap.writer import Writer

pytestmark = pytest.mark.xfail(strict=True, reason="pending: index not implemented yet")


def camera_query(recording: Recording) -> Query:
    topic = aligned_topic(recording.truth, "/camera", "nearest", 50_000_000)
    return window(recording.truth, 5_000_000_000, 100_000_000, 10, [topic])


def write_unchunked(path: Path) -> None:
    with path.open("wb") as stream:
        writer = Writer(stream, use_chunking=False)
        writer.start()
        channel = writer.register_channel(topic="/camera", message_encoding="jpeg", schema_id=0)
        writer.add_message(channel, log_time=1, data=b"\xff\xd8\xff\xd9", publish_time=1)
        writer.finish()


def test_index_is_deterministic_and_small(
    cli: Sensorlake, short_recording: Recording, tmp_path: Path
) -> None:
    copy = short_recording.copy_to(tmp_path)
    copy.sidecar.unlink()
    cli.index(copy.path)
    assert copy.sidecar.read_bytes() == short_recording.sidecar.read_bytes()
    assert copy.sidecar.stat().st_size <= 0.05 * copy.path.stat().st_size
    assert copy.path.read_bytes() == short_recording.path.read_bytes()


def test_query_without_index_is_refused(
    cli: Sensorlake, short_recording: Recording, tmp_path: Path
) -> None:
    copy = short_recording.copy_to(tmp_path / "data")
    copy.sidecar.unlink()
    cli.query(copy.path, camera_query(copy), tmp_path / "out").assert_refused(3)
    assert not copy.sidecar.exists()


def test_stale_index_is_refused(
    cli: Sensorlake, short_recording: Recording, long_recording: Recording, tmp_path: Path
) -> None:
    copy = short_recording.copy_to(tmp_path / "data")
    os.utime(copy.path, (0, 0))
    assert cli.query(copy.path, camera_query(copy), tmp_path / "touched").table().num_rows == 10
    copy.path.write_bytes(long_recording.path.read_bytes())
    cli.query(copy.path, camera_query(copy), tmp_path / "replaced").assert_refused(3)


@pytest.mark.parametrize("kind", ["garbage", "unchunked"])
def test_unusable_recording_is_refused(cli: Sensorlake, tmp_path: Path, kind: str) -> None:
    path = tmp_path / "recording.mcap"
    if kind == "garbage":
        path.write_bytes(b"not a recording" * 100)
    else:
        write_unchunked(path)
    process = cli.run("index", str(path))
    assert process.returncode == 4, process.stderr
    assert process.stderr.strip()
    assert not path.with_name(path.name + ".slidx").exists()
