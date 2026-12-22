# SensorLake portable desktop for Windows x64

This local build pairs the Tauri panel with the native query engine. The panel generates a simulated recording on each run. For an existing generated file and matching truth, use the separate Tk inspector in the Python wheel. Use the CLI for custom queries. The website is optional.

## Build and install

Use Windows PowerShell 5.1 at the repository root on Windows x64 with the pinned Rust toolchain, MSVC C++ build tools, Windows SDK and WebView2 Runtime. The first build needs Cargo dependencies. Once cached, both locked builds can run with Cargo offline. No Node, Python, server or account is required to run the portable app.

```powershell
.\desktop\package.ps1
Expand-Archive .\artifacts\SensorLake-portable.zip "$env:LOCALAPPDATA\SensorLake Local"
& "$env:LOCALAPPDATA\SensorLake Local\sensorlake-desktop.exe"
```

Use a fresh destination. Keep both executables together. This is an unsigned local build. Follow system security policy. If startup fails, check WebView2 and that extraction completed. A missing engine error names the expected path. Restore the matching executable from the archive. For development, SENSORLAKE_BIN must name an existing engine by absolute path, for example C:\Tools\SensorLake\sensorlake.exe. Empty, relative, drive-relative and root-relative overrides fail without falling back to the sibling. Clear an obsolete override and relaunch. The app does not search the current folder or PATH. A standalone Tauri build does not package the CLI.

Packaging writes an exclusive temporary file beside the ZIP. It checks the candidate on the same handle before moving it into place or atomically replacing a previous build. Use a local Windows volume that supports atomic replacement and keep inputs stable. If a build, read, validation or replacement fails, the previous ZIP may still be present. Close programs locking the inputs or ZIP and rerun the script. Only extract after a successful run. An interrupted process can leave a temporary file.

### Portable ZIP checks

The validator targets the Windows PowerShell 5.1 writer used by CI. It requires a single-volume classic ZIP with four contiguous Deflate entries and the central directory immediately after them. Both headers must contain the exact ASCII root name, ZIP 2.0 extraction version, zero flags, method 8 and matching timestamps, sizes and CRC-32. The only names are sensorlake.exe, sensorlake-desktop.exe, LICENSE and README.md. Encryption, descriptors, extra fields, comments and ZIP64 are unsupported.

The packager checks the decompressed length and CRC-32, compares the length and SHA-256 with the input and verifies every compressed byte against a fresh Deflate encoding of that input. This catches padding and truncation even if both sizes and the directory offset change together. The extra compression pass buffers one compressed entry at a time. Different encoders can produce valid ZIPs that fail these checks.

Run `.\desktop\package.test.ps1` in a fresh Windows PowerShell session. It mutates each entry before first publication and replacement, checks locks, preservation and cleanup in a path with spaces, then extracts a valid retry. After `.\desktop\package.ps1`, check the archive independently with Python and Windows tar. Check each exit code before proceeding.

```powershell
python -c "import sys, zipfile; sys.exit(zipfile.ZipFile('artifacts/SensorLake-portable.zip').testzip())"
tar.exe -xOf .\artifacts\SensorLake-portable.zip > $null
```

## Run offline

Leave Load UI and the account controls alone. Choose **Run local query** with seed 7, duration 30 s and start 2000 ms. Use whole numbers, 10 to 600 seconds and a start that leaves 500 ms. The panel generates MCAP and truth, indexes and inspects the recording, then queries ten rows 50 ms apart with nearest alignment, 40 ms tolerance and known clock corrections. It prints paths and the measured I/O report. Editing a field or starting another run clears the previous result.

Each attempt uses a new temporary directory. Copy the directory elsewhere to retain the data. Remove unwanted runs when done. To repeat the native query from a PowerShell session in the run directory, use fresh output names.

```powershell
$cli = "$env:LOCALAPPDATA\SensorLake Local\sensorlake.exe"
& $cli query recording.mcap --spec spec.json --out replay.arrow --report replay.json --include-chunks
Get-Content replay.json
```

Check $LASTEXITCODE before reading results. Exit 2 means fix the request. For exit 3 confirm the intended recording and matching timing metadata, then run `& $cli index recording.mcap` and repeat the query. This replaces the sidecar, leaving the recording untouched. Exit 4 indicates an unusable recording. Keep the original and investigate corruption. Failed queries may leave older files at reused output paths.

## Optional website account

Enter a trusted HTTPS origin, such as `https://example.test`, without a path, credentials, query or fragment. HTTP is available for local development on localhost, 127.0.0.1 and [::1]. Use the final destination directly. Account requests reject redirects. **Load UI** opens the selected website separately from the desktop session.

Choose **Get device code** and enter the displayed code in Settings on the named site. Use **Check approval** again if pending or if the check fails. An expired or missing code requires a fresh request. **Cancel**, **Sign out**, starting a replacement request or editing the address to a different or invalid origin clears desktop authorization immediately. Returning to the old address requires fresh approval. Case, surrounding spaces, default ports and trailing slashes normalize to the same origin. An intermediate invalid edit also disconnects.

A successful local run and approval enable **Push to Library**. This explicit action sends run metadata including the local path, inspection and query report. If the result is uncertain, check the Library before retrying. A rejected session requires sign-in again. Disconnecting discards local state and ignores late replies. It cannot retract a request already sent, revoke server credentials or clear website cookies. The panel keeps credentials in memory and trusts its bundled script.

Run `node --test desktop/panel.test.mjs` for mocked panel transitions and `cargo test --release --locked --features custom-protocol --manifest-path desktop/src-tauri/Cargo.toml` for native destination checks and a loopback redirect fixture. These checks use synthetic values without a hosted account or upload.

## Reproduce the Windows smoke

Run `node --test desktop/panel.test.mjs` for the separate callback test of input handling and retry state. CI runs that test and builds the Windows archive. The following GUI check runs locally.

With a graphical session and Python 3.11 with PyArrow on PATH, run `.\desktop\panel.ps1` after packaging. It extracts to a unique directory with spaces, removes the engine override and restricts PATH for the app. Windows UI Automation invokes the actual WebView2 button, checks missing-engine feedback and retries. The CLI test uses a mismatched sidecar on a copy and checks explicit recovery, malformed input and the recording hash. PyArrow compares all three outputs. The script prints the disposable working directory and leaves it for inspection. No installer, signing or website is involved.
