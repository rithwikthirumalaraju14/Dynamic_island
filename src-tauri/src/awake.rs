//! Keep awake: stops Windows from sleeping (and, if asked, from turning the screen off) while
//! it's on. Windows ties the request to the thread that makes it, so one small thread holds it
//! for the app's whole life and takes new modes over a channel.

use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};

/// 0 = off, 1 = the PC stays awake, 2 = the PC and the screen stay awake.
static TX: OnceLock<Mutex<Sender<u8>>> = OnceLock::new();

fn sender() -> &'static Mutex<Sender<u8>> {
    TX.get_or_init(|| {
        let (tx, rx) = channel::<u8>();
        std::thread::spawn(move || {
            // Blocks until the mode changes; ends (and Windows drops the request) with the app.
            while let Ok(mode) = rx.recv() {
                apply(mode);
            }
        });
        Mutex::new(tx)
    })
}

#[cfg(windows)]
fn apply(mode: u8) {
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
    let flags = match mode {
        0 => ES_CONTINUOUS,
        1 => ES_CONTINUOUS | ES_SYSTEM_REQUIRED,
        _ => ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED,
    };
    unsafe {
        SetThreadExecutionState(flags);
    }
}

#[cfg(not(windows))]
fn apply(_mode: u8) {}

#[tauri::command]
pub fn set_keep_awake(mode: u8) {
    let _ = sender().lock().unwrap().send(mode.min(2));
}
