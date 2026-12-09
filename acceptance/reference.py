import json
from pathlib import Path
from typing import Any

from harness import Query, row_times
from mcap.reader import make_reader

Sample = tuple[int, bytes]
Cell = dict[str, Any] | None


def read_topics(recording: Path) -> dict[str, list[Sample]]:
    topics: dict[str, list[Sample]] = {}
    with recording.open("rb") as stream:
        for _, channel, message in make_reader(stream).iter_messages():
            topics.setdefault(channel.topic, []).append((message.log_time, message.data))
    return topics


def nearest(samples: list[Sample], offset: int, tolerance: int, time: int) -> Cell:
    log_ns, data = min(samples, key=lambda s: (abs(s[0] + offset - time), s[0]))
    if abs(log_ns + offset - time) > tolerance:
        return None
    return {"log_ns": log_ns, "data": data}


def linear(samples: list[Sample], offset: int, tolerance: int, time: int) -> Cell:
    before = max((s for s in samples if s[0] + offset <= time), default=None)
    after = min((s for s in samples if s[0] + offset >= time), default=None)
    if before is None or after is None:
        return None
    start, end = before[0] + offset, after[0] + offset
    if time - start > tolerance or end - time > tolerance:
        return None
    weight = 0.0 if end == start else (time - start) / (end - start)
    low, high = json.loads(before[1]), json.loads(after[1])
    values = {name: float(low[name] + (high[name] - low[name]) * weight) for name in sorted(low)}
    return {"before_log_ns": before[0], "after_log_ns": after[0], **values}


METHODS = {"nearest": nearest, "linear": linear}


def expected_cells(topics: dict[str, list[Sample]], query: Query) -> dict[str, list[Cell]]:
    return {
        spec["topic"]: [
            METHODS[spec["method"]](
                topics[spec["topic"]], spec.get("offset_ns", 0), spec["tolerance_ns"], time
            )
            for time in row_times(query)
        ]
        for spec in query["topics"]
    }


def summarise(cells: list[Cell]) -> dict[str, Any]:
    used = [cell["log_ns"] for cell in cells if cell is not None and "log_ns" in cell]
    return {
        "present": sum(cell is not None for cell in cells),
        "missing": [row for row, cell in enumerate(cells) if cell is None],
        "reused": len(used) - len(set(used)),
    }
