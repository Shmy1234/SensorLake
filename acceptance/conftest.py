from pathlib import Path

import pytest
from harness import Recording, Sensorlake, build_binary


@pytest.fixture(scope="session")
def cli() -> Sensorlake:
    return Sensorlake(build_binary())


@pytest.fixture(scope="session")
def short_recording(cli: Sensorlake, tmp_path_factory: pytest.TempPathFactory) -> Recording:
    return indexed(cli, tmp_path_factory.mktemp("short"), seed=7, duration_s=20)


@pytest.fixture(scope="session")
def long_recording(cli: Sensorlake, tmp_path_factory: pytest.TempPathFactory) -> Recording:
    return indexed(cli, tmp_path_factory.mktemp("long"), seed=11, duration_s=60)


def indexed(cli: Sensorlake, directory: Path, seed: int, duration_s: int) -> Recording:
    recording = cli.generate(directory, seed=seed, duration_s=duration_s)
    cli.index(recording.path)
    return recording
