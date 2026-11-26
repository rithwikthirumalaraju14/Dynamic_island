//! The agent dock: a small transparent window above the taskbar where your live coding agents'
//! pets stand, each with a speech bubble showing what it's doing. Like the desktop buddy, it's
//! click-through except over the pets (hit.rs), never hidden (parked off-screen instead, since
//! Tauri re-applies visibility it tracks), and created only when you turn it on.

use crate::state::{AppState, Geometry};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

pub const LABEL: &str = "agents";
/// Logical size: room for four pets with bubbles above them.
const W: f64 = 560.0;
const H: f64 = 190.0;
const PARK: PhysicalPosition<i32> = PhysicalPosition { x: -32000, y: -32000 };

/// Must match the main window's WebView2 args so all windows share one browser process.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,Translate,AutofillServerCommunication,MediaRouter --disable-background-networking --disable-component-update --disable-extensions --disable-sync --disable-default-apps --no-first-run --js-flags=--max-old-space-size=96 --renderer-process-limit=1";

fn build(app: &AppHandle) -> Result<WebviewWindow, String> {
    let win = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html#agents".into()))
        .title("Agent dock")
        .inner_size(W, H)
        .position(-32000.0, -32000.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .shadow(false)
        .focused(false)
        .visible(true)
        .visible_on_all_workspaces(true)
        .additional_browser_args(BROWSER_ARGS)
        .build()
        .map_err(|e| e.to_string())?;
    let _ = win.set_ignore_cursor_events(true);
    crate::window::apply_capture_privacy(&win, app.state::<AppState>().pet_capture_hidden.load(Ordering::Relaxed));
    // You can drag the dock anywhere: keep the click-through geometry in step with the window,
    // and tell the island where it ended up so it's remembered.
    let handle = app.clone();
    win.on_window_event(move |e| {
        if let WindowEvent::Moved(p) = e {
            if p.x <= -30000 {
                return; // parked
            }
            let scale = handle.get_webview_window(LABEL).and_then(|w| w.scale_factor().ok()).unwrap_or(1.0);
            handle.state::<AppState>().set_geometry(LABEL, Geometry { x: p.x, y: p.y, scale });
            let _ = handle.emit_to("main", "dock://moved", (p.x, p.y));
        }
    });
    Ok(win)
}

/// True if a saved spot is still on one of the monitors (it may have been unplugged).
fn on_screen(app: &AppHandle, x: i32, y: i32) -> bool {
    app.available_monitors().map(|ms| {
        ms.iter().any(|m| {
            let (p, s) = (m.position(), m.size());
            x >= p.x - 40 && y >= p.y - 40 && x < p.x + s.width as i32 - 80 && y < p.y + s.height as i32 - 80
        })
    }).unwrap_or(false)
}

/// Bottom-right of the island's monitor, just above the taskbar.
fn home_position(app: &AppHandle, win: &WebviewWindow) -> Option<(PhysicalPosition<i32>, f64)> {
    let main = crate::window::main_window(app)?;
    let mon = main.current_monitor().ok().flatten().or_else(|| main.primary_monitor().ok().flatten())?;
    let s = mon.scale_factor();
    let wa = mon.work_area();
    let size = win.outer_size().ok()?;
    let x = wa.position.x + wa.size.width as i32 - size.width as i32 - (16.0 * s) as i32;
    let y = wa.position.y + wa.size.height as i32 - size.height as i32;
    Some((PhysicalPosition::new(x, y), s))
}

/// Shows (true) or parks (false) the dock, at a remembered spot (`x`, `y`, physical px) if it's
/// still on screen, else bottom-right above the taskbar.
#[tauri::command]
pub async fn agent_dock_show(app: AppHandle, show: bool, x: Option<i32>, y: Option<i32>) -> Result<(), String> {
    let state = app.state::<AppState>();
    if !show {
        if let Some(win) = app.get_webview_window(LABEL) {
            let _ = win.set_ignore_cursor_events(true);
            let _ = win.set_position(PARK);
        }
        if let Some(t) = state.targets.lock().unwrap().get_mut(LABEL) {
            t.rect = None;
        }
        return Ok(());
    }
    let win = match app.get_webview_window(LABEL) {
        Some(w) => w,
        None => build(&app)?,
    };
    let saved = match (x, y) {
        (Some(x), Some(y)) if on_screen(&app, x, y) => Some(PhysicalPosition::new(x, y)),
        _ => None,
    };
    let scale = win.scale_factor().unwrap_or(1.0);
    if let Some(p) = saved.or_else(|| home_position(&app, &win).map(|(p, _)| p)) {
        let _ = win.set_position(p);
        state.set_geometry(LABEL, Geometry { x: p.x, y: p.y, scale });
    }
    Ok(())
}
