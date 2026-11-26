mod agentdock;
mod agents;
mod asks;
mod connectors;
mod hook;
mod audio;
mod awake;
mod picker;
mod phone;
mod pdftools;
mod keys;
mod quick;
mod beta;
mod buddy;
mod calls;
mod bluetooth;
mod brightness;
mod clipboard;
mod textdrag;
mod srcapp;
mod drop;
mod files;
mod fullscreen;
mod hit;
pub mod license;
mod links;
mod media;
mod music;
mod notifications;
mod remote;
mod speech;
mod state;
mod stats;
mod window;
mod winsrc;
mod workshop;

use state::AppState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

fn shortcuts() -> [(Shortcut, &'static str); 10] {
    let ca = Some(Modifiers::CONTROL | Modifiers::ALT);
    let cas = Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT);
    [
        (Shortcut::new(ca, Code::Space), "toggle"),
        (Shortcut::new(ca, Code::KeyT), "todos"),
        (Shortcut::new(ca, Code::KeyP), "media:toggle"),
        (Shortcut::new(ca, Code::KeyB), "pet:roam"),
        (Shortcut::new(ca, Code::KeyM), "minimize"),
        // Teleprompter: start, or pause / resume, from any app (e.g. mid-call).
        (Shortcut::new(ca, Code::KeyR), "prompter:toggle"),
        // Music (Discover, or whatever plays): next, previous, like what's on, open Discover.
        // Not Ctrl+Alt+arrows: some graphics drivers turn the screen with those.
        (Shortcut::new(ca, Code::KeyN), "music:next"),
        (Shortcut::new(cas, Code::KeyN), "music:prev"),
        (Shortcut::new(cas, Code::KeyH), "music:like"),
        (Shortcut::new(ca, Code::KeyD), "discover"),
    ]
}

/// The hanging lines' shortcuts (screenshots, copied, both): you can change these in Settings, so
/// they're registered separately from the fixed ones above. Defaults: Ctrl+Alt+H / V / L.
static LINE_KEYS: std::sync::Mutex<Vec<(Shortcut, &'static str)>> = std::sync::Mutex::new(Vec::new());
const LINE_TARGETS: [&str; 4] = ["line:toggle", "clips:toggle", "lines:toggle", "color:pick"];

/// Register the three line shortcuts ("" = none). Returns, for each, why it couldn't be used.
fn apply_line_keys(app: &AppHandle, keys: [&str; 4]) -> Vec<Option<String>> {
    use std::str::FromStr;
    let gs = app.global_shortcut();
    let mut held = LINE_KEYS.lock().unwrap();
    for (sc, _) in held.drain(..) {
        let _ = gs.unregister(sc);
    }
    let fixed = shortcuts();
    keys.iter()
        .zip(LINE_TARGETS)
        .map(|(k, target)| {
            if k.trim().is_empty() {
                return None;
            }
            let sc = match Shortcut::from_str(k) {
                Ok(sc) => sc,
                Err(_) => return Some("That key can't be used".into()),
            };
            if fixed.iter().any(|(f, _)| *f == sc) || held.iter().any(|(h, _)| *h == sc) {
                return Some("Already used by My Island".into());
            }
            match gs.register(sc) {
                Ok(()) => {
                    held.push((sc, target));
                    None
                }
                Err(_) => Some("Another app is using it".into()),
            }
        })
        .collect()
}

#[tauri::command]
fn set_line_shortcuts(app: AppHandle, shots: String, clips: String, both: String, color: Option<String>) -> Vec<Option<String>> {
    apply_line_keys(&app, [&shots, &clips, &both, color.as_deref().unwrap_or("Ctrl+Alt+KeyK")])
}

fn open_module(app: &AppHandle, target: &str) {
    window::set_compact(app.clone(), false);
    if let Some(win) = window::main_window(app) {
        // Remember where you were, so closing the island hands the keyboard straight back.
        let prev = winsrc::foreground();
        let ours = win.hwnd().map(|h| h.0 as isize).unwrap_or(0);
        if prev != 0 && prev != ours {
            app.state::<AppState>().prev_foreground.store(prev, std::sync::atomic::Ordering::Relaxed);
        }
        window::show_no_activate(&win);
        let _ = win.set_ignore_cursor_events(false);
        let _ = win.set_focus();
    }
    let _ = app.emit("island://open", target);
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open island", true, Some("Ctrl+Alt+Space"))?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let roam = MenuItem::with_id(app, "pet-roam", "Let pet roam / call home", true, None::<&str>)?;
    let awake = MenuItem::with_id(app, "awake", "Keep awake on / off", true, None::<&str>)?;
    let color = MenuItem::with_id(app, "color", "Pick a colour", true, Some("Ctrl+Alt+K"))?;
    let reposition = MenuItem::with_id(app, "reposition", "Re-center island", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit My Island", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &settings, &roam, &awake, &color, &reposition, &sep, &quit])?;

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("app icon"))
        .tooltip("My Island")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => open_module(app, "toggle"),
            "settings" => open_module(app, "settings"),
            "reposition" => window::reposition(app),
            "awake" => {
                let _ = app.emit_to("main", "island://open", "awake:toggle");
            }
            "color" => {
                let _ = app.emit_to("main", "island://open", "color:pick");
            }
            "pet-roam" => {
                let _ = app.emit_to("main", "island://open", "pet:roam");
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                open_module(tray.app_handle(), "toggle");
            }
        })
        .build(app)?;
    Ok(())
}

