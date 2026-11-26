use crate::state::{AppState, Geometry};
use serde::Serialize;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

pub const WIN_W: f64 = 760.0;
pub const WIN_H: f64 = 500.0;
pub const COMPACT_W: f64 = 440.0;
pub const COMPACT_H: f64 = 76.0;

#[derive(Serialize)]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub scale: f64,
    pub primary: bool,
}

pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn pick_monitor(win: &WebviewWindow, index: i32) -> Option<Monitor> {
    let monitors = win.available_monitors().ok()?;
    if index >= 0 {
        if let Some(m) = monitors.get(index as usize) {
            return Some(m.clone());
        }
    }
    win.primary_monitor().ok().flatten().or_else(|| monitors.into_iter().next())
}

/// The page zoom that fits the island on this monitor: the open panel may use about 60% of the
/// usable height and 70% of the width. On a 1920×1080 screen at 100–125% that's the full design
/// size; on a 1280×720 (e.g. 1080p at 150%) laptop it's about 0.83. A size chosen in Settings
/// replaces it, but never so big that the panel would run off the screen.
fn fit_zoom(mon: &Monitor, pref: Option<f64>) -> f64 {
    let s = mon.scale_factor();
    let wa = mon.work_area();
    zoom_for(wa.size.width as f64 / s, wa.size.height as f64 / s, pref)
}

/// The zoom for a usable screen area of `w`×`h` logical pixels (see fit_zoom).
fn zoom_for(w: f64, h: f64, pref: Option<f64>) -> f64 {
    let largest = (h * 0.9 / WIN_H).min(w * 0.95 / WIN_W);
    let z = match pref {
        Some(p) => p.min(largest),
        None => (h * 0.62 / WIN_H).min(w * 0.72 / WIN_W).min(1.0),
    };
    z.clamp(0.55, 1.3)
}

