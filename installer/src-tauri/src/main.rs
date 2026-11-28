#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(code) = codit_installer_lib::try_run_silent_update() {
        std::process::exit(code);
    }
    codit_installer_lib::run();
}
