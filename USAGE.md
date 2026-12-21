# SensorLake desktop and CLI

For the Windows portable demo, see desktop/README.md in the source repository.
These instructions cover the separate Tk inspector and standalone CLI.

Install the matching platform wheel with CPython 3.11 and Tk in a fresh virtual environment.
Run python -m pip install path/to/wheel.whl using the actual filename. Pip installs PyArrow.
Activate the environment and run sensorlake-desktop. On Linux install python3-tk and use a graphical session.
Choose Generate demo (simulated). Seek to 42200 ms for the seeded camera dropout.
The table shows skew-corrected residuals. Missing means no sample within 40 ms.
The status line reports recording bytes and decoded chunks. Demo files are temporary.

For a persistent recording run these commands in a writable directory with the installed CLI
or the extracted executable (use ./sensorlake on Unix or .\sensorlake.exe on Windows).

    sensorlake generate --seed 7 --duration-s 60 --out demo.mcap --truth truth.json
    sensorlake index demo.mcap
    sensorlake inspect demo.mcap --out inspection.json
    sensorlake query --help

Keep the index beside the recording. Choose Open recording and select demo.mcap and truth.json.
The desktop expects the generator's camera, IMU and lidar topics and matching timing metadata.
The standalone CLI requires no Python. On Unix restore execute permission with chmod +x sensorlake
if the ZIP extractor stripped it. The CLI and wheel are unsigned.

SensorLake is distributed under Apache-2.0. See LICENSE and THIRD_PARTY.txt for Rust dependencies.
Python, Tk and PyArrow are installed separately and retain their own licenses.
