import tkinter as tk
from collections.abc import Iterator
from pathlib import Path

import pytest

from sensorlake import Recording, SensorlakeError, demo, query, residual
from sensorlake.app import Inspector

EPOCH = 1_700_000_000_000_000_000


@pytest.fixture(scope="module")
def recording(tmp_path_factory: pytest.TempPathFactory) -> Recording:
    return demo(tmp_path_factory.mktemp("demo"))


@pytest.fixture(scope="module")
def desktop() -> Iterator[tk.Tk]:
    root = tk.Tk()
    root.withdraw()
    yield root
    root.destroy()


@pytest.fixture
def inspector(desktop: tk.Tk) -> Iterator[Inspector]:
    app = Inspector(desktop)
    yield app
    app.workspace.cleanup()
    for child in desktop.winfo_children():
        child.destroy()


def test_residual_keeps_integer_precision() -> None:
    assert residual({"log_ns": EPOCH + 1_000_001}, EPOCH, -1) == "+1.00"
    assert residual(None, EPOCH, 0) == "missing"


def test_seek_into_camera_dropout_reads_selectively(recording: Recording) -> None:
    window = recording.seek(42200)
    assert len(window.rows) == 10
    assert window.rows[0][0] == "42200"
    assert window.rows[0][1] == "missing"
    assert "missing" not in window.rows[0][2:]
    assert window.report["io"]["recording_bytes_read"] < recording.size / 4
    assert 0 < len(window.report["decoded_chunks"]) < 4


def test_seek_outside_dropout_aligns_every_stream(recording: Recording) -> None:
    rows = recording.seek(1000).rows
    present = [cell for row in rows for cell in row[1:] if cell != "missing"]
    assert all(abs(float(cell)) <= 40 for cell in present)
    assert all(row[1] != "missing" and row[2] == "+0.00" for row in rows)
    assert [row[3] == "missing" for row in rows] == [False, True] * 5


@pytest.mark.parametrize("position", [-1, 59501])
def test_seek_out_of_range_is_rejected(recording: Recording, position: int) -> None:
    with pytest.raises(ValueError, match="outside"):
        recording.seek(position)


def test_missing_and_unindexed_inputs_fail(tmp_path: Path, recording: Recording) -> None:
    with pytest.raises(SensorlakeError):
        Recording(tmp_path / "absent.mcap")
    copy = tmp_path / "copy.mcap"
    copy.write_bytes(recording.path.read_bytes())
    truth = recording.path.with_name("demo-truth.json")
    with pytest.raises(SensorlakeError, match=r"(?i)index"):
        Recording(copy, truth).seek(0)


def test_desktop_window_shows_a_seek(recording: Recording, inspector: Inspector) -> None:
    inspector.load(lambda: recording)
    inspector.position.set(42200)
    inspector.seek()
    rows = [inspector.table.item(item)["values"] for item in inspector.table.get_children()]
    assert len(rows) == 10
    assert "decoded chunks [42]" in inspector.status.get()
    assert all(row[1] == "missing" for row in rows)
    inspector.position.set(45000)
    inspector.seek()
    items = inspector.table.get_children()
    assert len(items) == 10
    assert inspector.table.set(items[0], "t_ms") == "45000"
    assert inspector.table.set(items[0], "/camera") != "missing"
    assert "decoded chunks [45]" in inspector.status.get()
    inspector.position.set(59500)
    inspector.seek()
    assert inspector.table.set(inspector.table.get_children()[-1], "t_ms") == "59950"


def test_sdk_query_returns_arrow_and_report(recording: Recording) -> None:
    spec = {
        "start_ns": recording.origin_ns,
        "period_ns": 100_000_000,
        "count": 5,
        "topics": [{"topic": "/imu", "method": "nearest", "tolerance_ns": 5_000_000}],
    }
    table, report = query(recording.path, spec)
    assert table.num_rows == 5
    assert table.column_names == ["t_ns", "/imu"]
    assert report["decoded_chunks"] == [0]


def test_sdk_query_rejects_invalid_spec(recording: Recording) -> None:
    spec = {"start_ns": 0, "period_ns": 0, "count": 1, "topics": []}
    with pytest.raises(SensorlakeError):
        query(recording.path, spec)


def test_rejects_invalid_truth(recording: Recording, tmp_path: Path) -> None:
    truth = tmp_path / "bad.json"
    truth.write_text('{"topics":null}')
    with pytest.raises(SensorlakeError, match="truth"):
        Recording(recording.path, truth)


def test_failed_seek_clears_previous_rows(recording: Recording, inspector: Inspector) -> None:
    inspector.load(lambda: recording)
    assert len(inspector.table.get_children()) == 10
    inspector.position.set(59501)
    inspector.seek()
    assert not inspector.table.get_children()
    assert "outside" in inspector.status.get()


def test_open_recording_resets_seek(
    recording: Recording, monkeypatch: pytest.MonkeyPatch, inspector: Inspector
) -> None:
    inspector.position.set(42200)
    paths = iter([str(recording.path), str(recording.path.with_name("demo-truth.json"))])
    monkeypatch.setattr("sensorlake.app.filedialog.askopenfilename", lambda **_: next(paths))
    inspector.open()
    assert inspector.position.get() == 0
    assert int(inspector.slider.cget("to")) == 59500
    assert inspector.table.set(inspector.table.get_children()[0], "t_ms") == "0"
    assert "decoded chunks [0]" in inspector.status.get()


def test_window_opens_on_empty_state_then_shows_table(
    recording: Recording, inspector: Inspector
) -> None:
    assert "Generate demo (simulated)" in inspector.empty.cget("text")
    assert "Open recording" in inspector.empty.cget("text")
    assert inspector.table.winfo_manager() == ""
    assert inspector.root.minsize() == (760, 480)
    inspector.load(lambda: recording)
    assert inspector.empty.winfo_manager() == ""
    assert inspector.table.winfo_manager() == "pack"
