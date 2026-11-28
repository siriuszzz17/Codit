mod detector;
mod dialog;
mod installer;
mod models;
mod shortcut;

use models::InstallerRuntimeState;
use std::sync::atomic::Ordering;
use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(InstallerRuntimeState::default())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<InstallerRuntimeState>();
                if state.is_installing.load(Ordering::SeqCst) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            detector::check_dependencies,
            dialog::get_default_install_dir,
            dialog::select_install_dir,
            installer::run_installation,
            shortcut::finish_installation,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Codit installer");
}
