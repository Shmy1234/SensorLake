from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import pyarrow as pa

from sensorlake.inspector import run as run_cli

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "site" / "data" / "runs"
BENCH_SRC = ROOT / "docs" / "data" / "bench.json"
TOPICS = ("/camera", "/imu", "/lidar")
NS_PER_MS = 1_000_000

GRID = (
    {
        "id": "rec-seed-7-60s",
        "label": "Warehouse corridor (seed 7, 60 s)",
        "seed": 7,
        "duration_s": 60,
        "windows_ms": [2000, 12000, 24000, 36000, 48000],
    },
    {
        "id": "rec-seed-11-30s",
        "label": "Loading bay turn (seed 11, 30 s)",
        "seed": 11,
        "duration_s": 30,
        "windows_ms": [1500, 6500, 12500, 18500, 24500],
    },
    {
        "id": "rec-seed-19-45s",
        "label": "Dock approach (seed 19, 45 s)",
        "seed": 19,
        "duration_s": 45,
        "windows_ms": [3000, 11000, 21000, 31000, 39000],
    },
    {
        "id": "rec-seed-42-20s",
        "label": "Short calibration pass (seed 42, 20 s)",
        "seed": 42,
        "duration_s": 20,
        "windows_ms": [1000, 4500, 8500, 12500, 16500],
    },
)

QUERY_PRESETS = (
    {
        "slug": "short-20hz-corrected",
        "label": "0.5 s at 20 Hz (offset corrected)",
        "period_ns": 50_000_000,
        "count": 10,
        "tolerance_ns": 40_000_000,
        "corrected": True,
    },
    {
        "slug": "short-20hz-raw",
        "label": "0.5 s at 20 Hz (uncorrected clocks)",
        "period_ns": 50_000_000,
        "count": 10,
        "tolerance_ns": 40_000_000,
        "corrected": False,
    },
    {
        "slug": "medium-10hz-corrected",
        "label": "2.0 s at 10 Hz (offset corrected)",
        "period_ns": 100_000_000,
        "count": 20,
        "tolerance_ns": 40_000_000,
        "corrected": True,
    },
)


@dataclass(frozen=True, slots=True)
class QueryContext:
    work: Path
    mcap: Path
    origin_ns: int
    offsets: dict[str, int]


@dataclass(frozen=True, slots=True)
class QueryWindow:
    start_ms: int
    period_ns: int
    count: int
    tolerance_ns: int
    corrected: bool


def compute_residual(cell: dict[str, int] | None, row_ns: int, offset_ns: int) -> float | None:
    if cell is None:
        return None
    return round((int(cell["log_ns"]) + offset_ns - row_ns) / NS_PER_MS, 3)


def execute_query(ctx: QueryContext, win: QueryWindow) -> dict[str, Any]:
    active_offsets = ctx.offsets if win.corrected else dict.fromkeys(TOPICS, 0)
    spec = {
        "start_ns": ctx.origin_ns + win.start_ms * NS_PER_MS,
        "period_ns": win.period_ns,
        "count": win.count,
        "topics": [
            {
                "topic": topic,
                "method": "nearest",
                "tolerance_ns": win.tolerance_ns,
                "offset_ns": active_offsets[topic],
            }
            for topic in TOPICS
        ],
    }
    spec_path = ctx.work / "spec.json"
    out_path = ctx.work / "out.arrow"
    report_path = ctx.work / "report.json"
    spec_path.write_text(json.dumps(spec), encoding="utf-8")
    run_cli(
        "query",
        str(ctx.mcap),
        "--spec",
        str(spec_path),
        "--out",
        str(out_path),
        "--report",
        str(report_path),
        "--include-chunks",
    )
    report = json.loads(report_path.read_text(encoding="utf-8"))
    table = pa.ipc.open_file(pa.BufferReader(out_path.read_bytes())).read_all().to_pylist()
    rows = []
    missing_counts = dict.fromkeys(TOPICS, 0)
    for record in table:
        row_ns = int(record["t_ns"])
        entry: dict[str, Any] = {"t_ms": round((row_ns - ctx.origin_ns) / NS_PER_MS, 1)}
        for topic in TOPICS:
            val = compute_residual(record[topic], row_ns, active_offsets[topic])
            entry[topic] = val
            if val is None:
                missing_counts[topic] += 1
        rows.append(entry)
    return {
        "start_ms": win.start_ms,
        "period_ms": round(win.period_ns / NS_PER_MS, 1),
        "count": win.count,
        "tolerance_ms": round(win.tolerance_ns / NS_PER_MS, 1),
        "offset_corrected": win.corrected,
        "spec": spec,
        "report": report,
        "missing_counts": missing_counts,
        "rows": rows,
    }


