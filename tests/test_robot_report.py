import json
from pathlib import Path

from scripts.robot_report import milliseconds, table


def test_phase_medians_round_once_at_half_a_microsecond() -> None:
    assert milliseconds([1000400, 1000600]) == "1.001"
    assert milliseconds([1000400, 1000599]) == "1.000"


def test_published_tables_come_from_raw_observations() -> None:
    docs = Path("docs")
    assert table(docs / "data/robot.json") in (docs / "robot.md").read_text(encoding="utf-8")

    study = (docs / "dense.md").read_text(encoding="utf-8")
    for stage in ("before", "after", "matched"):
        assert table(docs / f"data/robot-{stage}.json") in study


def test_replays_keep_the_frozen_workload_and_integrity_settings() -> None:
    data = Path("docs/data")
    original = json.loads((data / "robot.json").read_text(encoding="utf-8"))
    for stage in ("replay", "before", "after", "matched"):
        report = json.loads((data / f"robot-{stage}.json").read_text(encoding="utf-8"))
        assert report["mcap_sha256"] == (
            "d3bc8e4dfe547a2c75425ca0b0ace5d226af3568759f0524e8cb975f456c213d"
        )
        validate = stage != "matched"
        assert report["chunk_crc"] == {"sensorlake": validate, "scan": validate, "mcap": False}
        assert len(report["build_ns"]) == 30
        assert report["sidecar_bytes"] == original["sidecar_bytes"]
        for window, frozen in zip(report["windows"], original["windows"], strict=True):
            for field in ("query", "topics", "io", "all_equal"):
                assert window[field] == frozen[field]
            assert [r["reader"] for r in window["runs"]] == [r["reader"] for r in frozen["runs"]]
