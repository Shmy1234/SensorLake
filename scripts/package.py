import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
NAME = "sensorlake.exe" if sys.platform == "win32" else "sensorlake"
SOURCES = ("pyproject.toml", "setup.py", "README.md")


def stage(folder: Path, built: Path) -> Path:
    staging = folder / "staging"
    shutil.copytree(
        ROOT / "src", staging / "src", ignore=shutil.ignore_patterns("*.egg-info", "__pycache__")
    )
    for name in SOURCES:
        shutil.copy2(ROOT / name, staging / name)
    bundle = staging / "src" / "sensorlake" / "bin"
    bundle.mkdir(exist_ok=True)
    shutil.copy2(built, bundle / NAME)
    return staging


def main() -> int:
    built = ROOT / "target" / "release" / NAME
    if not built.is_file():
        print(f"missing {built}; run cargo build --release --locked -p sensorlake-cli")
        return 1
    output = ROOT / "dist"
    with TemporaryDirectory() as folder:
        staging = stage(Path(folder), built)
        command = [sys.executable, "-m", "pip", "wheel", str(staging), "--no-deps", "-w", output]
        return subprocess.run([str(part) for part in command], check=False).returncode


if __name__ == "__main__":
    sys.exit(main())