def build_recording(
    work: Path, item: dict[str, Any]
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    mcap = work / f"{item['id']}.mcap"
    truth_path = work / f"{item['id']}-truth.json"
    inspect_path = work / f"{item['id']}-inspect.json"

    run_cli(
        "generate",
        "--seed",
        str(item["seed"]),
        "--duration-s",
        str(item["duration_s"]),
        "--out",
        str(mcap),
        "--truth",
        str(truth_path),
    )
    run_cli("index", str(mcap))
    run_cli("inspect", str(mcap), "--truth", str(truth_path), "--out", str(inspect_path))

    truth = json.loads(truth_path.read_text(encoding="utf-8"))
    inspected = json.loads(inspect_path.read_text(encoding="utf-8"))
    origin_ns = int(truth["start_ns"])
    offsets = {t: -int(truth["topics"][t]["skew_ns"]) for t in TOPICS}
    ctx = QueryContext(work=work, mcap=mcap, origin_ns=origin_ns, offsets=offsets)

    replay_windows = [
        execute_query(
            ctx,
            QueryWindow(
                start_ms=pos_ms,
                period_ns=50_000_000,
                count=10,
                tolerance_ns=40_000_000,
                corrected=True,
            ),
        )
        for pos_ms in item["windows_ms"]
    ]

    query_runs = []
    for preset in QUERY_PRESETS:
        qres = execute_query(
            ctx,
            QueryWindow(
                start_ms=item["windows_ms"][1],
                period_ns=preset["period_ns"],
                count=preset["count"],
                tolerance_ns=preset["tolerance_ns"],
                corrected=preset["corrected"],
            ),
        )
        query_runs.append({"preset": preset["slug"], "label": preset["label"], **qres})

    rec_bytes = mcap.stat().st_size
    sidecar_path = mcap.with_suffix(".mcap.slidx")
    sidecar_bytes = (
        sidecar_path.stat().st_size if sidecar_path.is_file() else inspected.get("index_bytes", 0)
    )
    record = {
        "id": item["id"],
        "label": item["label"],
        "seed": item["seed"],
        "duration_s": item["duration_s"],
        "recording_bytes": rec_bytes,
        "sidecar_bytes": sidecar_bytes,
        "origin_ns": origin_ns,
        "offsets_ns": offsets,
        "skews_ms": {t: round(int(truth["topics"][t]["skew_ns"]) / NS_PER_MS, 3) for t in TOPICS},
        "inspect": inspected,
        "replay_windows": replay_windows,
        "query_runs": query_runs,
    }

    first_win = replay_windows[0]
    size_mib = round(rec_bytes / 1048576, 2)
    catalog_entries: list[dict[str, Any]] = [
        {
            "id": item["id"],
            "kind": "recording",
            "feature": "recordings",
            "title": item["label"],
            "subtitle": f"{item['duration_s']} s simulated MCAP, {size_mib} MiB",
            "seed": item["seed"],
            "duration_s": item["duration_s"],
            "recording_bytes": rec_bytes,
            "sidecar_bytes": sidecar_bytes,
            "chunks_total": len(inspected.get("chunks", [])),
            "sample_chunks_decoded": len(first_win["report"].get("decoded_chunks", [])),
            "sample_decompressed_bytes": first_win["report"]
            .get("io", {})
            .get("bytes_decompressed", 0),
            "camera_missing_total": sum(w["missing_counts"]["/camera"] for w in replay_windows),
        }
    ]
    for qr in query_runs:
        io_data = qr["report"].get("io", {})
        catalog_entries.append(
            {
                "id": f"query-{item['seed']}-{qr['preset']}",
                "kind": "query",
                "feature": "query-lab",
                "recording_id": item["id"],
                "title": f"Seed {item['seed']} - {qr['label']}",
                "subtitle": f"Start {qr['start_ms']} ms, {qr['count']} rows",
                "seed": item["seed"],
                "offset_corrected": qr["offset_corrected"],
                "decompressed_bytes": io_data.get("bytes_decompressed", 0),
                "messages_decoded": io_data.get("messages_decoded", 0),
            }
        )
    return record, catalog_entries


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    recordings: list[dict[str, Any]] = []
    catalog: list[dict[str, Any]] = []

    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        for item in GRID:
            record, entries = build_recording(work, item)
            recordings.append(record)
            catalog.extend(entries)

    bench = json.loads(BENCH_SRC.read_text(encoding="utf-8"))
    catalog.append(
        {
            "id": "bench-seed-7-60s",
            "kind": "benchmark",
            "feature": "benchmarks",
            "recording_id": "rec-seed-7-60s",
            "title": "Seed 7 benchmark suite (60 s, 30 repeats)",
            "subtitle": "Indexed selective decode vs full-scan baseline",
            "cases_count": len(bench.get("cases", [])),
        }
    )

    (OUT_DIR / "recordings.json").write_text(
        json.dumps(recordings, indent=2) + "\n", encoding="utf-8"
    )
    (OUT_DIR / "benchmarks.json").write_text(json.dumps(bench, indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "index.json").write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
