import hashlib
from io import BytesIO
from pathlib import Path
from typing import BinaryIO
from zipfile import ZipFile

from mcap.writer import CompressionType, Writer

SHA256 = "7c1a3838be678585570fa7fa675217ee626b3aa277bb187dde627418b5e95ed2"
ROWS = 5456


def verified_rows(data: bytes) -> list[str]:
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("unexpected UCI archive checksum")
    with ZipFile(BytesIO(data)) as archive:
        rows = archive.read("sensor_readings_24.data").decode("ascii").splitlines()
    if len(rows) != ROWS:
        raise ValueError("unexpected row count")
    return rows


def convert(rows: list[str], stream: BinaryIO) -> None:
    writer = Writer(stream, chunk_size=32768, compression=CompressionType.ZSTD)
    writer.start()
    sonar = writer.register_channel("/sonar", "text/csv", 0)
    motion = writer.register_channel("/motion", "text/plain", 0)
    for index, row in enumerate(rows):
        values, label = row.rsplit(",", 1)
        stamp = index * 1_000_000_000 // 9
        writer.add_message(sonar, stamp, values.encode(), stamp, index)
        writer.add_message(motion, stamp, label.encode(), stamp, index)
    writer.finish()


if __name__ == "__main__":
    readings = verified_rows(Path("artifacts/robot.zip").read_bytes())
    with Path("artifacts/robot.mcap").open("wb") as output:
        convert(readings, output)