/// Entry point for hook mode (`--hook <agent> --event <name>`), used by connected agents.
/// `my-island.exe --uninstall-cleanup`, run by the uninstaller: takes My Island back out of the
/// coding agents it was connected to (their hooks would otherwise keep calling a removed app).
/// Launch at startup is removed by the uninstaller itself.
pub fn uninstall_cleanup() {
    for a in connectors::agent_connections() {
        if a.connected {
            let _ = connectors::disconnect_agent(a.id);
        }
    }
    // The Workshop's entry in File Explorer's right-click menu.
    let _ = workshop::set_explorer_menu(false);
}

pub fn hook_main(args: &[String]) {
    hook::run(args)
}

pub fn run() {
    let gs = tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, sc, ev| {
            if ev.state() != ShortcutState::Pressed {
                return;
            }
            if let Some(target) = LINE_KEYS.lock().unwrap().iter().find(|(s, _)| s == sc).map(|(_, t)| *t) {
                let _ = app.emit("island://open", target);
                return;
            }
            if let Some((_, target)) = shortcuts().iter().find(|(s, _)| s == sc) {
                if matches!(*target, "media:toggle" | "music:next" | "music:prev" | "music:like" | "pet:roam" | "minimize" | "prompter:toggle" | "line:toggle" | "color:pick" | "clips:toggle") {
                    let _ = app.emit("island://open", *target);
                } else {
                    open_module(app, target);
                }
            }
        })
        .build();

    tauri::Builder::default()
        // A second copy hands over: files from Explorer's "Open in My Island Workshop", or just
        // "show me the island".
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            let files = workshop::files_from_args(&args);
            if files.is_empty() {
                return open_module(app, "toggle");
            }
            app.state::<AppState>().workshop_pending.lock().unwrap().extend(files);
            let _ = app.emit_to("main", "workshop://files", ());
            open_module(app, "workshop");
        }))
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(gs)
        .manage(AppState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            beta::enforce(&handle);
            // Launched from Explorer's right-click menu: the island picks the files up once it's ready.
            let args: Vec<String> = std::env::args().collect();
            app.state::<AppState>().workshop_pending.lock().unwrap().extend(workshop::files_from_args(&args));
            window::reposition(&handle);
            if let Some(win) = window::main_window(&handle) {
                let _ = win.set_ignore_cursor_events(true);
            }
            for (sc, _) in shortcuts() {
                if let Err(e) = app.global_shortcut().register(sc) {
                    eprintln!("shortcut registration failed: {e}");
                }
            }
            // Until the saved ones arrive from Settings.
            apply_line_keys(&handle, ["Ctrl+Alt+KeyH", "Ctrl+Alt+KeyV", "Ctrl+Alt+KeyL", "Ctrl+Alt+KeyK"]);
            build_tray(&handle)?;
            hit::spawn(handle.clone());
            keys::spawn(handle.clone());
            fullscreen::spawn(handle.clone());
            media::spawn(handle.clone());
            stats::spawn(handle.clone());
            clipboard::spawn(handle.clone());
            bluetooth::spawn(handle.clone());
            brightness::spawn(handle.clone());
            notifications::spawn(handle.clone());
            calls::spawn(handle.clone());
            agents::spawn(handle.clone());
            // Volume keys / the Windows flyout / device switches → the island's volume stays in sync.
            audio::spawn_watch(handle.clone());
            audio::spawn_meter(handle.clone());
            // Keep the hook launcher pointing at this executable (e.g. after installing a new build).
            let _ = connectors::refresh_hook_wrapper(false);
            Ok(())
        })
        .on_window_event(|win, ev| match ev {
            // A new display scale (or the island landing on another monitor): fit it again.
            WindowEvent::ScaleFactorChanged { .. } if win.label() == "main" => window::reposition(win.app_handle()),
            WindowEvent::ScaleFactorChanged { .. } | WindowEvent::Moved(_) => window::refresh_geometry(win),
            WindowEvent::Focused(false) if win.label() == "main" => {
                let _ = win.emit("island://blur", ());
            }
            WindowEvent::CloseRequested { api, .. } if win.label() == "main" => api.prevent_close(),
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            music::music_api,
            hit::set_hit_rect,
            hit::set_force_interactive,
            hit::set_outside_watch,
            window::list_monitors,
            window::set_monitor,
            window::set_memory_low,
            remote::remote_config,
            remote::license_check,
            window::set_compact,
            window::set_wide,
            set_line_shortcuts,
            window::set_panel_scale,
            window::fit_window,
            window::set_placement,
            window::set_side_pos,
            window::side_drag,
            window::side_drag_start,
            window::side_shift,
            window::quit_app,
            workshop::workshop_probe,
            workshop::workshop_run,
            workshop::workshop_qr,
            workshop::workshop_undo,
            workshop::set_explorer_menu,
            workshop::workshop_take_pending,
            window::set_visible,
            window::focus_island,
            fullscreen::set_autohide_fullscreen,
            media::media_control,
            audio::get_volume,
            audio::set_volume,
            audio::set_mute,
            audio::set_audio_meter,
            clipboard::set_clipboard_capture,
            bluetooth::bluetooth_devices,
            brightness::get_brightness,
            brightness::set_brightness,
            clipboard::set_clipboard_images,
            clipboard::clip_copy_image,
            clipboard::clip_prune_images,
            links::fetch_link_meta,
            files::file_meta,
            files::open_path,
            files::read_text_file,
            files::drag_icon_path,
            files::make_drag_file,
            textdrag::drag_text,
            files::reveal_path,
            files::open_url,
            buddy::buddy_prepare,
            buddy::buddy_open,
            buddy::buddy_take_launch,
            buddy::buddy_env,
            buddy::buddy_park,
            buddy::buddy_move,
            buddy::buddy_drag,
            buddy::buddy_pos,
            window::set_capture_privacy,
            window::idle_seconds,
            notifications::notify_status,
            notifications::set_notify_enabled,
            agents::claude_code_connected,
            agents::connect_claude_code,
            connectors::agent_connections,
            asks::answer_agent,
            winsrc::restore_focus,
            speech::speech_listen,
            speech::speech_stop,
            agents::agent_transcript_state,
            agentdock::agent_dock_show,
            connectors::connect_agent,
            connectors::disconnect_agent,
            winsrc::focus_source_window,
            hit::set_buddy_look,
            hit::set_notch_look,
            awake::set_keep_awake,
            keys::lock_keys,
            quick::mic_muted,
            quick::toggle_mic,
            quick::quick_action,
            picker::color_pick_start,
            picker::color_pick_info,
            picker::color_pick_pixels,
            picker::color_pick_ready,
            picker::color_pick_done,
            picker::color_pick_failed,
            phone::phone_share,
            phone::phone_texts,
            phone::phone_stop,
            phone::phone_allow,
            beta::beta_info,
            drop::init_drop_target,
        ])
        .run(tauri::generate_context!())
        .expect("error while running My Island");
}