/// Places the window at the top-center of the chosen monitor, sized in that monitor's DPI and
/// zoomed to fit it.
pub fn reposition(app: &AppHandle) {
    let Some(win) = main_window(app) else { return };
    let state = app.state::<AppState>();
    let Some(mon) = pick_monitor(&win, state.monitor_index.load(Ordering::Relaxed)) else { return };
    let zoom = fit_zoom(&mon, *state.panel_pref.lock().unwrap());
    *state.ui_zoom.lock().unwrap() = zoom;
    // The page keeps its 760×500 layout; the window just shows it smaller (or bigger).
    let _ = win.set_zoom(zoom);
    let (lw, lh) = if state.compact.load(Ordering::Relaxed) { (COMPACT_W, COMPACT_H) } else { (WIN_W, WIN_H) };
    // Land on the monitor first, then size with the scale the window really renders at. What the
    // monitor reports and what the window gets can differ (seen on 125–150% laptops), and sizing
    // with the wrong one cuts the panel off at the bottom and right, and loses clicks there.
    let on_it = win.current_monitor().ok().flatten().is_some_and(|m| m.position() == mon.position());
    if !on_it {
        let _ = win.set_position(PhysicalPosition::new(mon.position().x + 8, mon.position().y));
    }
    let scale = win.scale_factor().unwrap_or_else(|_| mon.scale_factor());
    let placement = state.placement.load(Ordering::Relaxed);
    // Big lines: the window spans the whole monitor width (the page stays centred in it).
    let wide = placement == 0 && !state.compact.load(Ordering::Relaxed) && state.wide.load(Ordering::Relaxed);
    let w = if wide { mon.size().width.max((lw * scale * zoom).round() as u32) } else { (lw * scale * zoom).round() as u32 };
    let h = (lh * scale * zoom).round() as u32;
    // Top centre, or (the side deck) against the left or right edge, centred in the usable height.
    let wa = mon.work_area();
    // The side deck's tab can sit anywhere along the edge: the window stays on screen (so the
    // open panel never gets cut off) and the tab slides inside it for the rest of the way.
    let (side_y, shift) = if placement == 0 { (0, 0.0) } else { side_spot(&mon, h, scale * zoom, *state.side_pos.lock().unwrap()) };
    let (x, y) = match placement {
        1 => (wa.position.x, side_y),
        2 => (wa.position.x + wa.size.width as i32 - w as i32, side_y),
        _ => (mon.position().x + (mon.size().width as i32 - w as i32) / 2, mon.position().y),
    };
    *state.side_shift.lock().unwrap() = shift;
    let _ = app.emit_to("main", "island://side-shift", shift);
    let _ = win.set_size(PhysicalSize::new(w, h));
    // A DPI change during the move can resize the window; re-apply position with the final size.
    let _ = win.set_position(PhysicalPosition::new(x, y));
    if let Ok(got) = win.inner_size() {
        if got.width.abs_diff(w) > 2 || got.height.abs_diff(h) > 2 {
            let _ = win.set_size(PhysicalSize::new(w, h));
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
    }
    // Page pixels → screen pixels for hit-testing: the window's scale times the zoom.
    state.set_geometry("main", Geometry { x, y, scale: scale * zoom });
}

/// Settings → Appearance → Where: "top", "left" or "right".
#[tauri::command]
pub fn set_placement(app: AppHandle, value: String) {
    let p = match value.as_str() {
        "left" => 1,
        "right" => 2,
        _ => 0,
    };
    if app.state::<AppState>().placement.swap(p, Ordering::Relaxed) != p {
        reposition(&app);
    }
}

/// The side deck's tab height (page px) plus a little air, for keeping it on screen.
const SIDE_TAB_H: f64 = 190.0;

/// Side deck: put the tab at `pos` (0 = top … 1 = bottom of the screen).
#[tauri::command]
pub fn set_side_pos(app: AppHandle, pos: f64) {
    *app.state::<AppState>().side_pos.lock().unwrap() = pos.clamp(0.0, 1.0);
    reposition(&app);
}

/// Where the window goes (y, physical px) and how far the tab sits from its middle (page px) for
/// a tab at `pos` along the edge: the window stays on screen, the tab slides inside it.
fn side_spot(mon: &Monitor, win_h: u32, k: f64, pos: f64) -> (i32, f64) {
    let wa = mon.work_area();
    let (top, height) = (wa.position.y as f64, wa.size.height as f64);
    let tab = SIDE_TAB_H * k;
    let want = top + tab / 2.0 + (height - tab).max(0.0) * pos.clamp(0.0, 1.0);
    let win_y = (want - win_h as f64 / 2.0).clamp(top, (top + height - win_h as f64).max(top));
    (win_y.round() as i32, (want - (win_y + win_h as f64 / 2.0)) / k)
}

#[derive(Serialize)]
pub struct SideSpot {
    pos: f64,
    shift: f64,
}

/// Side deck: dragging the tab by `dy` page px. The light path: only the position changes, and
/// the window only moves when the tab nears the top or bottom of the screen.
#[tauri::command]
pub fn side_drag(app: AppHandle, dy: f64) -> SideSpot {
    let state = app.state::<AppState>();
    let fallback = SideSpot { pos: 0.5, shift: 0.0 };
    let Some(win) = main_window(&app) else { return fallback };
    let Some(mon) = pick_monitor(&win, state.monitor_index.load(Ordering::Relaxed)) else { return fallback };
    let k = mon.scale_factor() * *state.ui_zoom.lock().unwrap();
    let travel = (mon.work_area().size.height as f64 - SIDE_TAB_H * k).max(1.0);
    let pos = {
        let mut p = state.side_pos.lock().unwrap();
        *p = (*p + dy * k / travel).clamp(0.0, 1.0);
        *p
    };
    let (Ok(at), Ok(size)) = (win.outer_position(), win.outer_size()) else { return fallback };
    let (y, shift) = side_spot(&mon, size.height, k, pos);
    if y != at.y {
        let _ = win.set_position(PhysicalPosition::new(at.x, y));
        state.set_geometry("main", Geometry { x: at.x, y, scale: k });
    }
    *state.side_shift.lock().unwrap() = shift;
    SideSpot { pos, shift }
}

/// Side deck: you grabbed the tab. Windows moves the window with the mouse (its own window drag,
/// as smooth as it gets); while it does, the tab turns to face the nearer edge, and when you let
/// go it glides to that edge at the height you dropped it.
#[tauri::command]
pub fn side_drag_start(app: AppHandle, grab_x: f64, grab_y: f64) {
    let Some(win) = main_window(&app) else { return };
    let state = app.state::<AppState>();
    state.force_interactive.store(true, Ordering::Relaxed);
    // Where in the window it was grabbed (page px → physical). The window hasn't moved yet, so
    // this also gives where the press happened, however late this runs after it.
    let win_at = win.outer_position().ok();
    let k0 = state.targets.lock().unwrap().get("main").map(|t| t.geo.scale).unwrap_or(1.0);
    let grab = ((grab_x * k0).round() as i32, (grab_y * k0).round() as i32);
    let pressed_at = win_at.map(|w| (w.x + grab.0, w.y + grab.1));
    let hwnd = win.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let from = state.placement.load(Ordering::Relaxed);
        let mut facing = from;
        // We move the window ourselves, from the very first pixel and ~140 times a second:
        // no wait to start, and none of Windows' limits (its own drag won't go above the top).
        let Some(w0) = win_at else { return };
        let size = win.outer_size().unwrap_or_default();
        let mid = win.current_monitor().ok().flatten().map(|m| m.position().x as f64 + m.size().width as f64 / 2.0).unwrap_or(960.0);
        let mut last = (w0.x, w0.y);
        // At least once: a quick flick may be over (button up) before this thread even starts,
        // and it should still land where the mouse let go.
        loop {
            let down = left_button_down();
            if let Some((cx, cy)) = crate::hit::cursor_pos() {
                let at = (cx - grab.0, cy - grab.1);
                if at != last {
                    move_window(hwnd, at.0, at.1);
                    last = at;
                    facing = if at.0 as f64 + size.width as f64 / 2.0 < mid { 1 } else { 2 };
                }
            }
            if !down {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(7));
        }
        // Let the last move land before reading where it ended up.
        std::thread::sleep(std::time::Duration::from_millis(24));
        // Pressed and let go without moving: that was a click (the page opens the island).
        let (Ok(at), Ok(size)) = (win.outer_position(), win.outer_size()) else { return };
        let still = match (pressed_at, crate::hit::cursor_pos()) {
            (Some(a), Some(b)) => (a.0 - b.0).abs() < 5 && (a.1 - b.1).abs() < 5,
            _ => false,
        };
        if still && win_at.is_some_and(|w| (w.x - at.x).abs() < 5 && (w.y - at.y).abs() < 5) {
            state.force_interactive.store(false, Ordering::Relaxed);
            let _ = app.emit_to("main", "island://side-click", ());
            return;
        }
        // Dropped: which edge, how high, then glide there.
        let Some(mon) = win.current_monitor().ok().flatten().or_else(|| pick_monitor(&win, -1)) else { return };
        let k = mon.scale_factor() * *state.ui_zoom.lock().unwrap();
        let wa = mon.work_area();
        let tab = SIDE_TAB_H * k;
        let centre_y = at.y as f64 + size.height as f64 / 2.0 + *state.side_shift.lock().unwrap() * k;
        let pos = ((centre_y - wa.position.y as f64 - tab / 2.0) / (wa.size.height as f64 - tab).max(1.0)).clamp(0.0, 1.0);
        *state.side_pos.lock().unwrap() = pos;
        state.placement.store(facing, Ordering::Relaxed);
        // Use the monitor it was dropped on.
        if let Ok(list) = win.available_monitors() {
            if let Some(i) = list.iter().position(|m| m.position() == mon.position()) {
                state.monitor_index.store(i as i32, Ordering::Relaxed);
            }
        }
        let placement = if facing == 1 { "left" } else { "right" };
        // Dropped on the other side: the page fades the tab out, swaps sides and slides it in from
        // the new edge (the tab's place in the window changes, so it can't glide there).
        if facing != from {
            state.force_interactive.store(false, Ordering::Relaxed);
            let _ = app.emit_to("main", "island://side-dropped", serde_json::json!({ "placement": placement, "pos": pos, "switched": true }));
            return;
        }
        let (ty, end_shift) = side_spot(&mon, size.height, k, pos);
        let tx = if facing == 1 { wa.position.x } else { wa.position.x + wa.size.width as i32 - size.width as i32 };
        let (fx, fy) = (at.x as f64, at.y as f64);
        // The window may have to move to stay on screen while the tab stays put: glide both
        // together, a step at a time, so the tab travels in one smooth line.
        let half = size.height as f64 / 2.0;
        let tab_from = centre_y;
        let tab_to = ty as f64 + half + end_shift * k;
        for step in 1..=14 {
            let t = step as f64 / 14.0;
            let e = 1.0 - (1.0 - t).powi(3);
            let wy = fy + (ty as f64 - fy) * e;
            let tab = tab_from + (tab_to - tab_from) * e;
            let _ = app.emit_to("main", "island://side-shift", (tab - (wy.round() + half)) / k);
            let _ = win.set_position(PhysicalPosition::new((fx + (tx as f64 - fx) * e).round() as i32, wy.round() as i32));
            std::thread::sleep(std::time::Duration::from_millis(14));
        }
        reposition(&app);
        state.force_interactive.store(false, Ordering::Relaxed);
        let _ = app.emit_to("main", "island://side-dropped", serde_json::json!({ "placement": placement, "pos": pos, "switched": false }));
    });
}

