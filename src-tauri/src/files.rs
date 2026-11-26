use serde::Serialize;
use std::path::Path;
use std::time::UNIX_EPOCH;
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMeta {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub is_dir: bool,
    pub size: u64,
    pub exists: bool,
    pub modified: Option<u64>,
}

#[tauri::command(async)]
pub fn file_meta(paths: Vec<String>) -> Vec<FileMeta> {
    paths
        .into_iter()
        .map(|path| {
            let p = Path::new(&path);
            let md = std::fs::metadata(p).ok();
            FileMeta {
                name: p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.clone()),
                ext: p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default(),
                is_dir: md.as_ref().map_or(false, |m| m.is_dir()),
                size: md.as_ref().map_or(0, |m| if m.is_dir() { 0 } else { m.len() }),
                exists: md.is_some(),
                modified: md
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64),
                path,
            }
        })
        .collect()
}

#[tauri::command]
pub fn open_path(app: AppHandle, path: String) -> Result<(), String> {
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reveal_path(app: AppHandle, path: String) -> Result<(), String> {
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    let allowed = url.starts_with("http://") || url.starts_with("https://") || url.starts_with("mailto:") || url.starts_with("ms-settings:");
    if !allowed {
        return Err("unsupported url".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextFile {
    pub text: String,
    pub size: u64,
    /// Only the first part was read (the file is big).
    pub truncated: bool,
    /// Looks like a binary file (image, exe…): nothing to show as text.
    pub binary: bool,
}

/// Reads a text file for the in-island viewer: at most 512 KB, and refuses binaries.
#[tauri::command(async)]
pub fn read_text_file(path: String) -> Result<TextFile, String> {
    use std::io::Read;
    const MAX: u64 = 512 * 1024;
    let mut f = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    let size = f.metadata().map(|m| m.len()).unwrap_or(0);
    let mut buf = Vec::with_capacity(size.min(MAX) as usize);
    f.by_ref().take(MAX).read_to_end(&mut buf).map_err(|e| e.to_string())?;
    let binary = buf.iter().take(8000).any(|&b| b == 0);
    Ok(TextFile { text: if binary { String::new() } else { String::from_utf8_lossy(&buf).into_owned() }, size, truncated: size > MAX, binary })
}

/// A small icon for drag previews of files that have no picture of their own (PDFs, docs…).
#[tauri::command]
pub fn drag_icon_path(app: AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("drag-icon.png");
    if !path.exists() {
        std::fs::write(&path, include_bytes!("../icons/64x64.png")).map_err(|e| e.to_string())?;
    }
    Ok(path.to_string_lossy().into_owned())
}

/// A real file to drag out for things that aren't files yet (a saved link → `.url` shortcut, a doc
/// → `.md`), so Explorer, chat apps and mail accept the drop. Kept in a temp folder.
#[tauri::command]
pub fn make_drag_file(name: String, content: String) -> Result<String, String> {
    let dir = std::env::temp_dir().join("my-island-drag");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let clean: String = name
        .chars()
        .map(|c| if r#"<>:"/\|?*"#.contains(c) || c.is_control() { ' ' } else { c })
        .collect::<String>()
        .trim()
        .chars()
        .take(80)
        .collect();
    let file = if clean.is_empty() { "Untitled".to_string() } else { clean };
    let path = dir.join(file);
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}
