import json
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from statistics import median

PHASES = ("index_ns", "decode_ns", "align_ns", "arrow_ns", "report_drop_ns")
READERS = ("sensorlake", "mcap", "scan")


def milliseconds(samples: list[int]) -> str:
    value = median(Decimal(ns) for ns in samples) / Decimal(1_000_000)
    return str(value.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP))


def table(path: Path) -> str:
    report = json.loads(path.read_text(encoding="utf-8"))
    lines = [
        "| Window | Reader | Total ms | Setup/index ms | Read/decode ms | Align ms | Arrow ms | "
        "Report/cleanup ms |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for window in report["windows"]:
        spec = window["query"]
        duration = spec["period_ns"] * spec["count"] / 1e9
        for reader in READERS:
            runs = [run for run in window["runs"] if run["reader"] == reader]
            for run in runs:
                if sum(run[key] for key in PHASES) != run["total_ns"]:
                    raise ValueError("phase durations do not cover the query")
            cells = [milliseconds([r[key] for r in runs]) for key in ("total_ns", *PHASES)]
            lines.append(f"| {duration:g} s | {reader} | " + " | ".join(cells) + " |")
    return "\n".join(lines)


if __name__ == "__main__":
    sys.stdout.write(table(Path(sys.argv[1])) + "\n")
