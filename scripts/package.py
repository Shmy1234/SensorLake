import json
import os
import shutil
import subprocess
import sys
import sysconfig
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
NAME = "sensorlake.exe" if sys.platform == "win32" else "sensorlake"
OUTPUT = ROOT / "artifacts" / "release"


def execute(*args: str, cwd: Path = ROOT) -> None:
    subprocess.run(args, cwd=cwd, check=True, timeout=1200)


def notices() -> str:
    cargo = shutil.which("cargo")
    rustc = shutil.which("rustc")
    if not cargo or not rustc:
        raise RuntimeError("Rust toolchain required")
    version = subprocess.check_output([rustc, "-vV"], text=True)
    host = version.split("host: ")[1].splitlines()[0]
    raw = subprocess.check_output(
        [cargo, "metadata", "--locked", "--format-version", "1", "--filter-platform", host],
        cwd=ROOT,
    )
    parts = ["Rust dependency notices (includes build and development dependencies)"]
    for crate in json.loads(raw)["packages"]:
        if not crate["source"]:
            continue
        name = crate["name"]
        parts.append(f"{name} {crate['version']} | {crate['license']} | {crate['repository']}")
        folder = Path(crate["manifest_path"]).parent
        files = sorted(
            p
            for p in folder.iterdir()
            if p.name.upper().startswith(("LICENSE", "NOTICE", "COPYING"))
        )
        if name in {"binrw", "binrw_derive", "mcap"}:
            files = [ROOT / "scripts" / "licenses" / (name.split("_")[0] + ".txt")]
        if not files and crate["license"] == "Apache-2.0":
            files = [ROOT / "LICENSE"]
        if not files:
            raise RuntimeError(f"missing license for {name}")
        for path in files:
            for document in sorted(path.rglob("*")) if path.is_dir() else [path]:
                if document.is_file():
                    parts.append(document.read_text(encoding="utf8"))
    return "\n\n".join(parts)


def package(folder: Path) -> Path:
    staging = folder / "staging"
    module = staging / "src" / "sensorlake"
    shutil.copytree(
        ROOT / "src" / "sensorlake", module, ignore=shutil.ignore_patterns("__pycache__", "bin")
    )
    for name in ("pyproject.toml", "setup.py", "README.md", "LICENSE"):
        shutil.copy2(ROOT / name, staging / name)
    with (staging / "pyproject.toml").open("a", encoding="utf8") as config:
        config.write('\n[project.scripts]\nsensorlake = "sensorlake.inspector:cli"\n')
    shutil.copy2(ROOT / "USAGE.md", module)
    (module / "THIRD_PARTY.txt").write_text(notices(), encoding="utf8")
    (module / "bin").mkdir()
    built = ROOT / "target" / "release" / NAME
    shutil.copy2(built, module / "bin" / NAME)
    execute(sys.executable, "-m", "pip", "wheel", str(staging), "--no-deps", "-w", str(folder))
    (wheel,) = folder.glob("*.whl")
    archive = folder / f"sensorlake-cli-{sysconfig.get_platform()}.zip"
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        for path in (built, ROOT / "LICENSE", module / "USAGE.md", module / "THIRD_PARTY.txt"):
            bundle.write(path, path.name)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for path in (wheel, archive):
        shutil.copy2(path, OUTPUT)
    return wheel


def smoke(folder: Path, wheel: Path) -> None:
    os.environ.pop("SENSORLAKE_BIN", None)
    os.environ.pop("PYTHONPATH", None)
    (archive,) = folder.glob("*.zip")
    with ZipFile(archive) as bundle:
        executable = Path(bundle.extract(NAME, folder))
    executable.chmod(0o755)
    execute(
        str(executable),
        "generate",
        "--seed",
        "7",
        "--duration-s",
        "10",
        "--out",
        "sample.mcap",
        "--truth",
        "truth.json",
        cwd=folder,
    )
    execute(str(executable), "index", "sample.mcap", cwd=folder)
    env = folder / "clean install"
    execute(sys.executable, "-m", "venv", str(env))
    scripts = env / ("Scripts" if sys.platform == "win32" else "bin")
    python = scripts / ("python.exe" if sys.platform == "win32" else "python")
    execute(str(python), "-m", "pip", "install", str(wheel), "pyarrow==26.0.1", cwd=folder)
    execute(str(scripts / NAME), "inspect", "sample.mcap", "--out", "inspection.json", cwd=folder)
    desktop = str(scripts / NAME.replace("sensorlake", "sensorlake-desktop"))
    try:
        execute(desktop, "--smoke-test", cwd=folder)
    except subprocess.CalledProcessError:
        subprocess.run(
            [
                str(python),
                "-c",
                "import sys; from sensorlake.app import main; sys.exit(main())",
                "--smoke-test",
            ],
            check=False,
            cwd=folder,
            timeout=1200,
        )
        raise


def main() -> None:
    cargo = shutil.which("cargo")
    if not cargo:
        raise RuntimeError("cargo required")
    execute(cargo, "build", "--release", "--locked", "-j1", "-p", "sensorlake-cli")
    with TemporaryDirectory() as folder:
        wheel = package(Path(folder))
        if "--smoke" in sys.argv:
            smoke(Path(folder), wheel)


if __name__ == "__main__":
    main()