/// Move a window right away, from any thread, without resizing, activating or reordering it.
#[cfg(windows)]
fn move_window(hwnd: isize, x: i32, y: i32) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER};
    unsafe {
        let _ = SetWindowPos(HWND(hwnd as _), None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS);
    }
}
#[cfg(not(windows))]
fn move_window(_hwnd: isize, _x: i32, _y: i32) {}

#[cfg(windows)]
fn left_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000 != 0 }
}
#[cfg(not(windows))]
fn left_button_down() -> bool {
    false
}

/// How far the side deck's tab sits from the window's middle (page px), for the page to place it.
#[tauri::command]
pub fn side_shift(app: AppHandle) -> f64 {
    *app.state::<AppState>().side_shift.lock().unwrap()
}

/// The page found the window isn't the size it should be (see App.tsx): fit it again.
#[tauri::command]
pub fn fit_window(app: AppHandle) {
    reposition(&app);
}

/// Page pixels → physical pixels for a window: its DPI scale, times the page zoom for the island.
pub fn page_scale(app: &AppHandle, label: &str, dpi: f64) -> f64 {
    if label == "main" { dpi * *app.state::<AppState>().ui_zoom.lock().unwrap() } else { dpi }
}

/// Settings → General → Quit: closes My Island completely (the tray menu has the same).
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Settings → Panel size: None fits the screen, a number picks the zoom.
#[tauri::command]
pub fn set_panel_scale(app: AppHandle, value: Option<f64>) {
    *app.state::<AppState>().panel_pref.lock().unwrap() = value;
    reposition(&app);
}

