//! Overlay windows are transparent and mostly empty. Win32 has no per-pixel hit testing for
//! a WebView, so we poll the cursor and only accept mouse input while it is over the
//! interactive rect each window reports (the island, the desktop buddy).

use crate::state::{AppState, HitRect};
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

const PAD: f64 = 3.0;

#[cfg(windows)]
pub fn cursor_pos() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p).ok()? };
    Some((p.x, p.y))
}

#[cfg(not(windows))]
pub fn cursor_pos() -> Option<(i32, i32)> {
    None
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut interactive: HashMap<String, bool> = HashMap::new();
        let mut hovering: HashMap<String, bool> = HashMap::new();
        let mut last_look: (f64, f64) = (f64::MAX, f64::MAX);
        let mut last_look_at = std::time::Instant::now();
        let mut notch_last: (f64, f64) = (f64::MAX, f64::MAX);
        let mut notch_at = std::time::Instant::now();
        let mut away = false;
        let mut was_down = false;
        let mut watching = false;
        loop {
            let state = app.state::<AppState>();
            let targets = state.targets.lock().unwrap().clone();
            let cursor = cursor_pos();
            let mut any_hover = false;
            let mut main_hover = false;
            for (label, t) in targets {
                let inside = match (t.rect, cursor) {
                    (Some(r), Some((cx, cy))) => contains(r, t.geo.x, t.geo.y, t.geo.scale, cx, cy, label == "main"),
                    _ => false,
                };
                any_hover |= inside;
                if label == "main" {
                    main_hover = inside;
                }
                let force = label == "main" && state.force_interactive.load(Ordering::Relaxed);
                let want = inside || force;
                if interactive.get(&label) != Some(&want) {
                    if let Some(win) = app.get_webview_window(&label) {
                        let _ = win.set_ignore_cursor_events(!want);
                    }
                    interactive.insert(label.clone(), want);
                }
                if hovering.get(&label).copied().unwrap_or(false) != inside {
                    hovering.insert(label.clone(), inside);
                    let event = if label == "main" { "island://hover" } else { "buddy://hover" };
                    let _ = app.emit_to(label.as_str(), event, inside);
                }
            }
            // A line is down and you click somewhere else: tell the island (it rolls the lines up).
            // Only a press that starts outside counts, so dragging a picture out of a line doesn't.
            if state.outside_watch.load(Ordering::Relaxed) {
                if !watching {
                    // Just started: clear Windows' "pressed since you last asked" from an older
                    // click, or it would count as a click now (and roll the line straight up).
                    watching = true;
                    was_down = left_button_down();
                } else {
                    let down = left_button_down();
                    if down && !was_down && !main_hover {
                        let _ = app.emit_to("main", "island://outside-click", ());
                    }
                    was_down = down;
                }
            } else {
                watching = false;
                was_down = false;
            }
            // Desktop pet: stream the cursor (window-relative, logical px) so its eyes can follow.
            if state.buddy_look.load(Ordering::Relaxed) && state.buddy_active.load(Ordering::Relaxed) {
                if let (Some(t), Some((cx, cy))) = (targets_snapshot_buddy(&state), cursor) {
                    let s = t.geo.scale.max(0.1);
                    let p = ((cx - t.geo.x) as f64 / s, (cy - t.geo.y) as f64 / s);
                    let moved = (p.0 - last_look.0).abs() + (p.1 - last_look.1).abs() > 4.0;
                    if moved && last_look_at.elapsed() >= Duration::from_millis(60) {
                        last_look = p;
                        last_look_at = std::time::Instant::now();
                        let _ = app.emit_to("buddy", "buddy://cursor", p);
                    }
                }
            }
            // The living notch: the cursor in island page px (its eyes follow it anywhere on screen),
            // and whether you've stepped away (no keyboard or mouse for a minute: it dozes off).
            if state.notch_look.load(Ordering::Relaxed) {
                if let (Some(geo), Some((cx, cy))) = (state.targets.lock().unwrap().get("main").map(|t| t.geo), cursor) {
                    let s = geo.scale.max(0.1);
                    let p = ((cx - geo.x) as f64 / s, (cy - geo.y) as f64 / s);
                    if (p.0 - notch_last.0).abs() + (p.1 - notch_last.1).abs() > 3.0 && notch_at.elapsed() >= Duration::from_millis(50) {
                        notch_last = p;
                        notch_at = std::time::Instant::now();
                        let _ = app.emit_to("main", "island://cursor", p);
                    }
                }
                let now_away = idle_ms() > 60_000;
                if now_away != away {
                    away = now_away;
                    let _ = app.emit_to("main", "island://away", away);
                }
            }
            std::thread::sleep(Duration::from_millis(if any_hover { 16 } else { 40 }));
        }
    });
}

fn targets_snapshot_buddy(state: &AppState) -> Option<crate::state::HitTarget> {
    state.targets.lock().unwrap().get("buddy").copied()
}

/// Whether the left mouse button is down right now (or was pressed since the last look).
#[cfg(windows)]
fn left_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    let s = unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) } as u16;
    s & 0x8001 != 0
}
#[cfg(not(windows))]
fn left_button_down() -> bool {
    false
}

#[tauri::command]
pub fn set_outside_watch(app: AppHandle, value: bool) {
    app.state::<AppState>().outside_watch.store(value, Ordering::Relaxed);
}

/// Milliseconds since the last keyboard or mouse input anywhere.
#[cfg(windows)]
fn idle_ms() -> u32 {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        if !GetLastInputInfo(&mut li).as_bool() {
            return 0;
        }
        GetTickCount().wrapping_sub(li.dwTime)
    }
}
#[cfg(not(windows))]
fn idle_ms() -> u32 {
    0
}

#[tauri::command]
pub fn set_notch_look(app: AppHandle, value: bool) {
    app.state::<AppState>().notch_look.store(value, Ordering::Relaxed);
}

#[tauri::command]
pub fn set_buddy_look(app: AppHandle, value: bool) {
    app.state::<AppState>().buddy_look.store(value, Ordering::Relaxed);
}

fn contains(r: HitRect, wx: i32, wy: i32, scale: f64, cx: i32, cy: i32, top_edge: bool) -> bool {
    if r.w <= 0.0 || r.h <= 0.0 {
        return false;
    }
    let left = wx as f64 + (r.x - PAD) * scale;
    let mut top = wy as f64 + (r.y - PAD).max(0.0) * scale;
    let right = wx as f64 + (r.x + r.w + PAD) * scale;
    let bottom = wy as f64 + (r.y + r.h + PAD) * scale;
    // Include the very top screen row so flinging the mouse to the top edge still hits the island.
    if top_edge && r.y <= 12.0 {
        top = top.min(wy as f64);
    }
    let (cx, cy) = (cx as f64, cy as f64);
    cx >= left && cx < right && cy >= top && cy < bottom
}

#[tauri::command]
pub fn set_hit_rect(window: WebviewWindow, rect: Option<HitRect>) {
    let app = window.app_handle();
    let state = app.state::<AppState>();
    let mut targets = state.targets.lock().unwrap();
    let t = targets.entry(window.label().to_string()).or_default();
    t.rect = rect;
    if t.geo.scale == 0.0 {
        if let (Ok(pos), Ok(dpi)) = (window.outer_position(), window.scale_factor()) {
            t.geo = crate::state::Geometry { x: pos.x, y: pos.y, scale: crate::window::page_scale(app, window.label(), dpi) };
        }
    }
}

#[tauri::command]
pub fn set_force_interactive(app: AppHandle, value: bool) {
    app.state::<AppState>().force_interactive.store(value, Ordering::Relaxed);
}
