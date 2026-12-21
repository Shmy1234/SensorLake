import json
import sys
from pathlib import Path

import pyarrow as pa


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def check(arrow: Path, report: Path, origin: int) -> pa.Table:
    table = pa.ipc.open_file(arrow).read_all()
    expected = [origin + 2_000_000_000 + step * 50_000_000 for step in range(10)]
    if table["t_ns"].to_pylist() != expected or not {"/imu", "/camera", "/lidar"} <= set(
        table.column_names
    ):
        raise ValueError("Wrong time grid or topics")
    result = read(report)
    io = result["io"]
    if not result["decoded_chunks"] or min(io["recording_bytes_read"], io["index_bytes_read"]) <= 0:
        raise ValueError("Missing I/O evidence")
    print(table.num_rows, result["decoded_chunks"], io)
    return table


def main(work: Path) -> None:
    runs = sorted(work.glob("sensorlake-desktop-*"))
    origin = read(runs[0] / "truth.json")["start_ns"]
    retry = check(work / "retry.arrow", work / "retry.json", origin)
    for run in runs:
        read(run / "inspect.json")
        if not check(run / "out.arrow", run / "report.json", origin).equals(retry):
            raise ValueError("Rebuilt output differs from panel")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
