//! Caps Lock, Num Lock and Scroll Lock: a small watcher tells the island when one is switched,
//! so it can say so on the notch (and keep a little "A" there while Caps Lock is on).

use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, Serialize, PartialEq, Eq, Debug, Default)]
pub struct Locks {
    pub caps: bool,
    pub num: bool,
    pub scroll: bool,
}

#[cfg(windows)]
pub fn read() -> Locks {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VK_CAPITAL, VK_NUMLOCK, VK_SCROLL};
    // The low bit of GetKeyState is the key's toggle (its light).
    let on = |vk: u16| unsafe { GetKeyState(vk as i32) & 1 != 0 };
    Locks { caps: on(VK_CAPITAL.0), num: on(VK_NUMLOCK.0), scroll: on(VK_SCROLL.0) }
}
#[cfg(not(windows))]
pub fn read() -> Locks {
    Locks::default()
}

/// The state right now (for the page when it starts).
#[tauri::command]
pub fn lock_keys() -> Locks {
    read()
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last = read();
        loop {
            std::thread::sleep(Duration::from_millis(120));
            let now = read();
            if now != last {
                last = now;
                let _ = app.emit_to("main", "keys://locks", now);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    /// Presses Caps Lock twice (so it ends as it was) and checks a background thread sees it.
    /// `cargo test --lib caps_from_a_thread -- --ignored --nocapture`
    #[test]
    #[ignore]
    #[cfg(windows)]
    fn caps_from_a_thread() {
        use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_CAPITAL};
        let press = || unsafe {
            let k = |flags| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_CAPITAL, dwFlags: flags, ..Default::default() } } };
            SendInput(&[k(Default::default()), k(KEYEVENTF_KEYUP)], std::mem::size_of::<INPUT>() as i32);
        };
        let before = std::thread::spawn(super::read).join().unwrap();
        press();
        std::thread::sleep(std::time::Duration::from_millis(150));
        let during = std::thread::spawn(super::read).join().unwrap();
        press();
        std::thread::sleep(std::time::Duration::from_millis(150));
        let after = std::thread::spawn(super::read).join().unwrap();
        println!("before {before:?}\nduring {during:?}\nafter  {after:?}");
        assert_ne!(before.caps, during.caps, "a background thread sees Caps Lock change");
        assert_eq!(before.caps, after.caps);
    }
}
