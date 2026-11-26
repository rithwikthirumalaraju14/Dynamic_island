use crate::state::AppState;
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const MAX_LEN: usize = 100_000;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClipEvent {
    pub text: Option<String>,
    pub files: Vec<String>,
    pub image: Option<ClipImage>,
    /// The app it was copied from, and that app's icon (a PNG path).
    pub source: Option<String>,
    pub source_icon: Option<String>,
}

/** A copied image, saved as a PNG in the app's data folder. */
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClipImage {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub hash: String,
}

/// Largest image we keep (bigger copies are skipped rather than eating disk).
const MAX_PIXELS: usize = 8192 * 8192;

fn clips_dir(app: &AppHandle) -> Option<std::path::PathBuf> {
    let dir = app.path().app_local_data_dir().ok()?.join("clips");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir)
}

/// A small copy next to a saved image (`<hash>.thumb.png`, at most 320px): cards and icons show
/// this, so a dozen screenshots don't each sit in memory at full size.
fn thumb_path(full: &std::path::Path) -> std::path::PathBuf {
    full.with_extension("thumb.png")
}

fn write_thumb(img: &image::RgbaImage, full: &std::path::Path) {
    let (w, h) = img.dimensions();
    let scale = (320.0 / w.max(h) as f32).min(1.0);
    let small = image::imageops::thumbnail(img, ((w as f32 * scale) as u32).max(1), ((h as f32 * scale) as u32).max(1));
    let _ = small.save_with_format(thumb_path(full), image::ImageFormat::Png);
}

/// Writes the clipboard's image as `clips/<hash>.png` (once per distinct image).
fn save_image(app: &AppHandle, img: arboard::ImageData) -> Option<ClipImage> {
    use std::hash::{Hash, Hasher};
    if img.width * img.height > MAX_PIXELS || img.bytes.is_empty() {
        return None;
    }
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (img.width, img.height).hash(&mut h);
    img.bytes.hash(&mut h);
    let hash = format!("{:016x}", h.finish());
    let path = clips_dir(app)?.join(format!("{hash}.png"));
    if !path.exists() {
        let buf = image::RgbaImage::from_raw(img.width as u32, img.height as u32, img.bytes.into_owned())?;
        buf.save_with_format(&path, image::ImageFormat::Png).ok()?;
        write_thumb(&buf, &path);
    }
    Some(ClipImage { path: path.to_string_lossy().into_owned(), width: img.width as u32, height: img.height as u32, hash })
}

#[cfg(windows)]
mod imp {
    use windows::core::w;
    use windows::Win32::System::DataExchange::{GetClipboardSequenceNumber, IsClipboardFormatAvailable, RegisterClipboardFormatW};

    pub fn sequence() -> u32 {
        unsafe { GetClipboardSequenceNumber() }
    }

    /// The DWORD stored under a clipboard format, if the clipboard has it.
    unsafe fn dword(fmt: u32) -> Option<u32> {
        use windows::Win32::Foundation::HGLOBAL;
        use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
        use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
        IsClipboardFormatAvailable(fmt).ok()?;
        OpenClipboard(None).ok()?;
        let v = GetClipboardData(fmt).ok().and_then(|h| {
            let g = HGLOBAL(h.0);
            let p = GlobalLock(g) as *const u32;
            let v = (!p.is_null()).then(|| *p);
            let _ = GlobalUnlock(g);
            v
        });
        let _ = CloseClipboard();
        v
    }

    /// Password managers mark secrets so clipboard tools skip them: the "exclude" format, or
    /// history/cloud flags set to 0. (The Snipping Tool sets those flags to 1, which is allowed.)
    pub fn is_sensitive() -> bool {
        unsafe {
            let exclude = RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
            if IsClipboardFormatAvailable(exclude).is_ok() {
                return true;
            }
            let history = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
            let cloud = RegisterClipboardFormatW(w!("CanUploadToCloudClipboard"));
            dword(history) == Some(0) || (IsClipboardFormatAvailable(history).is_err() && dword(cloud) == Some(0))
        }
    }
}

