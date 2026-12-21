mod commands;

pub use commands::*;

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::run_local_demo,
            commands::request_device_code,
            commands::poll_device_code,
            commands::push_to_library
        ])
        .run(tauri::generate_context!())
        .expect("error while running SensorLake Desktop");
}
