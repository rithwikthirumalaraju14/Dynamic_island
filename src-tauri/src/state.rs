use serde::Deserialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64};
use std::sync::Mutex;

/// Interactive rectangle in window-relative logical (CSS) pixels.
#[derive(Clone, Copy, Debug, Deserialize, Default, PartialEq)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Window origin (physical px) + scale factor, cached so the hit-test loop avoids IPC.
#[derive(Clone, Copy, Debug, Default)]
pub struct Geometry {
    pub x: i32,
    pub y: i32,
    pub scale: f64,
}

/// A click-through overlay window that only accepts the mouse inside `rect`.
#[derive(Clone, Copy, Debug, Default)]
pub struct HitTarget {
    pub rect: Option<HitRect>,
    pub geo: Geometry,
}

/// Where the desktop buddy lives: its monitor's origin/scale and work area (logical px, monitor-relative).
#[derive(Clone, Copy, Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuddyEnv {
    #[serde(skip)]
    pub mon_x: i32,
    #[serde(skip)]
    pub mon_y: i32,
    pub scale: f64,
    pub work_left: f64,
    pub work_top: f64,
    pub work_right: f64,
    pub work_bottom: f64,
    pub island_x: f64,
    /// True while the native drag loop is carrying the buddy (e.g. dragged out of the island).
    pub dragging: bool,
    /// The island's page zoom (see window.rs), so the pet finds its spot in the notch.
    pub zoom: f64,
}

pub struct AppState {
    pub targets: Mutex<HashMap<String, HitTarget>>,
    /// The window you were in when a shortcut opened the island (to hand focus back on close).
    pub prev_foreground: std::sync::atomic::AtomicIsize,
    pub force_interactive: AtomicBool,
    pub autohide_fullscreen: AtomicBool,
    pub clipboard_capture: AtomicBool,
    /// Also save copied images (screenshots, "Copy image") to clipboard history.
    pub clipboard_images: AtomicBool,
    /// The island has been closed and untouched for a while: background polling slows down.
    pub resting: AtomicBool,
    pub monitor_index: AtomicI32,
    /// Small window while collapsed. Off by default: resizing the window at the end of a
    /// collapse caused a visible one-frame "settle", and a static transparent window costs
    /// nothing to keep large.
    pub compact: AtomicBool,
    /// The window spans the monitor's whole width (big screenshot / clipboard lines at the top).
    pub wide: AtomicBool,
    pub buddy: Mutex<BuddyEnv>,
    pub buddy_dragging: AtomicBool,
    /// The pet is out on the desktop (window shown). False while parked/pre-warmed.
    pub buddy_active: AtomicBool,
    /// Bumped on every launch so a pending "destroy parked window" timer knows it's stale.
    pub buddy_gen: AtomicU64,
    /// "hop" | "held" — read by the buddy page when it boots after a launch.
    pub buddy_launch: Mutex<Option<String>>,
    /// Buddy position (logical) saved while it's moved off-screen for a fullscreen app.
    pub buddy_saved: Mutex<Option<(f64, f64)>>,
    pub notify_enabled: AtomicBool,
    /// "pending" | "allowed" | "denied" | "unavailable"
    pub notify_status: Mutex<&'static str>,
    /// Exclude windows from screen capture/sharing (still visible to the user).
    pub pet_capture_hidden: AtomicBool,
    pub island_capture_hidden: AtomicBool,
    /// Desktop pet's eyes follow the cursor (cursor position is streamed to it).
    pub buddy_look: AtomicBool,
    /// The living notch: stream the cursor and away-from-keyboard to the island.
    pub notch_look: AtomicBool,
    /// A hanging line is down: report a click anywhere outside the notch ("island://outside-click").
    pub outside_watch: AtomicBool,
    /// Where the island lives: 0 = top centre, 1 = left edge, 2 = right edge (the side deck).
    pub placement: std::sync::atomic::AtomicU8,
    /// Side deck: where the tab sits along the edge, 0 = top … 1 = bottom.
    pub side_pos: Mutex<f64>,
    /// …and how far that is from the window's middle (page px).
    pub side_shift: Mutex<f64>,
    /// How much the island's page is zoomed (1 = designed size). Picked to fit the screen
    /// (window.rs), so on a small or high-scale laptop the open panel doesn't take it over.
    pub ui_zoom: Mutex<f64>,
    /// Settings → Panel size: None = fit the screen automatically, else the chosen zoom.
    pub panel_pref: Mutex<Option<f64>>,
    /// Files sent from Explorer's right-click menu, until the island takes them.
    pub workshop_pending: Mutex<Vec<String>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            targets: Mutex::new(HashMap::new()),
            force_interactive: AtomicBool::new(false),
            prev_foreground: std::sync::atomic::AtomicIsize::new(0),
            autohide_fullscreen: AtomicBool::new(true),
            clipboard_capture: AtomicBool::new(true),
            clipboard_images: AtomicBool::new(true),
            resting: AtomicBool::new(false),
            monitor_index: AtomicI32::new(-1),
            compact: AtomicBool::new(false),
            wide: AtomicBool::new(false),
            buddy: Mutex::new(BuddyEnv::default()),
            buddy_dragging: AtomicBool::new(false),
            buddy_active: AtomicBool::new(false),
            buddy_gen: AtomicU64::new(0),
            buddy_launch: Mutex::new(None),
            buddy_saved: Mutex::new(None),
            notify_enabled: AtomicBool::new(true),
            notify_status: Mutex::new("pending"),
            pet_capture_hidden: AtomicBool::new(true),
            island_capture_hidden: AtomicBool::new(false),
            buddy_look: AtomicBool::new(true),
            notch_look: AtomicBool::new(false),
            outside_watch: AtomicBool::new(false),
            placement: std::sync::atomic::AtomicU8::new(0),
            side_pos: Mutex::new(0.5),
            side_shift: Mutex::new(0.0),
            ui_zoom: Mutex::new(1.0),
            panel_pref: Mutex::new(None),
            workshop_pending: Mutex::new(Vec::new()),
        }
    }
}

impl AppState {
    pub fn set_geometry(&self, label: &str, geo: Geometry) {
        self.targets.lock().unwrap().entry(label.to_string()).or_default().geo = geo;
    }
}
