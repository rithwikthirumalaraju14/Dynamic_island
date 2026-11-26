//! Screen brightness (laptops): read and set through the active power plan, which Windows keeps in
//! step with the brightness keys and the slider. Changes are pushed as `brightness://changed`.
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
mod imp {
    use windows::core::GUID;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::System::Power::{GetSystemPowerStatus, PowerGetActiveScheme, PowerReadACValueIndex, PowerReadDCValueIndex, PowerSetActiveScheme, PowerWriteACValueIndex, PowerWriteDCValueIndex, SYSTEM_POWER_STATUS};
    use windows::Win32::System::SystemServices::{GUID_DEVICE_POWER_POLICY_VIDEO_BRIGHTNESS, GUID_VIDEO_SUBGROUP};

    fn on_battery() -> bool {
        let mut st = SYSTEM_POWER_STATUS::default();
        unsafe { GetSystemPowerStatus(&mut st).is_ok() && st.ACLineStatus == 0 }
    }

    fn with_scheme<T>(f: impl FnOnce(*const GUID) -> Option<T>) -> Option<T> {
        let mut scheme: *mut GUID = std::ptr::null_mut();
        unsafe {
            if PowerGetActiveScheme(None, &mut scheme).is_err() || scheme.is_null() {
                return None;
            }
            let out = f(scheme);
            let _ = LocalFree(Some(HLOCAL(scheme as _)));
            out
        }
    }

    /// 0–100, or None on desktops whose screens don't expose brightness.
    pub fn get() -> Option<u8> {
        with_scheme(|scheme| unsafe {
            let mut v = 0u32;
            let ok = if on_battery() {
                PowerReadDCValueIndex(None, Some(scheme), Some(&GUID_VIDEO_SUBGROUP), Some(&GUID_DEVICE_POWER_POLICY_VIDEO_BRIGHTNESS), &mut v) == 0
            } else {
                PowerReadACValueIndex(None, Some(scheme), Some(&GUID_VIDEO_SUBGROUP), Some(&GUID_DEVICE_POWER_POLICY_VIDEO_BRIGHTNESS), &mut v).is_ok()
            };
            ok.then_some(v.min(100) as u8)
        })
    }

    pub fn set(level: u8) -> bool {
        with_scheme(|scheme| unsafe {
            let v = level.min(100) as u32;
            let ok = if on_battery() {
                PowerWriteDCValueIndex(None, scheme, Some(&GUID_VIDEO_SUBGROUP), Some(&GUID_DEVICE_POWER_POLICY_VIDEO_BRIGHTNESS), v) == 0
            } else {
                PowerWriteACValueIndex(None, scheme, Some(&GUID_VIDEO_SUBGROUP), Some(&GUID_DEVICE_POWER_POLICY_VIDEO_BRIGHTNESS), v).is_ok()
            };
            // Re-applying the plan is what makes the screen change.
            Some(ok && PowerSetActiveScheme(None, Some(scheme)).is_ok())
        })
        .unwrap_or(false)
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn get() -> Option<u8> {
        None
    }
    pub fn set(_: u8) -> bool {
        false
    }
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last = imp::get();
        loop {
            // Quick while the island is in use; slow while it rests (nothing on the closed pill shows it).
            let resting = tauri::Manager::state::<crate::state::AppState>(&app).resting.load(std::sync::atomic::Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(if resting { 900 } else { 300 }));
            let now = imp::get();
            if now != last {
                last = now;
                if let Some(level) = now {
                    let _ = app.emit("brightness://changed", level);
                }
            }
        }
    });
}

#[tauri::command]
pub fn get_brightness() -> Option<u8> {
    imp::get()
}

#[tauri::command]
pub fn set_brightness(level: u8) -> bool {
    imp::set(level)
}
