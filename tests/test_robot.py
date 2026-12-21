from io import BytesIO

import pytest
from mcap.reader import make_reader

from scripts.robot import convert, verified_rows


def test_rejects_changed_archive_before_unpacking() -> None:
    with pytest.raises(ValueError, match="checksum"):
        verified_rows(b"untrusted")


def test_real_values_and_nominal_clock_survive_conversion() -> None:
    stream = BytesIO()
    row = ",".join(["0.438"] * 24 + ["Move-Forward"])
    convert([row] * 10, stream)
    stream.seek(0)
    reader = make_reader(stream)
    summary = reader.get_summary()
    assert summary
    assert summary.chunk_indexes
    messages = [item for item in reader.iter_messages() if item[2].log_time >= 1_000_000_000]
    assert [(c.topic, m.data) for _, c, m in messages] == [
        ("/sonar", row.rsplit(",", 1)[0].encode()),
        ("/motion", b"Move-Forward"),
    ]