pub fn refresh_geometry(win: &tauri::Window) {
    if let (Ok(pos), Ok(dpi)) = (win.outer_position(), win.scale_factor()) {
        let app = win.app_handle();
        app.state::<AppState>().set_geometry(win.label(), Geometry { x: pos.x, y: pos.y, scale: page_scale(app, win.label(), dpi) });
    }
}

#[cfg(windows)]
pub fn show_no_activate(win: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
    if let Ok(h) = win.hwnd() {
        unsafe {
            let _ = ShowWindow(HWND(h.0 as _), SW_SHOWNOACTIVATE);
        }
    }
}

#[cfg(not(windows))]
pub fn show_no_activate(win: &WebviewWindow) {
    let _ = win.show();
}

/// Hide a window from screen capture / sharing (Teams, Zoom, OBS) while keeping it visible.
#[cfg(windows)]
pub fn apply_capture_privacy(win: &WebviewWindow, hidden: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE};
    if let Ok(h) = win.hwnd() {
        unsafe {
            let _ = SetWindowDisplayAffinity(HWND(h.0 as _), if hidden { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE });
        }
    }
}

#[cfg(not(windows))]
pub fn apply_capture_privacy(_: &WebviewWindow, _: bool) {}

#[tauri::command]
pub fn set_capture_privacy(app: AppHandle, pet: bool, island: bool) {
    let state = app.state::<AppState>();
    state.pet_capture_hidden.store(pet, Ordering::Relaxed);
    state.island_capture_hidden.store(island, Ordering::Relaxed);
    if let Some(w) = main_window(&app) {
        apply_capture_privacy(&w, island);
    }
    if let Some(w) = app.get_webview_window(crate::buddy::LABEL) {
        apply_capture_privacy(&w, pet);
    }
}

/// Seconds since the last keyboard/mouse input (for pausing reminders while away).
#[tauri::command]
pub fn idle_seconds() -> u32 {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::SystemInformation::GetTickCount;
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
        let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if GetLastInputInfo(&mut info).as_bool() {
            return GetTickCount().wrapping_sub(info.dwTime) / 1000;
        }
    }
    0
}

