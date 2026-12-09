import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pyarrow as pa

ROOT = Path(__file__).resolve().parents[1]

Query = dict[str, Any]
Truth = dict[str, Any]


@dataclass(frozen=True)
class Recording:
    path: Path
    truth: Truth

    @property
    def sidecar(self) -> Path:
        return self.path.with_name(self.path.name + ".slidx")

    def copy_to(self, directory: Path) -> "Recording":
        directory.mkdir(parents=True, exist_ok=True)
        copied = Recording(directory / self.path.name, self.truth)
        shutil.copyfile(self.path, copied.path)
        if self.sidecar.exists():
            shutil.copyfile(self.sidecar, copied.sidecar)
        return copied


@dataclass(frozen=True)
class Outcome:
    process: subprocess.CompletedProcess[str]
    result_path: Path
    report_path: Path

    def table(self) -> Any:
        assert self.process.returncode == 0, self.process.stderr
        with pa.OSFile(str(self.result_path), "rb") as source:
            return pa.ipc.open_file(source).read_all()

    def report(self) -> dict[str, Any]:
        assert self.process.returncode == 0, self.process.stderr
        report: dict[str, Any] = json.loads(self.report_path.read_text(encoding="utf-8"))
        return report

    def assert_refused(self, code: int) -> None:
        assert self.process.returncode == code, self.process.stderr
        assert self.process.stderr.strip()
        assert not self.result_path.exists()
        assert not self.report_path.exists()


@dataclass(frozen=True)
class Sensorlake:
    binary: Path

    def run(self, *arguments: str) -> subprocess.CompletedProcess[str]:
        environment = {**os.environ, "APP_ENV": "test", "LOG_LEVEL": "info", "RANDOM_SEED": "1234"}
        return subprocess.run(
            [str(self.binary), *arguments],
            env=environment,
            capture_output=True,
            text=True,
            check=False,
            timeout=120,
        )

    def generate(self, directory: Path, seed: int, duration_s: int) -> Recording:
        recording, truth = directory / "recording.mcap", directory / "truth.json"
        process = self.run(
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
        assert process.returncode == 0, process.stderr
        return Recording(recording, json.loads(truth.read_text(encoding="utf-8")))

    def index(self, recording: Path) -> None:
        process = self.run("index", str(recording))
        assert process.returncode == 0, process.stderr

    def query(self, recording: Path, query: Query, directory: Path) -> Outcome:
        directory.mkdir(parents=True, exist_ok=True)
        spec = directory / "query.json"
        spec.write_text(json.dumps(query), encoding="utf-8")
        result, report = directory / "result.arrow", directory / "report.json"
        process = self.run(
            "query",
            str(recording),
            "--spec",
            str(spec),
            "--out",
            str(result),
            "--report",
            str(report),
        )
        return Outcome(process, result, report)


def build_binary() -> Path:
    if not (ROOT / "Cargo.toml").is_file():
        raise FileNotFoundError("no Cargo workspace yet")
    command = ["cargo", "build", "--release", "--locked", "--bin", "sensorlake"]
    build = subprocess.run(
        [*command, "--message-format=json"], cwd=ROOT, capture_output=True, text=True, check=True
    )
    for line in build.stdout.splitlines():
        message = json.loads(line)
        if message.get("executable") and message.get("target", {}).get("name") == "sensorlake":
            return Path(message["executable"])
    raise FileNotFoundError("the build produced no sensorlake binary")


def aligned_topic(truth: Truth, topic: str, method: str, tolerance_ns: int) -> Query:
    return {
        "topic": topic,
        "method": method,
        "tolerance_ns": tolerance_ns,
        "offset_ns": -truth["topics"][topic]["skew_ns"],
    }


def window(truth: Truth, after_ns: int, period_ns: int, count: int, topics: list[Query]) -> Query:
    return {
        "start_ns": truth["start_ns"] + after_ns,
        "period_ns": period_ns,
        "count": count,
        "topics": topics,
    }


def row_times(query: Query) -> list[int]:
    return [query["start_ns"] + row * query["period_ns"] for row in range(query["count"])]
