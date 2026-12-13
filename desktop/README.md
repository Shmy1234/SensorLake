# SensorLake Desktop (Tauri)

This Tauri 2 desktop application replaces the Tk inspector. It loads the SensorLake web UI alongside a local Rust engine panel that invokes the `sensorlake` CLI directly, plus device-code sign-in and one-click Push to Library. Nothing uploads automatically.

## Build from source

```sh
cargo build --release --locked -p sensorlake-cli
cd desktop
npm install
npm run build
```

Unsigned v0.2.0 installers trigger Windows SmartScreen and macOS Gatekeeper warnings. On Windows, choose More info and Run anyway.
