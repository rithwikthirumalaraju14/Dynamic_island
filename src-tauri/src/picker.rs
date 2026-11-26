//! The colour picker: freezes the screen under the cursor and covers it with a window that shows
//! that picture and a magnifier. Click a pixel to pick its colour; Esc or right-click cancels.
//! The window lives only while you pick.
//!
//! The frozen screen goes to the page as raw pixels (`color_pick_pixels`), not as a file: a file
//! from the asset protocol is another origin, and a canvas that draws it can't be read back
//! ("tainted"), so every pick used to come out black.

use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "picker";

#[derive(Clone, Serialize)]
pub struct PickInfo {
    pub width: u32,
    pub height: u32,
}

static INFO: Mutex<Option<PickInfo>> = Mutex::new(None);
/// The frozen screen, RGBA, row by row.
static PIXELS: Mutex<Option<Vec<u8>>> = Mutex::new(None);
/// Bumped for every pick, so the watchdog of an old one can't close a newer one.
static PICK: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static SHOWN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Something went wrong: close the picker and tell the island why (it says so on the notch).
fn fail(app: &AppHandle, why: &str) {
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.destroy();
    }
    INFO.lock().unwrap().take();
    PIXELS.lock().unwrap().take();
    let _ = app.emit_to("main", "color://failed", why.to_string());
}

/// Start picking (Ctrl+Alt+K, or the Colours tool).
#[tauri::command]
pub async fn color_pick_start(app: AppHandle) -> Result<(), String> {
    use std::sync::atomic::Ordering;
    if let Some(win) = app.get_webview_window(LABEL) {
        // Already up: nothing to do. A picker that never came up (hidden) would otherwise block
        // every later try until a restart, so it's replaced.
        if win.is_visible().unwrap_or(false) {
            return Ok(());
        }
        let _ = win.destroy();
    }
    let shot = tauri::async_runtime::spawn_blocking(capture).await.map_err(|e| e.to_string())??;
    let (mx, my, w, h, rgba) = shot;
    *PIXELS.lock().unwrap() = Some(rgba);
    *INFO.lock().unwrap() = Some(PickInfo { width: w, height: h });
    let win = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("index.html#picker".into()))
        .title("Pick a colour")
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(true)
        .visible(false)
        .additional_browser_args(crate::buddy::BROWSER_ARGS)
        .build()
        .map_err(|e| e.to_string())?;
    let _ = win.set_position(PhysicalPosition::new(mx, my));
    let _ = win.set_size(PhysicalSize::new(w, h));
    // Shown by the page once the frozen picture is drawn (no white flash). If that hasn't happened
    // in 6 s, it isn't going to: close it and say so, instead of leaving the screen half-frozen.
    let id = PICK.fetch_add(1, Ordering::SeqCst) + 1;
    SHOWN.store(false, Ordering::SeqCst);
    let app2 = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(6));
        if PICK.load(Ordering::SeqCst) == id && !SHOWN.load(Ordering::SeqCst) && app2.get_webview_window(LABEL).is_some() {
            fail(&app2, "The colour picker didn't open in time");
        }
    });
    Ok(())
}

/// The picker page couldn't draw the screen (it says why).
#[tauri::command]
pub fn color_pick_failed(app: AppHandle, why: String) {
    fail(&app, &why);
}

#[tauri::command]
pub fn color_pick_info() -> Option<PickInfo> {
    INFO.lock().unwrap().clone()
}

/// The frozen screen's pixels (RGBA), as raw bytes.
#[tauri::command]
pub fn color_pick_pixels() -> tauri::ipc::Response {
    tauri::ipc::Response::new(PIXELS.lock().unwrap().clone().unwrap_or_default())
}

/// The page is ready: show it on top and take the keyboard (for Esc).
#[tauri::command]
pub fn color_pick_ready(app: AppHandle) {
    SHOWN.store(true, std::sync::atomic::Ordering::SeqCst);
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.show();
        let _ = win.set_focus();
        // Windows may refuse a plain set_focus (another app has the keyboard), and then Esc and
        // the arrows would go to that app: take the foreground properly.
        if let Ok(h) = win.hwnd() {
            if crate::winsrc::foreground() != h.0 as isize {
                crate::winsrc::focus_source_window(h.0 as i64);
            }
        }
    }
}

/// Picked (`Some("#rrggbb")`) or cancelled (`None`): tell the island and close.
#[tauri::command]
pub fn color_pick_done(app: AppHandle, hex: Option<String>) {
    let _ = app.emit_to("main", "color://picked", hex);
    if let Some(win) = app.get_webview_window(LABEL) {
        let _ = win.destroy();
    }
    INFO.lock().unwrap().take();
    PIXELS.lock().unwrap().take();
}

/// The monitor under the cursor, in colour: (x, y, width, height, picture).
#[cfg(windows)]
fn capture() -> Result<(i32, i32, u32, u32, Vec<u8>), String> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    unsafe {
        let mut pt = POINT::default();
        GetCursorPos(&mut pt).map_err(|_| "Couldn't find the mouse pointer".to_string())?;
        let mon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(mon, &mut mi).as_bool() {
            return Err("Couldn't find the screen under the mouse".into());
        }
        let r = mi.rcMonitor;
        let (x, y, w, h) = (r.left, r.top, r.right - r.left, r.bottom - r.top);
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(mem, bmp.into());
        // CAPTUREBLT: include layered (see-through) windows, which plain SRCCOPY misses.
        let ok = BitBlt(mem, 0, 0, w, h, Some(screen), x, y, SRCCOPY | CAPTUREBLT).is_ok();
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() },
            ..Default::default()
        };
        let mut buf = vec![0u8; (w * h * 4) as usize];
        let lines = if ok { GetDIBits(mem, bmp, 0, h as u32, Some(buf.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS) } else { 0 };
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        if lines == 0 {
            return Err("Windows didn't give the screen picture".into());
        }
        // All black: Windows handed over a blank picture (HDR on, or a protected video playing).
        if buf.chunks_exact(4).step_by(97).all(|px| px[0] == 0 && px[1] == 0 && px[2] == 0) {
            return Err("Windows gave a black picture of the screen (turn HDR off, or pause protected video, and try again)".into());
        }
        // BGRA → RGBA (opaque)
        for px in buf.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }
        Ok((x, y, w as u32, h as u32, buf))
    }
}

#[cfg(not(windows))]
fn capture() -> Result<(i32, i32, u32, u32, Vec<u8>), String> {
    Err("Only on Windows".into())
}
