//! Which app something came from (for clipboard cards): the foreground window's program, a
//! friendly name, and its icon saved once as a small PNG.
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug)]
pub struct SourceApp {
    pub name: String,
    pub icon: Option<String>,
}

fn friendly(stem: &str) -> String {
    let known = [
        ("chrome", "Chrome"), ("msedge", "Edge"), ("firefox", "Firefox"), ("brave", "Brave"), ("opera", "Opera"), ("arc", "Arc"),
        ("code", "VS Code"), ("cursor", "Cursor"), ("windsurf", "Windsurf"), ("antigravity", "Antigravity"), ("devenv", "Visual Studio"),
        ("explorer", "File Explorer"), ("notepad", "Notepad"), ("winword", "Word"), ("excel", "Excel"), ("powerpnt", "PowerPoint"),
        ("outlook", "Outlook"), ("olk", "Outlook"), ("ms-teams", "Teams"), ("teams", "Teams"), ("slack", "Slack"), ("discord", "Discord"),
        ("whatsapp", "WhatsApp"), ("telegram", "Telegram"), ("spotify", "Spotify"), ("figma", "Figma"), ("notion", "Notion"),
        ("obsidian", "Obsidian"), ("windowsterminal", "Terminal"), ("wt", "Terminal"), ("powershell", "PowerShell"), ("cmd", "Command Prompt"),
        ("snippingtool", "Snipping Tool"), ("screenclippinghost", "Snipping Tool"), ("mspaint", "Paint"), ("photos", "Photos"),
    ];
    let low = stem.to_lowercase();
    if let Some((_, n)) = known.iter().find(|(k, _)| *k == low) {
        return n.to_string();
    }
    let mut c = stem.chars();
    c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

#[cfg(windows)]
fn foreground_exe() -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        let hwnd = GetForegroundWindow();
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 || pid == std::process::id() {
            return None;
        }
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(h);
        ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
    }
}

/// The exe's large icon as RGBA (via the shell), or None.
#[cfg(windows)]
fn icon_rgba(exe: &str) -> Option<(u32, u32, Vec<u8>)> {
    use windows::core::HSTRING;
    use windows::Win32::Graphics::Gdi::{DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ};
    use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO};
    unsafe {
        let mut info = SHFILEINFOW::default();
        let r = SHGetFileInfoW(&HSTRING::from(exe), FILE_FLAGS_AND_ATTRIBUTES(0), Some(&mut info), std::mem::size_of::<SHFILEINFOW>() as u32, SHGFI_ICON | SHGFI_LARGEICON);
        if r == 0 || info.hIcon.is_invalid() {
            return None;
        }
        let mut ii = ICONINFO::default();
        let got = GetIconInfo(info.hIcon, &mut ii).is_ok();
        let mut out = None;
        if got {
            // The icon's real size (48px on a 150% screen, not always 32): reading less cuts it off.
            let mut bm = BITMAP::default();
            GetObjectW(HGDIOBJ(ii.hbmColor.0), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _));
            let (w, h) = if bm.bmWidth > 0 { (bm.bmWidth, bm.bmHeight) } else { (32, 32) };
            let mut bmi = BITMAPINFO::default();
            bmi.bmiHeader = BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() };
            let mut px = vec![0u8; (w * h * 4) as usize];
            let dc = GetDC(None);
            let lines = GetDIBits(dc, ii.hbmColor, 0, h as u32, Some(px.as_mut_ptr() as _), &mut bmi, DIB_RGB_COLORS);
            ReleaseDC(None, dc);
            if lines > 0 {
                // BGRA → RGBA; icons without alpha get an opaque one.
                let has_alpha = px.chunks(4).any(|c| c[3] != 0);
                for c in px.chunks_mut(4) {
                    c.swap(0, 2);
                    if !has_alpha {
                        c[3] = 255;
                    }
                }
                out = Some((w as u32, h as u32, px));
            }
            let _ = DeleteObject(HGDIOBJ(ii.hbmColor.0));
            let _ = DeleteObject(HGDIOBJ(ii.hbmMask.0));
        }
        let _ = DestroyIcon(info.hIcon);
        out
    }
}

/// The app in front right now (cached per program).
pub fn current(app: &AppHandle) -> Option<SourceApp> {
    #[cfg(windows)]
    {
        static CACHE: OnceLock<Mutex<HashMap<String, SourceApp>>> = OnceLock::new();
        let exe = foreground_exe()?;
        let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
        if let Some(hit) = cache.lock().ok().and_then(|c| c.get(&exe).cloned()) {
            return Some(hit);
        }
        let stem = std::path::Path::new(&exe).file_stem()?.to_string_lossy().to_string();
        let icon = (|| {
            let dir = app.path().app_local_data_dir().ok()?.join("app-icons");
            // Icons saved by older builds were clipped: clear them once so they're redrawn whole.
            if !dir.join(".v2").exists() {
                let _ = std::fs::remove_dir_all(&dir);
            }
            std::fs::create_dir_all(&dir).ok()?;
            let _ = std::fs::write(dir.join(".v2"), b"");
            let path = dir.join(format!("{}.png", stem.to_lowercase()));
            if !path.exists() {
                let (w, h, px) = icon_rgba(&exe)?;
                image::RgbaImage::from_raw(w, h, px)?.save_with_format(&path, image::ImageFormat::Png).ok()?;
            }
            Some(path.to_string_lossy().into_owned())
        })();
        let s = SourceApp { name: friendly(&stem), icon };
        if let Ok(mut c) = cache.lock() {
            c.insert(exe, s.clone());
        }
        Some(s)
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        None
    }
}
