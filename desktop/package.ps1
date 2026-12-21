$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$manifest = Join-Path $PSScriptRoot "src-tauri\Cargo.toml"
cargo build --locked --release -j1 -p sensorlake-cli --manifest-path "$root\Cargo.toml" --target-dir "$root\target"
if ($LASTEXITCODE) { throw "CLI build failed" }
cargo build --locked --release --features custom-protocol --manifest-path $manifest --target-dir "$PSScriptRoot\src-tauri\target"
if ($LASTEXITCODE) { throw "Desktop build failed" }

$files = @(
    "$root\target\release\sensorlake.exe"
    "$PSScriptRoot\src-tauri\target\release\sensorlake-desktop.exe"
    "$root\LICENSE"
    "$PSScriptRoot\README.md"
)
New-Item -ItemType Directory -Force "$root\artifacts" | Out-Null
Compress-Archive -LiteralPath $files -DestinationPath "$root\artifacts\SensorLake-portable.zip" -Force
