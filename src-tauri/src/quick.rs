//! Little everyday system actions for the quick bar: mute the microphone, lock the PC, show the
//! desktop, the emoji panel, a screen snip, the calculator.

#[cfg(windows)]
mod imp {
    use windows::core::Result;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{eCapture, eCommunications, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_LWIN, VK_OEM_PERIOD};

    /// The microphone calls use (the default "communications" input).
    pub fn mic() -> Result<IAudioEndpointVolume> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            en.GetDefaultAudioEndpoint(eCapture, eCommunications)?.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
        }
    }

    /// Press Win + `key` (as if typed), e.g. Win+D, Win+period.
    pub fn win_plus(key: VIRTUAL_KEY) {
        let k = |vk: VIRTUAL_KEY, up: bool| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() }, ..Default::default() } } };
        unsafe {
            SendInput(&[k(VK_LWIN, false), k(key, false), k(key, true), k(VK_LWIN, true)], std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub const D: VIRTUAL_KEY = VIRTUAL_KEY(0x44);
    pub const PERIOD: VIRTUAL_KEY = VK_OEM_PERIOD;
}

/// Is the microphone muted?
#[tauri::command(async)]
pub fn mic_muted() -> bool {
    #[cfg(windows)]
    unsafe {
        return imp::mic().and_then(|m| m.GetMute()).map(|b| b.as_bool()).unwrap_or(false);
    }
    #[cfg(not(windows))]
    false
}

/// Mute or unmute the microphone; returns whether it's muted now.
#[tauri::command(async)]
pub fn toggle_mic() -> Result<bool, String> {
    #[cfg(windows)]
    unsafe {
        let m = imp::mic().map_err(|_| "No microphone found".to_string())?;
        let now = !m.GetMute().map_err(|e| e.to_string())?.as_bool();
        m.SetMute(now, std::ptr::null()).map_err(|e| e.to_string())?;
        return Ok(now);
    }
    #[cfg(not(windows))]
    Ok(false)
}

/// "lock", "desktop", "emoji", "snip" or "calc".
#[tauri::command]
pub fn quick_action(app: tauri::AppHandle, name: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    match name.as_str() {
        #[cfg(windows)]
        "lock" => unsafe { windows::Win32::System::Shutdown::LockWorkStation().map_err(|e| e.to_string()) },
        #[cfg(windows)]
        "desktop" => {
            imp::win_plus(imp::D);
            Ok(())
        }
        #[cfg(windows)]
        "emoji" => {
            imp::win_plus(imp::PERIOD);
            Ok(())
        }
        "snip" => app.opener().open_url("ms-screenclip:", None::<&str>).map_err(|e| e.to_string()),
        "calc" => app.opener().open_url("calculator:", None::<&str>).map_err(|e| e.to_string()),
        _ => Err("unknown action".into()),
    }
}
