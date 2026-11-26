use serde::Serialize;

#[derive(Serialize, Clone)]
pub struct Volume {
    pub level: f32,
    pub muted: bool,
}

#[cfg(windows)]
mod imp {
    use windows::core::Result;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

    pub fn endpoint() -> Result<IAudioEndpointVolume> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let dev = en.GetDefaultAudioEndpoint(eRender, eConsole)?;
            dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
        }
    }
}

#[tauri::command(async)]
pub fn get_volume() -> Result<Volume, String> {
    #[cfg(windows)]
    unsafe {
        let ep = imp::endpoint().map_err(|e| e.to_string())?;
        return Ok(Volume {
            level: ep.GetMasterVolumeLevelScalar().map_err(|e| e.to_string())?,
            muted: ep.GetMute().map_err(|e| e.to_string())?.as_bool(),
        });
    }
    #[cfg(not(windows))]
    Ok(Volume { level: 0.5, muted: false })
}

#[tauri::command(async)]
pub fn set_volume(level: f32) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let ep = imp::endpoint().map_err(|e| e.to_string())?;
        let level = level.clamp(0.0, 1.0);
        ep.SetMasterVolumeLevelScalar(level, std::ptr::null()).map_err(|e| e.to_string())?;
        if level > 0.0 {
            let _ = ep.SetMute(false, std::ptr::null());
        }
    }
    #[cfg(not(windows))]
    let _ = level;
    Ok(())
}

#[tauri::command(async)]
pub fn set_mute(muted: bool) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let ep = imp::endpoint().map_err(|e| e.to_string())?;
        ep.SetMute(muted, std::ptr::null()).map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    let _ = muted;
    Ok(())
}

/// Keeps the island in sync with volume changes made anywhere: keyboard volume keys, the
/// Windows flyout, another app, or a new default device (headphones plugged in). Polls the
/// endpoint ~3×/s (a trivial call) and only tells the island when something changed.
pub fn spawn_watch(app: tauri::AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        use std::time::{Duration, Instant};
        use tauri::Emitter;
        let mut ep: Option<windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume> = None;
        let mut fetched = Instant::now() - Duration::from_secs(60);
        let mut last: Option<(f32, bool)> = None;
        loop {
            // Re-resolve the default device now and then, so a device switch is picked up.
            if ep.is_none() || fetched.elapsed() > Duration::from_secs(4) {
                ep = imp::endpoint().ok();
                fetched = Instant::now();
            }
            if let Some(e) = &ep {
                let now = unsafe { (e.GetMasterVolumeLevelScalar(), e.GetMute()) };
                match now {
                    (Ok(level), Ok(muted)) => {
                        let muted = muted.as_bool();
                        let changed = last.map_or(true, |(l, m)| (l - level).abs() > 0.004 || m != muted);
                        if changed {
                            last = Some((level, muted));
                            let _ = app.emit_to("main", "audio://volume", Volume { level, muted });
                        }
                    }
                    _ => ep = None,
                }
            }
            // Quick while the island is in use (the volume pill follows the keys); slow while it rests.
            let resting = tauri::Manager::state::<crate::state::AppState>(&app).resting.load(std::sync::atomic::Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(if resting { 650 } else { 320 }));
        }
    });
    #[cfg(not(windows))]
    let _ = app;
}

/// The sound level meter: on only while something wants it (the glow and the face moving with
/// the music) and something plays; otherwise this thread just sleeps.
static METER_ON: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
pub fn set_audio_meter(on: bool) {
    METER_ON.store(on, std::sync::atomic::Ordering::Relaxed);
}

/// Sends "audio://level" (0–1, the output's peak) about 20 times a second while the meter is on.
pub fn spawn_meter(app: tauri::AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        use std::sync::atomic::Ordering;
        use std::time::{Duration, Instant};
        use tauri::Emitter;
        use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
        use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
        use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
        let open = || -> Option<IAudioMeterInformation> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
                let dev = en.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
                dev.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None).ok()
            }
        };
        let mut meter: Option<IAudioMeterInformation> = None;
        let mut fetched = Instant::now() - Duration::from_secs(60);
        let mut last = -1.0f32;
        loop {
            if !METER_ON.load(Ordering::Relaxed) {
                if last != 0.0 {
                    last = 0.0;
                    let _ = app.emit_to("main", "audio://level", 0.0f32);
                }
                meter = None;
                std::thread::sleep(Duration::from_millis(400));
                continue;
            }
            // Re-resolve now and then, so switching to headphones is picked up.
            if meter.is_none() || fetched.elapsed() > Duration::from_secs(5) {
                meter = open();
                fetched = Instant::now();
            }
            if let Some(m) = &meter {
                match unsafe { m.GetPeakValue() } {
                    Ok(v) => {
                        let v = (v * 100.0).round() / 100.0;
                        if (v - last).abs() >= 0.01 {
                            last = v;
                            let _ = app.emit_to("main", "audio://level", v);
                        }
                    }
                    Err(_) => meter = None,
                }
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    });
    #[cfg(not(windows))]
    let _ = app;
}
