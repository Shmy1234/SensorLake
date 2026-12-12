import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import pyarrow as pa

TOPICS = ("/camera", "/imu", "/lidar")
PERIOD_NS = 50_000_000
COUNT = 10
TOLERANCE_NS = 40_000_000
NS_PER_MS = 1_000_000


class SensorlakeError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class Window:
    rows: list[tuple[str, ...]]
    report: dict[str, Any]


def binary() -> str:
    configured = os.environ.get("SENSORLAKE_BIN")
    if configured:
        return configured
    for name in ("sensorlake.exe", "sensorlake"):
        bundled = Path(__file__).resolve().parent / "bin" / name
        if bundled.is_file():
            return str(bundled)
    root = Path(__file__).resolve().parents[2] / "target"
    for profile in ("release", "debug"):
        for name in ("sensorlake.exe", "sensorlake"):
            candidate = root / profile / name
            if candidate.is_file():
                return str(candidate)
    found = shutil.which("sensorlake")
    if found is None:
        raise SensorlakeError("sensorlake binary not found; build it or set SENSORLAKE_BIN")
    return found


def cli() -> int:
    name = "sensorlake.exe" if sys.platform == "win32" else "sensorlake"
    bundled = Path(__file__).resolve().parent / "bin" / name
    return subprocess.run([str(bundled), *sys.argv[1:]], check=False).returncode


def run(*arguments: str) -> None:
    process = subprocess.run(
        [binary(), *arguments],
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        capture_output=True,
        text=True,
        check=False,
    )
    if process.returncode != 0:
        raise SensorlakeError(process.stderr.strip() or f"exit {process.returncode}")


def query(recording: Path, spec: dict[str, Any]) -> tuple[pa.Table, dict[str, Any]]:
    with TemporaryDirectory() as folder:
        work = Path(folder)
        (work / "spec.json").write_text(json.dumps(spec))
        run(
            "query",
            str(recording),
            "--spec",
            str(work / "spec.json"),
            "--out",
            str(work / "out.arrow"),
            "--report",
            str(work / "report.json"),
            "--include-chunks",
        )
        report = json.loads((work / "report.json").read_text())
        with pa.memory_map(str(work / "out.arrow")) as source:
            table = pa.ipc.open_file(source).read_all()
    return table, report


def residual(cell: dict[str, int] | None, row_ns: int, offset_ns: int) -> str:
    if cell is None:
        return "missing"
    delta = cell["log_ns"] + offset_ns - row_ns
    return f"{delta / NS_PER_MS:+.2f}"


class Recording:
    def __init__(self, path: Path, truth: Path | None = None) -> None:
        if not path.is_file():
            raise SensorlakeError(f"cannot open {path}")
        self.path = path
        self.size = path.stat().st_size
        try:
            data = json.loads(truth.read_text(encoding="utf8")) if truth else None
            self.origin_ns, self.duration_ns, self.offsets = self._layout(data)
        except (TypeError, ValueError, KeyError, OverflowError) as error:
            raise SensorlakeError(f"invalid truth file: {error}") from error
        if self.duration_ns < PERIOD_NS * COUNT:
            raise SensorlakeError("truth duration shorter than one window")

    def _layout(self, truth: dict[str, Any] | None) -> tuple[int, int, dict[str, int]]:
        if truth is None:
            raise SensorlakeError("a truth file is required to place the time origin")
        offsets = {name: -int(truth["topics"][name]["skew_ns"]) for name in TOPICS}
        return int(truth["start_ns"]), int(truth["duration_ns"]), offsets

    def seek(self, position_ms: int) -> Window:
        start_ns = position_ms * NS_PER_MS
        if start_ns < 0 or start_ns + PERIOD_NS * COUNT > self.duration_ns:
            raise ValueError(f"position {position_ms} ms is outside the recording")
        topics = [
            {
                "topic": name,
                "method": "nearest",
                "tolerance_ns": TOLERANCE_NS,
                "offset_ns": self.offsets[name],
            }
            for name in TOPICS
        ]
        spec = {
            "start_ns": self.origin_ns + start_ns,
            "period_ns": PERIOD_NS,
            "count": COUNT,
            "topics": topics,
        }
        table, report = query(self.path, spec)
        return Window(self._rows(table.to_pylist()), report)

    def _rows(self, table: list[dict[str, Any]]) -> list[tuple[str, ...]]:
        rows = []
        for record in table:
            row_ns = int(record["t_ns"])
            cells = [residual(record[name], row_ns, self.offsets[name]) for name in TOPICS]
            rows.append((f"{(row_ns - self.origin_ns) / NS_PER_MS:.0f}", *cells))
        return rows


def demo(folder: Path, seed: int = 7, duration_s: int = 60) -> Recording:
    recording = folder / "demo.mcap"
    truth = folder / "demo-truth.json"
    run(
        "generate",
        "--seed",
        str(seed),
        "--duration-s",
        str(duration_s),
        "--out",
        str(recording),
        "--truth",
        str(truth),
    )
    run("index", str(recording))
    return Recording(recording, truth)