pub fn spawn(app: AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        let mut last_seq = imp::sequence();
        let mut last_text = String::new();
        let mut last_image = String::new();
        let mut cb: Option<arboard::Clipboard> = None;
        loop {
            std::thread::sleep(Duration::from_millis(450));
            let seq = imp::sequence();
            if seq == last_seq {
                continue;
            }
            last_seq = seq;
            if !app.state::<AppState>().clipboard_capture.load(Ordering::Relaxed) || imp::is_sensitive() {
                continue;
            }
            if cb.is_none() {
                cb = arboard::Clipboard::new().ok();
            }
            let Some(clip) = cb.as_mut() else { continue };
            // Where it was copied from: the app in front right now.
            let src = crate::srcapp::current(&app);

            let files = clip.get().file_list().unwrap_or_default();
            if !files.is_empty() {
                // The Snipping Tool puts the picture *and* its saved file on the clipboard, often
                // in two updates: keep it as one image (the hash dedupes the second update).
                let images_on = app.state::<AppState>().clipboard_images.load(Ordering::Relaxed);
                let is_pic = |p: &std::path::Path| p.extension().map(|e| matches!(e.to_string_lossy().to_lowercase().as_str(), "png" | "jpg" | "jpeg" | "bmp" | "gif" | "webp")).unwrap_or(false);
                if images_on && files.len() == 1 && is_pic(&files[0]) {
                    let img = clip.get_image().ok().or_else(|| {
                        let rgba = image::open(&files[0]).ok()?.into_rgba8();
                        let (w, h) = rgba.dimensions();
                        Some(arboard::ImageData { width: w as usize, height: h as usize, bytes: rgba.into_raw().into() })
                    });
                    if let Some(saved) = img.and_then(|i| save_image(&app, i)) {
                        if saved.hash != last_image {
                            last_image = saved.hash.clone();
                            let _ = app.emit("clipboard://changed", ClipEvent { text: None, files: vec![], image: Some(saved), source: src.as_ref().map(|s| s.name.clone()), source_icon: src.as_ref().and_then(|s| s.icon.clone()) });
                        }
                        continue;
                    }
                }
                let files = files.into_iter().map(|p| p.to_string_lossy().into_owned()).collect();
                let _ = app.emit("clipboard://changed", ClipEvent { text: None, files, image: None, source: None, source_icon: None });
                continue;
            }
            // Text wins when both are there (Word and Excel put a picture next to copied text);
            // an image on its own (a screenshot, "Copy image") is saved as a PNG.
            let text = clip.get_text().unwrap_or_default();
            if text.trim().is_empty() {
                if !app.state::<AppState>().clipboard_images.load(Ordering::Relaxed) {
                    continue;
                }
                // The app that copied may still hold the clipboard for a moment: try a few times.
                let img = (0..4).find_map(|n| {
                    if n > 0 {
                        std::thread::sleep(Duration::from_millis(150));
                    }
                    clip.get_image().ok()
                });
                if let Some(img) = img {
                    if let Some(saved) = save_image(&app, img) {
                        if saved.hash != last_image {
                            last_image = saved.hash.clone();
                            let _ = app.emit("clipboard://changed", ClipEvent { text: None, files: vec![], image: Some(saved), source: src.as_ref().map(|s| s.name.clone()), source_icon: src.as_ref().and_then(|s| s.icon.clone()) });
                        }
                    }
                }
                continue;
            }
            if text == last_text {
                continue;
            }
            last_text = text.clone();
            let text = if text.len() > MAX_LEN {
                let mut end = MAX_LEN;
                while !text.is_char_boundary(end) {
                    end -= 1;
                }
                text[..end].to_string()
            } else {
                text
            };
            let _ = app.emit("clipboard://changed", ClipEvent { text: Some(text), files: vec![], image: None, source: src.as_ref().map(|s| s.name.clone()), source_icon: src.as_ref().and_then(|s| s.icon.clone()) });
        }
    });
    #[cfg(not(windows))]
    let _ = app;
}

#[tauri::command]
pub fn set_clipboard_capture(app: AppHandle, value: bool) {
    app.state::<AppState>().clipboard_capture.store(value, Ordering::Relaxed);
}

#[tauri::command]
pub fn set_clipboard_images(app: AppHandle, value: bool) {
    app.state::<AppState>().clipboard_images.store(value, Ordering::Relaxed);
}

/// Puts a saved clipboard image back on the clipboard.
#[tauri::command]
pub fn clip_copy_image(path: String) -> Result<(), String> {
    let img = image::open(&path).map_err(|e| e.to_string())?.into_rgba8();
    let (w, h) = img.dimensions();
    let data = arboard::ImageData { width: w as usize, height: h as usize, bytes: std::borrow::Cow::Owned(img.into_raw()) };
    arboard::Clipboard::new().and_then(|mut c| c.set_image(data)).map_err(|e| e.to_string())
}

/// Deletes saved clipboard images that are no longer in the history.
#[tauri::command(async)]
pub fn clip_prune_images(app: AppHandle, keep: Vec<String>) -> usize {
    let Some(dir) = clips_dir(&app) else { return 0 };
    // Images saved before thumbnails existed get one now.
    for k in &keep {
        let full = std::path::Path::new(k);
        if full.exists() && !thumb_path(full).exists() {
            if let Ok(img) = image::open(full) {
                write_thumb(&img.into_rgba8(), full);
            }
        }
    }
    let keep: std::collections::HashSet<String> = keep
        .iter()
        .flat_map(|p| [p.to_lowercase(), thumb_path(std::path::Path::new(p)).to_string_lossy().to_lowercase()])
        .collect();
    let mut removed = 0;
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = entry.path();
        if p.extension().is_some_and(|e| e == "png") && !keep.contains(&p.to_string_lossy().to_lowercase()) && std::fs::remove_file(&p).is_ok() {
            removed += 1;
        }
    }
    removed
}
