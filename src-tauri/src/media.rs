//! Now-playing via Windows GlobalSystemMediaTransportControls (works with Spotify,
//! browsers, Apple Music, VLC, etc. — anything that reports to the media flyout).

use serde::Serialize;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone, PartialEq, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub active: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_id: String,
    pub playing: bool,
    pub position_ms: f64,
    pub duration_ms: f64,
    /// Unix ms at which `position_ms` was true; the UI extrapolates while playing.
    pub sampled_at: f64,
    pub can_next: bool,
    pub can_prev: bool,
    pub can_seek: bool,
    pub artwork: Option<String>,
    /// The playing browser tab's address, when it could be read (see `browser_url`).
    pub source_url: Option<String>,
}

fn unix_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

#[cfg(windows)]
mod imp {
    use super::*;
    use base64::Engine;
    use windows::core::Result;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    /// 100ns ticks between 1601-01-01 and 1970-01-01.
    const EPOCH_DIFF_TICKS: i64 = 116_444_736_000_000_000;

    pub fn init_com() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
    }

    pub fn manager() -> Result<Manager> {
        Manager::RequestAsync()?.get()
    }

    pub fn session() -> Result<Session> {
        manager()?.GetCurrentSession()
    }

    pub fn read_artwork(session: &Session) -> Option<String> {
        let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let thumb = props.Thumbnail().ok()?;
        let stream = thumb.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 8_000_000 {
            return None;
        }
        let mime = stream.ContentType().map(|s| s.to_string()).unwrap_or_default();
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size).ok()?.get().ok()?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).ok()?;
        let mime = if mime.starts_with("image/") { mime } else { "image/png".into() };
        Some(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(buf)))
    }

    /// The address of the browser tab that's playing, read from its address bar (via UI
    /// Automation) when that tab is the one in front: its window title holds the track
    /// title. Browsers hand Windows a tiny thumbnail; the address lets the UI fetch a sharp one.
    pub fn browser_url(app_id: &str, title: &str) -> Option<String> {
        use windows::core::BSTR;
        use windows::Win32::Foundation::{HWND, LPARAM};
        use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
        use windows::Win32::UI::Accessibility::{CUIAutomation, IUIAutomation, TreeScope_Descendants, UIA_ControlTypePropertyId, UIA_EditControlTypeId, UIA_ValueValuePropertyId};
        use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetClassNameW, GetWindowTextW, IsWindowVisible};

        let id = app_id.to_lowercase();
        if !["chrome", "msedge", "brave", "opera", "vivaldi"].iter().any(|b| id.contains(b)) {
            return None;
        }
        let want: String = title.chars().take(28).collect::<String>().to_lowercase();
        if want.trim().is_empty() {
            return None;
        }
        struct Find {
            want: String,
            hwnd: Option<HWND>,
        }
        unsafe extern "system" fn each(hwnd: HWND, lp: LPARAM) -> windows::core::BOOL {
            let f = &mut *(lp.0 as *mut Find);
            if !IsWindowVisible(hwnd).as_bool() {
                return true.into();
            }
            let mut class = [0u16; 64];
            let n = GetClassNameW(hwnd, &mut class) as usize;
            if String::from_utf16_lossy(&class[..n]) != "Chrome_WidgetWin_1" {
                return true.into();
            }
            let mut text = [0u16; 512];
            let n = GetWindowTextW(hwnd, &mut text) as usize;
            if String::from_utf16_lossy(&text[..n]).to_lowercase().contains(&f.want) {
                f.hwnd = Some(hwnd);
                return false.into();
            }
            true.into()
        }
        unsafe {
            let mut f = Find { want, hwnd: None };
            let _ = EnumWindows(Some(each), LPARAM(&mut f as *mut Find as isize));
            let hwnd = f.hwnd?;
            let uia: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()?;
            let root = uia.ElementFromHandle(hwnd).ok()?;
            // The address bar is the first text field in the window (the toolbar comes before the page).
            let cond = uia.CreatePropertyCondition(UIA_ControlTypePropertyId, &windows::Win32::System::Variant::VARIANT::from(UIA_EditControlTypeId.0)).ok()?;
            let edit = root.FindFirst(TreeScope_Descendants, &cond).ok()?;
            let v = edit.GetCurrentPropertyValue(UIA_ValueValuePropertyId).ok()?;
            let url = BSTR::try_from(&v).ok()?.to_string();
            (!url.trim().is_empty()).then_some(url)
        }
    }

    pub fn snapshot(session: &Session) -> Result<MediaState> {
        let props = session.TryGetMediaPropertiesAsync()?.get()?;
        let info = session.GetPlaybackInfo()?;
        let controls = info.Controls()?;
        let tl = session.GetTimelineProperties()?;
        let playing = info.PlaybackStatus()? == Status::Playing;

        let start = tl.StartTime()?.Duration;
        let end = tl.EndTime()?.Duration;
        let pos = tl.Position()?.Duration;
        let updated = tl.LastUpdatedTime()?.UniversalTime;
        let updated_unix_ms = ((updated - EPOCH_DIFF_TICKS) / 10_000) as f64;
        let now = unix_ms();
        let mut position_ms = ((pos - start).max(0) / 10_000) as f64;
        if playing && updated > 0 && now > updated_unix_ms {
            position_ms += now - updated_unix_ms;
        }
        let duration_ms = ((end - start).max(0) / 10_000) as f64;
        if duration_ms > 0.0 {
            position_ms = position_ms.min(duration_ms);
        }

        Ok(MediaState {
            active: true,
            title: props.Title()?.to_string(),
            artist: props.Artist()?.to_string(),
            album: props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default(),
            app_id: session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default(),
            playing,
            position_ms,
            duration_ms,
            sampled_at: now,
            can_next: controls.IsNextEnabled().unwrap_or(false),
            can_prev: controls.IsPreviousEnabled().unwrap_or(false),
            can_seek: controls.IsPlaybackPositionEnabled().unwrap_or(false) && duration_ms > 0.0,
            artwork: None,
            source_url: None,
        })
    }

    /// The keyboard's own media key: works for players that don't (or don't properly) talk to
    /// Windows' media controls, and when nothing has a media session yet.
    fn media_key(action: &str) {
        use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK};
        let vk = match action {
            "next" => VK_MEDIA_NEXT_TRACK,
            "prev" => VK_MEDIA_PREV_TRACK,
            _ => VK_MEDIA_PLAY_PAUSE,
        };
        let k = |flags| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: flags, ..Default::default() } } };
        unsafe {
            SendInput(&[k(Default::default()), k(KEYEVENTF_KEYUP)], std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub fn control(action: &str, value: Option<f64>) -> Result<()> {
        init_com();
        let keyable = matches!(action, "toggle" | "play" | "pause" | "next" | "prev");
        let s = match session() {
            Ok(s) => s,
            // Nothing playing that Windows knows of: the media key still reaches most players.
            Err(_) if keyable => {
                media_key(action);
                return Ok(());
            }
            Err(e) => return Err(e),
        };
        // The player said no (or isn't listening): fall back to the media key.
        let done = |r: Result<bool>| {
            if !matches!(r, Ok(true)) {
                media_key(action);
            }
        };
        match action {
            "toggle" => done(s.TryTogglePlayPauseAsync().and_then(|a| a.get())),
            "play" => done(s.TryPlayAsync().and_then(|a| a.get())),
            "pause" => done(s.TryPauseAsync().and_then(|a| a.get())),
            "next" => done(s.TrySkipNextAsync().and_then(|a| a.get())),
            "prev" => done(s.TrySkipPreviousAsync().and_then(|a| a.get())),
            "seek" => {
                let start = s.GetTimelineProperties()?.StartTime()?.Duration;
                let ticks = start + (value.unwrap_or(0.0) * 10_000.0) as i64;
                s.TryChangePlaybackPositionAsync(ticks)?.get()?;
            }
            _ => {}
        }
        Ok(())
    }
}

pub fn spawn(app: AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        imp::init_com();
        let mut mgr = imp::manager().ok();
        let mut last = MediaState::default();
        let mut art_key = String::new();
        let mut art: Option<String> = None;
        // The tab's address: looked up when the track changes, retried a few times (the tab may
        // not be the one in front yet). On its own thread: the first lookup can take seconds while
        // the browser builds its accessibility tree, and the loop must keep ticking.
        let mut url_key = String::new();
        let mut url: Option<String> = None;
        let mut url_tries = 0u8;
        let found: std::sync::Arc<std::sync::Mutex<Option<(String, Option<String>)>>> = Default::default();
        let busy = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let mut last_emit = 0.0;
        loop {
            if mgr.is_none() {
                mgr = imp::manager().ok();
            }
            let current = match &mgr {
                Some(m) => m.GetCurrentSession(),
                None => imp::session(),
            };
            let mut next = match current.and_then(|s| imp::snapshot(&s).map(|m| (s, m))) {
                Ok((s, m)) => {
                    let key = format!("{}\u{1}{}\u{1}{}", m.app_id, m.title, m.artist);
                    if key != url_key {
                        url_key = key.clone();
                        url = None;
                        url_tries = 0;
                    }
                    if let Some((k, u)) = found.lock().ok().and_then(|mut f| f.take()) {
                        if k == url_key {
                            url = u;
                        }
                    }
                    if url.is_none() && url_tries < 6 && !m.title.is_empty() && !busy.swap(true, std::sync::atomic::Ordering::SeqCst) {
                        url_tries += 1;
                        let (found, busy, key, app_id, title) = (found.clone(), busy.clone(), key.clone(), m.app_id.clone(), m.title.clone());
                        std::thread::spawn(move || {
                            imp::init_com();
                            let u = imp::browser_url(&app_id, &title);
                            if let Ok(mut f) = found.lock() {
                                *f = Some((key, u));
                            }
                            busy.store(false, std::sync::atomic::Ordering::SeqCst);
                        });
                    }
                    if key != art_key {
                        // Some apps publish metadata before the thumbnail is ready; retry briefly.
                        art = imp::read_artwork(&s);
                        if art.is_some() || m.title.is_empty() {
                            art_key = key;
                        }
                    }
                    m
                }
                Err(_) => {
                    art_key.clear();
                    art = None;
                    url_key.clear();
                    url = None;
                    MediaState::default()
                }
            };
            next.artwork = art.clone();
            next.source_url = url.clone();

            let now = unix_ms();
            let drift = if last.playing && next.playing {
                let expected = last.position_ms + (next.sampled_at - last.sampled_at);
                (expected - next.position_ms).abs()
            } else {
                0.0
            };
            let changed = next.active != last.active
                || next.title != last.title
                || next.artist != last.artist
                || next.playing != last.playing
                || next.duration_ms != last.duration_ms
                || next.can_next != last.can_next
                || next.can_prev != last.can_prev
                || next.artwork.is_some() != last.artwork.is_some()
                || next.source_url != last.source_url
                || drift > 1500.0
                || (!next.playing && (next.position_ms - last.position_ms).abs() > 500.0);
            if changed || (next.active && now - last_emit > 10_000.0) {
                let _ = app.emit("media://update", &next);
                last_emit = now;
                last = next;
            }
            std::thread::sleep(Duration::from_millis(if last.active { 700 } else { 1500 }));
        }
    });
    #[cfg(not(windows))]
    let _ = app;
}

#[tauri::command(async)]
pub fn media_control(action: String, value: Option<f64>) -> Result<(), String> {
    #[cfg(windows)]
    return imp::control(&action, value).map_err(|e| e.to_string());
    #[cfg(not(windows))]
    {
        let _ = (action, value);
        Ok(())
    }
}