#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Vec<MonitorInfo> {
    let Some(win) = main_window(&app) else { return vec![] };
    let primary = win.primary_monitor().ok().flatten().map(|m| *m.position());
    win.available_monitors()
        .unwrap_or_default()
        .into_iter()
        .enumerate()
        .map(|(index, m)| MonitorInfo {
            index,
            name: m.name().cloned().unwrap_or_else(|| format!("Display {}", index + 1)),
            width: m.size().width,
            height: m.size().height,
            scale: m.scale_factor(),
            primary: primary == Some(*m.position()),
        })
        .collect()
}

#[tauri::command]
pub fn set_monitor(app: AppHandle, index: i32) {
    app.state::<AppState>().monitor_index.store(index, Ordering::Relaxed);
    reposition(&app);
}

#[tauri::command]
pub fn set_wide(app: AppHandle, value: bool) {
    if app.state::<AppState>().wide.swap(value, Ordering::Relaxed) != value {
        reposition(&app);
    }
}

#[tauri::command]
pub fn set_compact(app: AppHandle, value: bool) {
    if app.state::<AppState>().compact.swap(value, Ordering::Relaxed) != value {
        reposition(&app);
    }
}

/// The island animates itself away for fullscreen apps; here we only make sure the window
/// can't catch the mouse. It's never hidden: Tauri would later re-apply a stale visibility
/// state when click-through toggles, and showing it again could steal focus.
#[tauri::command]
pub fn set_visible(app: AppHandle, visible: bool) {
    if let Some(win) = main_window(&app) {
        if !visible {
            let _ = win.set_ignore_cursor_events(true);
        }
        app.state::<AppState>().targets.lock().unwrap().entry("main".into()).or_default().rect = None;
    }
}

#[tauri::command]
pub fn focus_island(app: AppHandle) {
    if let Some(win) = main_window(&app) {
        let _ = win.set_ignore_cursor_events(false);
        let _ = win.set_focus();
    }
}

/// Tells WebView2 how hard to hold on to memory: `low` while the island has been closed for a
/// while (it trims caches and hands memory back to Windows), normal again when it opens.
#[tauri::command]
pub fn set_memory_low(app: tauri::AppHandle, low: bool) {
    use tauri::Manager;
    app.state::<crate::state::AppState>().resting.store(low, std::sync::atomic::Ordering::Relaxed);
    #[cfg(windows)]
    for (_, win) in app.webview_windows() {
        let _ = win.with_webview(move |w| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
            use windows_core_62::Interface;
            // Older WebView2 runtimes don't have it: then nothing happens.
            if let Ok(core) = w.controller().CoreWebView2() {
                if let Ok(c19) = core.cast::<ICoreWebView2_19>() {
                    let _ = c19.SetMemoryUsageTargetLevel(if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (app, low);
}

#[cfg(test)]
mod tests {
    use super::zoom_for;

    /// Common screens as Windows reports them (logical px, taskbar of 48 removed from the height).
    #[test]
    fn fits_common_screens() {
        let screens = [
            ("1366×768 @100%", 1366.0, 768.0),
            ("1920×1080 @150% (1280×720)", 1280.0, 720.0),
            ("1920×1080 @125% (1536×864)", 1536.0, 864.0),
            ("1920×1080 @100%", 1920.0, 1080.0),
            ("2560×1440 @150% (1707×960)", 1707.0, 960.0),
            ("2560×1600 @200% (1280×800)", 1280.0, 800.0),
            ("3840×2160 @150% (2560×1440)", 2560.0, 1440.0),
            ("1280×800 @125% (1024×640)", 1024.0, 640.0),
        ];
        for (name, w, h) in screens {
            let work_h = h - 48.0;
            let z = zoom_for(w, work_h, None);
            let (panel_w, panel_h) = (640.0 * z, (8.0 + 440.0) * z);
            println!("{name:30} zoom {z:.2}  open panel {panel_w:.0}×{panel_h:.0}  = {:.0}% of the usable height", panel_h / work_h * 100.0);
            // The open island never takes more than about two thirds of the screen, and never spills off it.
            assert!(panel_h <= work_h * 0.66, "{name}: panel too tall");
            assert!(760.0 * z <= w, "{name}: window wider than the screen");
            assert!(z <= 1.0, "{name}: auto never enlarges");
        }
        // A size picked in Settings is honoured, but never so big that it runs off the screen.
        assert_eq!(zoom_for(1920.0, 1032.0, Some(1.15)), 1.15);
        assert!(zoom_for(1280.0, 672.0, Some(1.15)) * 500.0 <= 672.0 * 0.9 + 0.01);
    }
}
