//! The Workshop: everyday file jobs people used to do on websites, done on this PC instead
//! (nothing is uploaded). Shrink and convert images, HEIC to JPG, images to PDF, shrink /
//! merge / split PDFs, PDF pages to images, text from images (OCR) and QR codes.
//!
//! Results are saved next to the original (or a folder chosen in Settings) under a new name;
//! nothing is ever overwritten. A "shrunk" file that came out no smaller is thrown away and
//! reported, so a result is always worth keeping.

use image::{DynamicImage, GenericImageView, ImageFormat};
use serde::{Deserialize, Serialize};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

// ───────────────────────── job description ─────────────────────────

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Options {
    /// Where results go: None = next to the original.
    pub out_dir: Option<String>,
    /// Shrink: "small" | "balanced" | "best" | "target".
    pub preset: Option<String>,
    /// Shrink to under this many bytes (preset "target").
    pub target_bytes: Option<u64>,
    /// Shrink: keep PNG as PNG even when JPG would be much smaller.
    pub keep_format: bool,
    /// Convert / images → PDF: JPEG quality 1–100.
    pub quality: Option<u8>,
    /// Convert / PDF → images: "png" | "jpg" | "webp".
    pub format: Option<String>,
    /// PDF → images: resolution.
    pub dpi: Option<u32>,
    /// Split: "1-3, 5" pulls those pages into one PDF; empty = every page on its own.
    pub pages: Option<String>,
    /// QR: the text to encode. Watermark: its text. Protect / unlock: the password. Web → PDF: the link.
    pub text: Option<String>,
    /// Rotate: degrees clockwise (90, 180, 270).
    pub angle: Option<i32>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: String,
    pub action: String,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default)]
    pub options: Options,
}

#[derive(Serialize, Debug, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Output {
    pub path: String,
    pub bytes: u64,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct JobResult {
    pub id: String,
    pub outputs: Vec<Output>,
    /// Total size of the inputs that produced outputs, and of those outputs.
    pub before: u64,
    pub after: u64,
    /// OCR / QR results.
    pub text: Option<String>,
    /// A one-line note for the result card ("Already as small as it gets").
    pub note: Option<String>,
    /// Files that couldn't be done, with why.
    pub skipped: Vec<(String, String)>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    id: String,
    /// Files done; fractional while a long one (a video) is part-way.
    done: f64,
    total: usize,
    file: String,
}

/// What a file is, for picking the actions that fit it.
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    pub path: String,
    pub name: String,
    /// "image" | "pdf" | "video" | "office" | "web" | "other"
    pub kind: &'static str,
    pub ext: String,
    pub bytes: u64,
    /// PDFs: how many pages (None when it's too big to count quickly, or locked).
    pub pages: Option<u32>,
    /// PDFs: locked with a password.
    pub locked: bool,
}

/// Videos Windows can read without extra codecs (others may still work).
const VIDEO_EXT: &[&str] = &["mp4", "mov", "m4v", "avi", "wmv", "3gp", "mkv", "webm", "mts", "m2ts"];
/// Documents Office (or LibreOffice) can turn into PDFs.
const OFFICE_EXT: &[&str] = &["doc", "docx", "docm", "rtf", "odt", "txt", "xls", "xlsx", "xlsm", "csv", "ods", "ppt", "pptx", "pps", "ppsx", "odp"];
const IMAGE_EXT: &[&str] = &["jpg", "jpeg", "jfif", "png", "webp", "gif", "bmp", "tif", "tiff", "ico", "heic", "heif", "avif", "dng"];

fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

fn kind_of(p: &Path) -> &'static str {
    let e = ext_of(p);
    if e == "pdf" {
        "pdf"
    } else if IMAGE_EXT.contains(&e.as_str()) {
        "image"
    } else if VIDEO_EXT.contains(&e.as_str()) {
        "video"
    } else if OFFICE_EXT.contains(&e.as_str()) {
        "office"
    } else if e == "html" || e == "htm" || e == "mhtml" {
        "web"
    } else {
        "other"
    }
}

fn size_of(p: &Path) -> u64 {
    std::fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

#[tauri::command]
pub fn workshop_probe(files: Vec<String>) -> Vec<Probe> {
    files
        .into_iter()
        .map(|f| {
            let p = PathBuf::from(&f);
            let kind = kind_of(&p);
            let locked = kind == "pdf" && crate::pdftools::is_locked(&p);
            let pages = if kind == "pdf" && !locked { crate::pdftools::page_count(&p) } else { None };
            Probe { name: p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), kind, ext: ext_of(&p), bytes: size_of(&p), pages, locked, path: f }
        })
        .collect()
}

// ───────────────────────── naming ─────────────────────────

/// `dir/stem<suffix>.ext`, or `… (2).ext`, `… (3).ext` if that exists: never overwrite.
pub(crate) fn unique(dir: &Path, stem: &str, suffix: &str, ext: &str) -> PathBuf {
    let first = dir.join(format!("{stem}{suffix}.{ext}"));
    if !first.exists() {
        return first;
    }
    (2..10_000).map(|n| dir.join(format!("{stem}{suffix} ({n}).{ext}"))).find(|p| !p.exists()).unwrap_or(first)
}

pub(crate) fn out_dir(src: &Path, opts: &Options) -> PathBuf {
    match &opts.out_dir {
        Some(d) if !d.trim().is_empty() => {
            let d = PathBuf::from(d);
            let _ = std::fs::create_dir_all(&d);
            d
        }
        _ => src.parent().map(Path::to_path_buf).unwrap_or_else(std::env::temp_dir),
    }
}

pub(crate) fn stem_of(p: &Path) -> String {
    p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "file".into())
}

// ───────────────────────── images: read ─────────────────────────

/// Opens an image the right way up. The common formats are read directly; anything else
/// (HEIC from iPhones, AVIF, camera RAW) goes through Windows' own decoders, which are there
/// once the free HEIF / AV1 / RAW extensions are installed.
pub fn load_image(p: &Path) -> Result<DynamicImage, String> {
    use image::ImageDecoder;
    let direct = image::ImageReader::open(p).map_err(|e| e.to_string()).and_then(|r| r.with_guessed_format().map_err(|e| e.to_string())).and_then(|r| {
        let mut dec = r.into_decoder().map_err(|e| e.to_string())?;
        let orient = dec.orientation().ok();
        let mut img = DynamicImage::from_decoder(dec).map_err(|e| e.to_string())?;
        if let Some(o) = orient {
            img.apply_orientation(o);
        }
        Ok(img)
    });
    match direct {
        Ok(img) => Ok(img),
        Err(first) => {
            #[cfg(windows)]
            {
                wic::decode(p).map_err(|e| {
                    let ext = ext_of(p);
                    if ext == "heic" || ext == "heif" {
                        "Windows can't open HEIC photos yet: install \"HEIF Image Extensions\" and \"HEVC Video Extensions\" from the Microsoft Store.".to_string()
                    } else if ext == "avif" {
                        "Windows can't open AVIF yet: install \"AV1 Video Extension\" from the Microsoft Store.".to_string()
                    } else {
                        format!("Couldn't read this picture ({first}; {e})")
                    }
                })
            }
            #[cfg(not(windows))]
            Err(first)
        }
    }
}

fn has_alpha(img: &DynamicImage) -> bool {
    if !img.color().has_alpha() {
        return false;
    }
    img.to_rgba8().pixels().any(|p| p.0[3] < 255)
}

/// Longest side at most `max` (no upscaling).
fn fit(img: DynamicImage, max: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    if max == 0 || w.max(h) <= max {
        return img;
    }
    img.resize(max, max, image::imageops::FilterType::Lanczos3)
}

// ───────────────────────── images: write ─────────────────────────

/// JPEG bytes. Transparent areas become white (JPEG has no transparency).
fn jpeg_bytes(img: &DynamicImage, quality: u8) -> Result<Vec<u8>, String> {
    let rgb = if img.color().has_alpha() {
        let rgba = img.to_rgba8();
        let mut out = image::RgbImage::new(rgba.width(), rgba.height());
        for (o, p) in out.pixels_mut().zip(rgba.pixels()) {
            let a = p.0[3] as u32;
            for c in 0..3 {
                o.0[c] = ((p.0[c] as u32 * a + 255 * (255 - a)) / 255) as u8;
            }
        }
        DynamicImage::ImageRgb8(out)
    } else if matches!(img, DynamicImage::ImageLuma8(_)) {
        img.clone()
    } else {
        DynamicImage::ImageRgb8(img.to_rgb8())
    };
    let mut buf = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, quality.clamp(1, 100)).encode_image(&rgb).map_err(|e| e.to_string())?;
    Ok(buf)
}

fn png_bytes(img: &DynamicImage) -> Result<Vec<u8>, String> {
    use image::codecs::png::{CompressionType, FilterType, PngEncoder};
    let mut buf = Vec::new();
    img.write_with_encoder(PngEncoder::new_with_quality(&mut buf, CompressionType::Best, FilterType::Adaptive)).map_err(|e| e.to_string())?;
    Ok(buf)
}

fn webp_bytes(img: &DynamicImage) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    let rgba = DynamicImage::ImageRgba8(img.to_rgba8());
    rgba.write_with_encoder(image::codecs::webp::WebPEncoder::new_lossless(&mut buf)).map_err(|e| e.to_string())?;
    Ok(buf)
}

pub(crate) fn write(path: &Path, bytes: &[u8]) -> Result<u64, String> {
    std::fs::write(path, bytes).map_err(|e| format!("Couldn't save {}: {e}", path.display()))?;
    Ok(bytes.len() as u64)
}

/// Shrink settings: longest side and JPEG quality.
fn shrink_preset(name: &str) -> (u32, u8) {
    match name {
        "small" => (1600, 62),
        "best" => (0, 86),
        _ => (2560, 76),
    }
}

/// JPEG under `target` bytes: the highest quality that fits, then smaller sizes if even low
/// quality is too big.
fn jpeg_under(img: &DynamicImage, target: u64) -> Result<Vec<u8>, String> {
    let mut img = fit(img.clone(), 4096);
    loop {
        let (mut lo, mut hi, mut best) = (30u8, 92u8, None::<Vec<u8>>);
        while lo <= hi {
            let q = (lo + hi) / 2;
            let b = jpeg_bytes(&img, q)?;
            if b.len() as u64 <= target {
                best = Some(b);
                lo = q + 1;
            } else {
                if q == 0 {
                    break;
                }
                hi = q - 1;
            }
        }
        if let Some(b) = best {
            return Ok(b);
        }
        let (w, h) = img.dimensions();
        if w.max(h) < 320 {
            return jpeg_bytes(&img, 30);
        }
        img = img.resize((w as f32 * 0.8) as u32, (h as f32 * 0.8) as u32, image::imageops::FilterType::Lanczos3);
    }
}

fn shrink_image(src: &Path, opts: &Options) -> Result<(PathBuf, u64), String> {
    let img = load_image(src)?;
    let preset = opts.preset.clone().unwrap_or_else(|| "balanced".into());
    let dir = out_dir(src, opts);
    let stem = stem_of(src);
    let ext = ext_of(src);
    let alpha = has_alpha(&img);
    // Transparent pictures stay PNG; PNG photos become JPG unless "keep format" is on.
    let as_png = alpha || (ext == "png" && opts.keep_format);
    let (bytes, out_ext) = if preset == "target" {
        let target = opts.target_bytes.unwrap_or(1_000_000).max(20_000);
        if as_png {
            (png_bytes(&fit(img, 1600))?, "png")
        } else {
            (jpeg_under(&img, target)?, "jpg")
        }
    } else {
        let (max, q) = shrink_preset(&preset);
        let img = fit(img, max);
        if as_png {
            (png_bytes(&img)?, "png")
        } else {
            (jpeg_bytes(&img, q)?, "jpg")
        }
    };
    let out = unique(&dir, &stem, "-small", out_ext);
    Ok((out.clone(), write(&out, &bytes)?))
}

fn convert_image(src: &Path, opts: &Options) -> Result<(PathBuf, u64), String> {
    let img = load_image(src)?;
    let to = opts.format.clone().unwrap_or_else(|| "png".into());
    let dir = out_dir(src, opts);
    let stem = stem_of(src);
    let (bytes, ext) = match to.as_str() {
        "jpg" | "jpeg" => (jpeg_bytes(&img, opts.quality.unwrap_or(90))?, "jpg"),
        "webp" => (webp_bytes(&img)?, "webp"),
        "bmp" => {
            let mut buf = Vec::new();
            DynamicImage::ImageRgb8(img.to_rgb8()).write_to(&mut Cursor::new(&mut buf), ImageFormat::Bmp).map_err(|e| e.to_string())?;
            (buf, "bmp")
        }
        _ => (png_bytes(&img)?, "png"),
    };
    // Same extension as the source (e.g. PNG → PNG to strip metadata): keep it apart by name.
    let suffix = if ext == ext_of(src) || (ext == "jpg" && ext_of(src) == "jpeg") { "-converted" } else { "" };
    let out = unique(&dir, &stem, suffix, ext);
    Ok((out.clone(), write(&out, &bytes)?))
}

// ───────────────────────── PDFs ─────────────────────────

use lopdf::{dictionary, Document, Object, ObjectId, Stream};

pub(crate) fn load_pdf(p: &Path) -> Result<Document, String> {
    let doc = Document::load(p).map_err(|e| format!("Couldn't read this PDF ({e})"))?;
    if doc.is_encrypted() {
        return Err("This PDF is password-protected.".into());
    }
    Ok(doc)
}

/// Number of colour channels of an image's colour space, or None when we shouldn't touch it.
fn channels(doc: &Document, cs: &Object) -> Option<u8> {
    match cs {
        Object::Name(n) if n == b"DeviceRGB" => Some(3),
        Object::Name(n) if n == b"DeviceGray" => Some(1),
        Object::Reference(id) => doc.get_object(*id).ok().and_then(|o| channels(doc, o)),
        Object::Array(a) if a.first().and_then(|o| o.as_name().ok()) == Some(b"ICCBased") => {
            let n = a.get(1).and_then(|r| r.as_reference().ok()).and_then(|id| doc.get_object(id).ok()).and_then(|o| o.as_stream().ok()).and_then(|s| s.dict.get(b"N").ok()).and_then(|n| n.as_i64().ok());
            match n {
                Some(3) => Some(3),
                Some(1) => Some(1),
                _ => None,
            }
        }
        _ => None,
    }
}

/// Shrinks a PDF by re-saving the pictures inside it smaller (where most of a PDF's size is,
/// especially scans), then compressing everything else. Text stays sharp and selectable.
fn shrink_pdf(src: &Path, opts: &Options) -> Result<(PathBuf, u64), String> {
    let mut doc = load_pdf(src)?;
    let (max, q) = match opts.preset.as_deref().unwrap_or("balanced") {
        "small" => (1100u32, 50u8),
        "best" => (2400, 80),
        _ => (1600, 65),
    };
    // Masks (transparency) of other pictures are left alone: lossy masks show halos.
    let mut masks = std::collections::HashSet::new();
    for o in doc.objects.values() {
        if let Ok(s) = o.as_stream() {
            for key in [b"SMask".as_slice(), b"Mask".as_slice()] {
                if let Ok(Object::Reference(id)) = s.dict.get(key) {
                    masks.insert(*id);
                }
            }
        }
    }
    let ids: Vec<ObjectId> = doc.objects.keys().copied().collect();
    for id in ids {
        if masks.contains(&id) {
            continue;
        }
        let Some(Object::Stream(s)) = doc.objects.get(&id) else { continue };
        if s.dict.get(b"Subtype").and_then(|o| o.as_name()).ok() != Some(b"Image".as_slice()) {
            continue;
        }
        if s.dict.has(b"Decode") || s.dict.has(b"ImageMask") || s.dict.has(b"SMask") || s.dict.has(b"Mask") {
            continue;
        }
        let filters: Vec<Vec<u8>> = match s.dict.get(b"Filter") {
            Ok(Object::Name(n)) => vec![n.clone()],
            Ok(Object::Array(a)) => a.iter().filter_map(|o| o.as_name().ok().map(|n| n.to_vec())).collect(),
            _ => vec![],
        };
        let Some(ch) = s.dict.get(b"ColorSpace").ok().and_then(|cs| channels(&doc, cs)) else { continue };
        let bpc = s.dict.get(b"BitsPerComponent").and_then(|o| o.as_i64()).unwrap_or(8);
        let (w, h) = (s.dict.get(b"Width").and_then(|o| o.as_i64()).unwrap_or(0) as u32, s.dict.get(b"Height").and_then(|o| o.as_i64()).unwrap_or(0) as u32);
        if w < 64 || h < 64 || bpc != 8 {
            continue;
        }
        let old_len = s.content.len();
        let img = if filters == [b"DCTDecode".to_vec()] {
            image::load_from_memory_with_format(&s.content, ImageFormat::Jpeg).ok()
        } else if filters == [b"FlateDecode".to_vec()] && !s.dict.has(b"DecodeParms") {
            s.decompressed_content().ok().and_then(|raw| {
                if ch == 3 {
                    image::RgbImage::from_raw(w, h, raw).map(DynamicImage::ImageRgb8)
                } else {
                    image::GrayImage::from_raw(w, h, raw).map(DynamicImage::ImageLuma8)
                }
            })
        } else {
            None
        };
        let Some(img) = img else { continue };
        let img = fit(img, max);
        let Ok(bytes) = jpeg_bytes(&img, q) else { continue };
        if bytes.len() as f64 > old_len as f64 * 0.9 {
            continue;
        }
        let (nw, nh) = img.dimensions();
        if let Some(Object::Stream(s)) = doc.objects.get_mut(&id) {
            s.dict.set("Width", nw as i64);
            s.dict.set("Height", nh as i64);
            s.dict.set("BitsPerComponent", 8);
            s.dict.set("ColorSpace", if matches!(img, DynamicImage::ImageLuma8(_)) { "DeviceGray" } else { "DeviceRGB" });
            s.dict.set("Filter", "DCTDecode");
            s.dict.remove(b"DecodeParms");
            s.set_content(bytes);
        }
    }
    doc.compress();
    doc.prune_objects();
    let out = unique(&out_dir(src, opts), &stem_of(src), "-small", "pdf");
    let mut buf = Vec::new();
    doc.save_to(&mut buf).map_err(|e| e.to_string())?;
    Ok((out.clone(), write(&out, &buf)?))
}

/// Copies page attributes a page inherits from its parents (resources, page size, rotation)
/// onto the page itself, so it keeps them when it moves to another document.
pub(crate) fn pin_inherited(doc: &mut Document, page: ObjectId) {
    const KEYS: [&[u8]; 4] = [b"Resources", b"MediaBox", b"CropBox", b"Rotate"];
    let mut found: Vec<(&[u8], Object)> = Vec::new();
    let mut parent = doc.get_dictionary(page).ok().and_then(|d| d.get(b"Parent").ok()).and_then(|p| p.as_reference().ok());
    let own: Vec<bool> = KEYS.iter().map(|k| doc.get_dictionary(page).map(|d| d.has(k)).unwrap_or(true)).collect();
    let mut guard = 0;
    while let Some(pid) = parent {
        guard += 1;
        if guard > 64 {
            break;
        }
        let Ok(d) = doc.get_dictionary(pid) else { break };
        for (i, k) in KEYS.iter().enumerate() {
            if !own[i] && !found.iter().any(|(fk, _)| fk == k) {
                if let Ok(v) = d.get(k) {
                    found.push((k, v.clone()));
                }
            }
        }
        parent = d.get(b"Parent").ok().and_then(|p| p.as_reference().ok());
    }
    if let Ok(d) = doc.get_dictionary_mut(page) {
        for (k, v) in found {
            d.set(k.to_vec(), v);
        }
    }
}

/// One PDF from several, pages in the order given.
fn merge_pdfs(files: &[PathBuf], opts: &Options) -> Result<(PathBuf, u64), String> {
    let mut base = load_pdf(&files[0])?;
    let base_pages_id = base.catalog().and_then(|c| c.get(b"Pages")).and_then(|p| p.as_reference()).map_err(|e| e.to_string())?;
    for p in base.get_pages().values().copied().collect::<Vec<_>>() {
        pin_inherited(&mut base, p);
    }
    let mut kids: Vec<Object> = base.get_pages().values().map(|id| Object::Reference(*id)).collect();
    for f in &files[1..] {
        let mut doc = load_pdf(f)?;
        doc.renumber_objects_with(base.max_id + 1);
        let pages: Vec<ObjectId> = doc.get_pages().values().copied().collect();
        for p in &pages {
            pin_inherited(&mut doc, *p);
        }
        base.max_id = base.max_id.max(doc.max_id);
        for (id, obj) in std::mem::take(&mut doc.objects) {
            base.objects.insert(id, obj);
        }
        for p in pages {
            if let Ok(d) = base.get_dictionary_mut(p) {
                d.set("Parent", base_pages_id);
            }
            kids.push(Object::Reference(p));
        }
    }
    // The root page list now holds every page directly (inherited attributes are pinned).
    let count = kids.len() as i64;
    for id in base.get_pages().values().copied().collect::<Vec<_>>() {
        if let Ok(d) = base.get_dictionary_mut(id) {
            d.set("Parent", base_pages_id);
        }
    }
    if let Ok(d) = base.get_dictionary_mut(base_pages_id) {
        d.set("Kids", kids);
        d.set("Count", count);
    }
    base.prune_objects();
    base.compress();
    let out = unique(&out_dir(&files[0], opts), &format!("{} (merged)", stem_of(&files[0])), "", "pdf");
    let mut buf = Vec::new();
    base.save_to(&mut buf).map_err(|e| e.to_string())?;
    Ok((out.clone(), write(&out, &buf)?))
}

/// "1-3, 5, 8-" → the page numbers (1-based) in a document of `n` pages.
pub fn parse_pages(spec: &str, n: u32) -> Vec<u32> {
    let mut out = Vec::new();
    for part in spec.split(|c| c == ',' || c == ';').map(str::trim).filter(|p| !p.is_empty()) {
        let (a, b) = match part.split_once('-') {
            Some((a, b)) => (a.trim().parse().unwrap_or(1), if b.trim().is_empty() { n } else { b.trim().parse().unwrap_or(n) }),
            None => {
                let v = part.parse().unwrap_or(0);
                (v, v)
            }
        };
        for p in a.min(b).max(1)..=a.max(b).min(n) {
            if !out.contains(&p) {
                out.push(p);
            }
        }
    }
    out
}

/// Every page as its own PDF, or the chosen pages pulled into one.
fn split_pdf(src: &Path, opts: &Options) -> Result<Vec<(PathBuf, u64)>, String> {
    let doc = load_pdf(src)?;
    let n = doc.get_pages().len() as u32;
    let dir = out_dir(src, opts);
    let stem = stem_of(src);
    let keep_only = |pages: &[u32]| -> Result<Vec<u8>, String> {
        let mut d = doc.clone();
        let drop: Vec<u32> = (1..=n).filter(|p| !pages.contains(p)).collect();
        d.delete_pages(&drop);
        d.prune_objects();
        d.compress();
        let mut buf = Vec::new();
        d.save_to(&mut buf).map_err(|e| e.to_string())?;
        Ok(buf)
    };
    let spec = opts.pages.clone().unwrap_or_default();
    if spec.trim().is_empty() {
        if n > 300 {
            return Err(format!("That's {n} pages: pick a range instead of every page on its own."));
        }
        (1..=n)
            .map(|p| {
                let out = unique(&dir, &stem, &format!(" - page {p}"), "pdf");
                let b = keep_only(&[p])?;
                Ok((out.clone(), write(&out, &b)?))
            })
            .collect()
    } else {
        let pages = parse_pages(&spec, n);
        if pages.is_empty() {
            return Err(format!("No pages match \"{spec}\" (this PDF has {n})."));
        }
        let out = unique(&dir, &stem, &format!(" - pages {}", spec.replace(' ', "")), "pdf");
        let b = keep_only(&pages)?;
        Ok(vec![(out.clone(), write(&out, &b)?)])
    }
}

/// Is this JPEG's data something a PDF can show as it is (RGB or grey, not CMYK)?
fn jpeg_components(bytes: &[u8]) -> Option<u8> {
    let mut i = 2;
    while i + 9 < bytes.len() {
        if bytes[i] != 0xFF {
            return None;
        }
        let marker = bytes[i + 1];
        let len = u16::from_be_bytes([bytes[i + 2], bytes[i + 3]]) as usize;
        if matches!(marker, 0xC0 | 0xC1 | 0xC2) {
            return Some(bytes[i + 9]);
        }
        i += 2 + len;
    }
    None
}

/// One PDF with a picture per A4 page (turned to landscape for wide pictures). JPGs go in as
/// they are, so they lose nothing.
fn images_to_pdf(files: &[PathBuf], opts: &Options) -> Result<(PathBuf, u64), String> {
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let mut kids: Vec<Object> = Vec::new();
    for f in files {
        let raw = std::fs::read(f).map_err(|e| e.to_string())?;
        let is_jpeg = matches!(ext_of(f).as_str(), "jpg" | "jpeg" | "jfif");
        // A JPG goes in untouched when it's upright already and not CMYK.
        let passthrough = is_jpeg && {
            use image::ImageDecoder;
            let upright = image::ImageReader::new(Cursor::new(&raw)).with_guessed_format().ok().and_then(|r| r.into_decoder().ok()).and_then(|mut d| d.orientation().ok()).map_or(true, |o| o == image::metadata::Orientation::NoTransforms);
            upright && matches!(jpeg_components(&raw), Some(1) | Some(3))
        };
        let (bytes, w, h, gray) = if passthrough {
            let (w, h) = image::ImageReader::new(Cursor::new(&raw)).with_guessed_format().map_err(|e| e.to_string())?.into_dimensions().map_err(|e| e.to_string())?;
            let gray = jpeg_components(&raw) == Some(1);
            (raw, w, h, gray)
        } else {
            let img = load_image(f)?;
            let (w, h) = img.dimensions();
            let gray = matches!(img, DynamicImage::ImageLuma8(_));
            (jpeg_bytes(&img, opts.quality.unwrap_or(90))?, w, h, gray)
        };
        let img_id = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => w as i64,
                "Height" => h as i64,
                "ColorSpace" => if gray { "DeviceGray" } else { "DeviceRGB" },
                "BitsPerComponent" => 8,
                "Filter" => "DCTDecode",
            },
            bytes,
        ));
        let (pw, ph) = if w > h { (842.0f32, 595.0f32) } else { (595.0, 842.0) };
        let s = (pw / w as f32).min(ph / h as f32);
        let (dw, dh) = (w as f32 * s, h as f32 * s);
        let (x, y) = ((pw - dw) / 2.0, (ph - dh) / 2.0);
        let content = format!("q {dw:.2} 0 0 {dh:.2} {x:.2} {y:.2} cm /Im0 Do Q");
        let content_id = doc.add_object(Stream::new(dictionary! {}, content.into_bytes()));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), pw.into(), ph.into()],
            "Contents" => content_id,
            "Resources" => dictionary! { "XObject" => dictionary! { "Im0" => img_id } },
        });
        kids.push(page_id.into());
    }
    let count = kids.len() as i64;
    doc.objects.insert(pages_id, Object::Dictionary(dictionary! { "Type" => "Pages", "Kids" => kids, "Count" => count }));
    let catalog = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
    doc.trailer.set("Root", catalog);
    doc.compress();
    let name = if files.len() == 1 { stem_of(&files[0]) } else { format!("{} and {} more", stem_of(&files[0]), files.len() - 1) };
    let out = unique(&out_dir(&files[0], opts), &name, "", "pdf");
    let mut buf = Vec::new();
    doc.save_to(&mut buf).map_err(|e| e.to_string())?;
    Ok((out.clone(), write(&out, &buf)?))
}

// ───────────────────────── QR codes ─────────────────────────

/// A QR code as a PNG data URL (black on white, with the quiet border scanners need).
#[tauri::command]
pub fn workshop_qr(text: String) -> Result<String, String> {
    qr_data_url(&text)
}

/// A QR code as a PNG data URL.
pub fn qr_data_url(text: &str) -> Result<String, String> {
    use base64::Engine;
    let code = qrcode::QrCode::new(text.as_bytes()).map_err(|_| "That's too long for a QR code.".to_string())?;
    let n = code.width() as u32;
    let (quiet, scale) = (4u32, 8u32);
    let size = (n + quiet * 2) * scale;
    let colors = code.to_colors();
    let img = image::GrayImage::from_fn(size, size, |x, y| {
        let (cx, cy) = (x / scale, y / scale);
        let dark = cx >= quiet && cy >= quiet && cx < n + quiet && cy < n + quiet && colors[((cy - quiet) * n + (cx - quiet)) as usize] == qrcode::Color::Dark;
        image::Luma([if dark { 0 } else { 255 }])
    });
    let bytes = png_bytes(&DynamicImage::ImageLuma8(img))?;
    Ok(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// Every QR code in a picture (the text of each).
pub fn read_qr(img: &DynamicImage) -> Vec<String> {
    let luma = img.to_luma8();
    let mut prep = rqrr::PreparedImage::prepare(luma);
    prep.detect_grids().into_iter().filter_map(|g| g.decode().ok().map(|(_, text)| text)).collect()
}

// ───────────────────────── running a job ─────────────────────────

fn run(app: &AppHandle, job: &Job) -> Result<JobResult, String> {
    let files: Vec<PathBuf> = job.files.iter().map(PathBuf::from).collect();
    let o = &job.options;
    let mut res = JobResult { id: job.id.clone(), ..Default::default() };
    let total = files.len().max(1);
    let progress = |done: usize, file: &Path| {
        let _ = app.emit_to("main", "workshop://progress", Progress { id: job.id.clone(), done: done as f64, total, file: file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default() });
    };
    let keep = |res: &mut JobResult, src_bytes: u64, out: PathBuf, bytes: u64, must_shrink: bool| {
        if must_shrink && bytes >= src_bytes {
            let _ = std::fs::remove_file(&out);
            res.note = Some("Already as small as it gets: nothing saved.".into());
            return;
        }
        res.before += src_bytes;
        res.after += bytes;
        res.outputs.push(Output { path: out.display().to_string(), bytes });
    };
    match job.action.as_str() {
        "image.shrink" | "image.convert" | "pdf.shrink" => {
            for (i, f) in files.iter().enumerate() {
                progress(i, f);
                let r = match job.action.as_str() {
                    "image.shrink" => shrink_image(f, o),
                    "pdf.shrink" => shrink_pdf(f, o),
                    _ => convert_image(f, o),
                };
                match r {
                    Ok((out, bytes)) => keep(&mut res, size_of(f), out, bytes, job.action != "image.convert"),
                    Err(e) => res.skipped.push((f.display().to_string(), e)),
                }
            }
        }
        "images.pdf" => {
            progress(0, &files[0]);
            let (out, bytes) = images_to_pdf(&files, o)?;
            keep(&mut res, files.iter().map(|f| size_of(f)).sum(), out, bytes, false);
        }
        "pdf.merge" => {
            if files.len() < 2 {
                return Err("Drop two or more PDFs to merge them.".into());
            }
            progress(0, &files[0]);
            let (out, bytes) = merge_pdfs(&files, o)?;
            keep(&mut res, files.iter().map(|f| size_of(f)).sum(), out, bytes, false);
        }
        "pdf.split" => {
            for (i, f) in files.iter().enumerate() {
                progress(i, f);
                match split_pdf(f, o) {
                    Ok(parts) => {
                        res.before += size_of(f);
                        for (out, bytes) in parts {
                            res.after += bytes;
                            res.outputs.push(Output { path: out.display().to_string(), bytes });
                        }
                    }
                    Err(e) => res.skipped.push((f.display().to_string(), e)),
                }
            }
        }
        "pdf.images" => {
            #[cfg(windows)]
            for (i, f) in files.iter().enumerate() {
                progress(i, f);
                match winrt::pdf_to_images(f, &out_dir(f, o), o) {
                    Ok(parts) => {
                        res.before += size_of(f);
                        for (out, bytes) in parts {
                            res.after += bytes;
                            res.outputs.push(Output { path: out.display().to_string(), bytes });
                        }
                    }
                    Err(e) => res.skipped.push((f.display().to_string(), e)),
                }
            }
        }
        "ocr" => {
            #[cfg(windows)]
            {
                let mut texts = Vec::new();
                for (i, f) in files.iter().enumerate() {
                    progress(i, f);
                    match winrt::ocr(f) {
                        Ok(t) if !t.trim().is_empty() => texts.push(t),
                        Ok(_) => res.skipped.push((f.display().to_string(), "No text found in this picture.".into())),
                        Err(e) => res.skipped.push((f.display().to_string(), e)),
                    }
                }
                if !texts.is_empty() {
                    res.text = Some(texts.join("\n\n"));
                }
            }
        }
        "video.shrink" | "video.audio" => {
            #[cfg(windows)]
            for (i, f) in files.iter().enumerate() {
                progress(i, f);
                let preset = if job.action == "video.audio" { "audio".to_string() } else { o.preset.clone().unwrap_or_else(|| "720".into()) };
                let name = f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let (app2, id) = (app.clone(), job.id.clone());
                let on = move |frac: f64| {
                    let _ = app2.emit_to("main", "workshop://progress", Progress { id: id.clone(), done: i as f64 + frac.clamp(0.0, 1.0), total, file: name.clone() });
                };
                match winrt::transcode(f, &out_dir(f, o), &preset, on) {
                    Ok((out, bytes)) => keep(&mut res, size_of(f), out, bytes, job.action == "video.shrink"),
                    Err(e) => res.skipped.push((f.display().to_string(), e)),
                }
            }
        }
        "pdf.rotate" | "pdf.keep" | "pdf.remove" | "pdf.reorder" | "pdf.numbers" | "pdf.watermark" | "pdf.protect" | "pdf.unlock" | "pdf.word" | "office.pdf" | "web.pdf" => {
            use crate::pdftools as t;
            // Web → PDF from a link: no file at all.
            if files.is_empty() && job.action == "web.pdf" {
                let (out, bytes) = t::web_to_pdf(None, o.text.as_deref(), o)?;
                keep(&mut res, 0, out, bytes, false);
            }
            for (i, f) in files.iter().enumerate() {
                progress(i, f);
                let r = match job.action.as_str() {
                    "pdf.rotate" => t::rotate(f, o),
                    "pdf.keep" => t::pick_pages(f, o, false),
                    "pdf.remove" => t::pick_pages(f, o, true),
                    "pdf.reorder" => t::reorder(f, o),
                    "pdf.numbers" => t::number_pages(f, o),
                    "pdf.watermark" => t::watermark(f, o),
                    "pdf.protect" => t::protect(f, o),
                    "pdf.unlock" => t::unlock(f, o),
                    "pdf.word" => t::pdf_to_word(f, o),
                    "office.pdf" => t::office_to_pdf(f, o),
                    _ => t::web_to_pdf(Some(f), None, o),
                };
                match r {
                    Ok((out, bytes)) => keep(&mut res, size_of(f), out, bytes, false),
                    Err(e) => res.skipped.push((f.display().to_string(), e)),
                }
            }
        }
        "pdf.text" => {
            let mut texts = Vec::new();
            for (i, f) in files.iter().enumerate() {
                progress(i, f);
                match crate::pdftools::text_of(f) {
                    Ok(t) if t.chars().filter(|c| c.is_alphanumeric()).count() > 20 => texts.push(t),
                    // No real text (a scan): read the first pages with Windows' OCR.
                    Ok(_) => {
                        #[cfg(windows)]
                        {
                            let tmp = std::env::temp_dir().join(format!("my-island-ocr-{}", job.id));
                            let _ = std::fs::create_dir_all(&tmp);
                            let opts = Options { out_dir: Some(tmp.display().to_string()), dpi: Some(200), format: Some("png".into()), pages: Some("1-15".into()), ..Default::default() };
                            let mut t = Vec::new();
                            if let Ok(pages) = winrt::pdf_to_images(f, &tmp, &opts) {
                                for (img, _) in pages.iter().take(15) {
                                    if let Ok(s) = winrt::ocr(img) {
                                        t.push(s);
                                    }
                                }
                            }
                            let _ = std::fs::remove_dir_all(&tmp);
                            let joined = t.join("

");
                            if joined.trim().is_empty() {
                                res.skipped.push((f.display().to_string(), "No text found in this PDF.".into()));
                            } else {
                                texts.push(joined);
                            }
                        }
                    }
                    Err(e) => res.skipped.push((f.display().to_string(), e)),
                }
            }
            if !texts.is_empty() {
                res.text = Some(texts.join("

"));
            }
        }
        "qr.scan" => {
            let mut found = Vec::new();
            if files.is_empty() {
                #[cfg(windows)]
                if let Some(img) = screen::capture() {
                    found = read_qr(&img);
                }
            }
            for f in &files {
                if let Ok(img) = load_image(f) {
                    found.extend(read_qr(&img));
                }
            }
            if found.is_empty() {
                res.note = Some("No QR code found.".into());
            } else {
                res.text = Some(found.join("\n"));
            }
        }
        other => return Err(format!("Unknown job {other}")),
    }
    progress(total, files.last().map(PathBuf::as_path).unwrap_or(Path::new("")));
    Ok(res)
}

#[tauri::command]
pub async fn workshop_run(app: AppHandle, job: Job) -> Result<JobResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        let _ = unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED) };
        run(&app, &job)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Undo: results go to the Recycle Bin (so even an undo can be undone).
#[tauri::command]
pub fn workshop_undo(paths: Vec<String>) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::UI::Shell::{SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW};
        let mut from: Vec<u16> = Vec::new();
        for p in paths.iter().filter(|p| Path::new(p).exists()) {
            from.extend(p.encode_utf16());
            from.push(0);
        }
        if from.is_empty() {
            return Ok(());
        }
        from.push(0);
        let mut op = SHFILEOPSTRUCTW {
            wFunc: FO_DELETE,
            pFrom: windows::core::PCWSTR(from.as_ptr()),
            fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI).0 as u16,
            ..Default::default()
        };
        if SHFileOperationW(&mut op) != 0 {
            return Err("Couldn't move the files to the Recycle Bin.".into());
        }
    }
    #[cfg(not(windows))]
    for p in paths {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

// ───────────────────────── File Explorer's right-click menu ─────────────────────────

/// File types that get "Open in My Island Workshop" on right-click.
pub const MENU_EXT: &[&str] = &["jpg", "jpeg", "jfif", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif", "pdf"];
const MENU_KEY: &str = "MyIslandWorkshop";

/// Adds (or removes) "Open in My Island Workshop" to the right-click menu of pictures and PDFs.
/// Per user (no admin rights). On Windows 11 it sits under "Show more options".
#[tauri::command]
pub fn set_explorer_menu(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let exe = std::env::current_exe().map_err(|e| e.to_string())?.display().to_string();
        for ext in MENU_EXT {
            let path = format!("Software\\Classes\\SystemFileAssociations\\.{ext}\\shell\\{MENU_KEY}");
            if enabled {
                let (key, _) = hkcu.create_subkey(&path).map_err(|e| e.to_string())?;
                key.set_value("MUIVerb", &"Open in My Island Workshop").map_err(|e| e.to_string())?;
                key.set_value("Icon", &format!("\"{exe}\",0")).map_err(|e| e.to_string())?;
                let (cmd, _) = key.create_subkey("command").map_err(|e| e.to_string())?;
                cmd.set_value("", &format!("\"{exe}\" --workshop \"%1\"")).map_err(|e| e.to_string())?;
            } else {
                let _ = hkcu.delete_subkey_all(&path);
            }
        }
    }
    #[cfg(not(windows))]
    let _ = enabled;
    Ok(())
}

/// Files handed over from Explorer's right-click menu, waiting for the island to pick them up.
#[tauri::command]
pub fn workshop_take_pending(app: AppHandle) -> Vec<String> {
    use tauri::Manager;
    std::mem::take(&mut *app.state::<crate::state::AppState>().workshop_pending.lock().unwrap())
}

/// `--workshop <file>…` on a command line (a launch, or a second copy handing over).
pub fn files_from_args(args: &[String]) -> Vec<String> {
    match args.iter().position(|a| a == "--workshop") {
        Some(i) => args[i + 1..].iter().filter(|a| !a.starts_with("--")).cloned().collect(),
        None => vec![],
    }
}

// ───────────────────────── Windows: decoders, PDF pages, OCR, screen ─────────────────────────

#[cfg(windows)]
mod wic {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::GENERIC_READ;
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};

    /// Decodes with Windows Imaging Component: whatever codecs Windows has (HEIC, AVIF, RAW…).
    pub fn decode(p: &Path) -> Result<image::DynamicImage, String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let factory: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).map_err(|e| e.to_string())?;
            let wide: Vec<u16> = p.as_os_str().encode_wide().chain([0]).collect();
            let decoder = factory.CreateDecoderFromFilename(PCWSTR(wide.as_ptr()), None, GENERIC_READ, WICDecodeMetadataCacheOnDemand).map_err(|e| e.to_string())?;
            let frame = decoder.GetFrame(0).map_err(|e| e.to_string())?;
            let conv = factory.CreateFormatConverter().map_err(|e| e.to_string())?;
            conv.Initialize(&frame, &GUID_WICPixelFormat32bppRGBA, WICBitmapDitherTypeNone, None, 0.0, WICBitmapPaletteTypeCustom).map_err(|e| e.to_string())?;
            let (mut w, mut h) = (0u32, 0u32);
            conv.GetSize(&mut w, &mut h).map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; (w as usize) * (h as usize) * 4];
            conv.CopyPixels(std::ptr::null(), w * 4, &mut buf).map_err(|e| e.to_string())?;
            let img = image::RgbaImage::from_raw(w, h, buf).ok_or("bad image size")?;
            let mut img = image::DynamicImage::ImageRgba8(img);
            // Phones store the photo sideways and say which way is up.
            if let Some(o) = orientation(&frame).and_then(|v| image::metadata::Orientation::from_exif(v as u8)) {
                img.apply_orientation(o);
            }
            Ok(img)
        }
    }

    unsafe fn orientation(frame: &IWICBitmapFrameDecode) -> Option<u16> {
        let reader = frame.GetMetadataQueryReader().ok()?;
        let name: Vec<u16> = "System.Photo.Orientation".encode_utf16().chain([0]).collect();
        let mut pv = windows::Win32::System::Com::StructuredStorage::PROPVARIANT::default();
        reader.GetMetadataByName(PCWSTR(name.as_ptr()), &mut pv).ok()?;
        let inner = &pv.Anonymous.Anonymous;
        (inner.vt == windows::Win32::System::Variant::VT_UI2).then(|| inner.Anonymous.uiVal)
    }
}

#[cfg(windows)]
mod winrt {
    use super::{jpeg_bytes, stem_of, unique, write, Options};
    use std::path::{Path, PathBuf};
    use windows::core::HSTRING;
    use windows::Data::Pdf::{PdfDocument, PdfPageRenderOptions};
    use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};
    use windows::Storage::{FileAccessMode, StorageFile};

    fn bytes_of(stream: &InMemoryRandomAccessStream) -> windows::core::Result<Vec<u8>> {
        let n = stream.Size()? as u32;
        let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
        reader.LoadAsync(n)?.get()?;
        let mut buf = vec![0u8; n as usize];
        reader.ReadBytes(&mut buf)?;
        Ok(buf)
    }

    /// Each page as a picture, using Windows' own PDF renderer.
    pub fn pdf_to_images(src: &Path, dir: &Path, o: &Options) -> Result<Vec<(PathBuf, u64)>, String> {
        let err = |e: windows::core::Error| format!("Couldn't open this PDF ({})", e.message());
        let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(src.as_os_str())).and_then(|op| op.get()).map_err(err)?;
        let doc = PdfDocument::LoadFromFileAsync(&file).and_then(|op| op.get()).map_err(|e| if e.code().0 == -2147024891 || e.message().to_lowercase().contains("password") { "This PDF is password-protected.".to_string() } else { err(e) })?;
        let n = doc.PageCount().map_err(err)?;
        if n > 300 {
            return Err(format!("That's {n} pages: too many to turn into pictures at once."));
        }
        let dpi = o.dpi.unwrap_or(150).clamp(50, 400) as f32;
        let fmt = o.format.clone().unwrap_or_else(|| "png".into());
        let stem = stem_of(src);
        let mut out = Vec::new();
        // A page range ("1-15") renders only those pages.
        let wanted = o.pages.as_deref().filter(|s| !s.trim().is_empty()).map(|s| super::parse_pages(s, n));
        for i in 0..n {
            if wanted.as_ref().is_some_and(|w| !w.contains(&(i + 1))) {
                continue;
            }
            let page = doc.GetPage(i).map_err(err)?;
            let size = page.Size().map_err(err)?;
            let opts = PdfPageRenderOptions::new().map_err(err)?;
            opts.SetDestinationWidth((size.Width * dpi / 72.0).round() as u32).map_err(err)?;
            let stream = InMemoryRandomAccessStream::new().map_err(err)?;
            page.RenderWithOptionsToStreamAsync(&stream, &opts).and_then(|op| op.get()).map_err(err)?;
            let png = bytes_of(&stream).map_err(err)?;
            let (bytes, ext) = if fmt == "jpg" {
                let img = image::load_from_memory(&png).map_err(|e| e.to_string())?;
                (jpeg_bytes(&img, o.quality.unwrap_or(88))?, "jpg")
            } else {
                (png, "png")
            };
            let path = unique(dir, &stem, &format!(" - page {}", i + 1), ext);
            let b = write(&path, &bytes)?;
            out.push((path, b));
        }
        Ok(out)
    }

    /// A smaller MP4 (1080p, 720p or 480p, same shape as the original) or just the sound (M4A),
    /// made by Windows' own encoder (the graphics card's, when there is one).
    pub fn transcode(src: &Path, dir: &Path, preset: &str, on: impl Fn(f64) + Send + 'static) -> Result<(PathBuf, u64), String> {
        use windows_future::AsyncActionProgressHandler;
        use windows::Media::MediaProperties::{AudioEncodingQuality, MediaEncodingProfile, VideoEncodingQuality};
        use windows::Media::Transcoding::MediaTranscoder;
        let err = |e: windows::core::Error| format!("Couldn't convert this video ({})", e.message());
        let input = StorageFile::GetFileFromPathAsync(&HSTRING::from(src.as_os_str())).and_then(|op| op.get()).map_err(err)?;
        let (profile, ext, suffix) = if preset == "audio" {
            (MediaEncodingProfile::CreateM4a(AudioEncodingQuality::High).map_err(err)?, "m4a", "-audio")
        } else {
            let (q, max_h, kbps, suffix) = match preset {
                "1080" => (VideoEncodingQuality::HD1080p, 1080u32, 6000u32, "-1080p"),
                "480" => (VideoEncodingQuality::Wvga, 480, 1200, "-480p"),
                _ => (VideoEncodingQuality::HD720p, 720, 2800, "-720p"),
            };
            let p = MediaEncodingProfile::CreateMp4(q).map_err(err)?;
            // Keep the video's own shape (portrait phone videos stay portrait), never upscale.
            if let Ok(srcp) = MediaEncodingProfile::CreateFromFileAsync(&input).and_then(|op| op.get()) {
                if let (Ok(sv), Ok(v)) = (srcp.Video(), p.Video()) {
                    let (sw, sh) = (sv.Width().unwrap_or(0), sv.Height().unwrap_or(0));
                    if sw > 0 && sh > 0 {
                        let short = sw.min(sh);
                        let k = (max_h as f64 / short as f64).min(1.0);
                        let even = |x: f64| ((x / 2.0).round() as u32 * 2).max(2);
                        let _ = v.SetWidth(even(sw as f64 * k));
                        let _ = v.SetHeight(even(sh as f64 * k));
                        if let Ok(fr) = sv.FrameRate() {
                            let (n, d) = (fr.Numerator().unwrap_or(0), fr.Denominator().unwrap_or(0));
                            if n > 0 && d > 0 {
                                let _ = v.FrameRate().and_then(|f| { f.SetNumerator(n)?; f.SetDenominator(d) });
                            }
                        }
                    }
                    let _ = v.SetBitrate(kbps * 1000);
                }
            }
            (p, "mp4", suffix)
        };
        let out = super::unique(dir, &super::stem_of(src), suffix, ext);
        std::fs::write(&out, []).map_err(|e| e.to_string())?;
        let output = StorageFile::GetFileFromPathAsync(&HSTRING::from(out.as_os_str())).and_then(|op| op.get()).map_err(err)?;
        let tc = MediaTranscoder::new().map_err(err)?;
        let _ = tc.SetHardwareAccelerationEnabled(true);
        let prep = tc.PrepareFileTranscodeAsync(&input, &output, &profile).and_then(|op| op.get()).map_err(err)?;
        if !prep.CanTranscode().unwrap_or(false) {
            let _ = std::fs::remove_file(&out);
            return Err("Windows can't read this video's format (try an MP4 or MOV).".into());
        }
        let op = prep.TranscodeAsync().map_err(err)?;
        let _ = op.SetProgress(&AsyncActionProgressHandler::new(move |_, p: windows::core::Ref<'_, f64>| {
            on(*p / 100.0);
            Ok(())
        }));
        if let Err(e) = op.get() {
            let _ = std::fs::remove_file(&out);
            return Err(err(e));
        }
        let bytes = std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
        Ok((out, bytes))
    }

    /// Text in a picture, read by Windows (in the languages you have installed).
    pub fn ocr(src: &Path) -> Result<String, String> {
        use windows::Graphics::Imaging::{BitmapDecoder, BitmapPixelFormat, SoftwareBitmap};
        use windows::Media::Ocr::OcrEngine;
        let err = |e: windows::core::Error| format!("Couldn't read the text ({})", e.message());
        let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(|_| "Windows has no text-recognition language installed (Settings → Time & language → Language).".to_string())?;
        // Windows reads up to a size limit: bigger pictures are scaled down first.
        let max = OcrEngine::MaxImageDimension().unwrap_or(10000);
        let img = super::load_image(src)?;
        let img = super::fit(img, max);
        let png = super::png_bytes(&img)?;
        let stream = InMemoryRandomAccessStream::new().map_err(err)?;
        {
            use windows::Storage::Streams::DataWriter;
            let w = DataWriter::CreateDataWriter(&stream.GetOutputStreamAt(0).map_err(err)?).map_err(err)?;
            w.WriteBytes(&png).map_err(err)?;
            w.StoreAsync().and_then(|op| op.get()).map_err(err)?;
            w.FlushAsync().and_then(|op| op.get()).map_err(err)?;
            let _ = w.DetachStream();
        }
        let decoder = BitmapDecoder::CreateAsync(&stream).and_then(|op| op.get()).map_err(err)?;
        let bmp = decoder.GetSoftwareBitmapAsync().and_then(|op| op.get()).map_err(err)?;
        let bmp = SoftwareBitmap::Convert(&bmp, BitmapPixelFormat::Bgra8).map_err(err)?;
        let result = engine.RecognizeAsync(&bmp).and_then(|op| op.get()).map_err(err)?;
        let lines = result.Lines().map_err(err)?;
        let mut text = Vec::new();
        for line in lines {
            text.push(line.Text().map_err(err)?.to_string());
        }
        let _ = FileAccessMode::Read;
        Ok(text.join("\n"))
    }
}

#[cfg(windows)]
mod screen {
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN};

    /// A picture of every screen, for finding a QR code that's showing somewhere.
    pub fn capture() -> Option<image::DynamicImage> {
        unsafe {
            let (x, y, w, h) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN));
            if w <= 0 || h <= 0 {
                return None;
            }
            let screen = GetDC(None);
            let mem = CreateCompatibleDC(Some(screen));
            let bmp = CreateCompatibleBitmap(screen, w, h);
            let old = SelectObject(mem, bmp.into());
            let ok = BitBlt(mem, 0, 0, w, h, Some(screen), x, y, SRCCOPY).is_ok();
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
                return None;
            }
            // BGRA → grey is all a QR reader needs.
            let gray = image::GrayImage::from_fn(w as u32, h as u32, |px, py| {
                let i = ((py * w as u32 + px) * 4) as usize;
                image::Luma([((buf[i] as u32 * 29 + buf[i + 1] as u32 * 150 + buf[i + 2] as u32 * 77) >> 8) as u8])
            });
            Some(image::DynamicImage::ImageLuma8(gray))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explorer_args() {
        let a = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(files_from_args(&a(&["my-island.exe", "--workshop", "C:\\a b\\x.pdf"])), a(&["C:\\a b\\x.pdf"]));
        assert!(files_from_args(&a(&["my-island.exe"])).is_empty());
        assert!(files_from_args(&a(&["my-island.exe", "--hook", "x"])).is_empty());
    }

    /// Writes to HKCU, then removes what it wrote.
    #[test]
    fn explorer_menu_round_trip() {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let key = |ext: &str| format!("Software\\Classes\\SystemFileAssociations\\.{ext}\\shell\\{MENU_KEY}\\command");
        set_explorer_menu(true).unwrap();
        for ext in MENU_EXT {
            let cmd: String = hkcu.open_subkey(key(ext)).unwrap().get_value("").unwrap();
            assert!(cmd.ends_with("--workshop \"%1\"") && cmd.starts_with('"'), "{cmd}");
        }
        set_explorer_menu(false).unwrap();
        for ext in MENU_EXT {
            assert!(hkcu.open_subkey(key(ext)).is_err());
        }
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join("my-island-workshop-tests");
        let _ = std::fs::create_dir_all(&d);
        d.join(name)
    }

    /// A "photo": smooth gradients and noise, the kind of picture that compresses like a real one.
    fn photo(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(image::RgbImage::from_fn(w, h, |x, y| {
            let n = ((x * 7919 + y * 104729) % 37) as u8;
            image::Rgb([((x * 255 / w) as u8).wrapping_add(n), ((y * 255 / h) as u8).wrapping_add(n / 2), (((x + y) * 128 / (w + h)) as u8).wrapping_add(n)])
        }))
    }

    #[test]
    fn pdf_desk() {
        use crate::pdftools as t;
        let _ = unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED) };
        let imgs: Vec<PathBuf> = (0..4).map(|i| { let p = tmp(&format!("desk{i}.jpg")); photo(600, 800).save(&p).unwrap(); p }).collect();
        let (pdf, _) = images_to_pdf(&imgs, &Options::default()).unwrap();
        let pages = |p: &Path| Document::load(p).unwrap().get_pages().len();
        let o = |pages: &str| Options { pages: Some(pages.into()), ..Default::default() };
        let (r, _) = t::rotate(&pdf, &Options { angle: Some(90), ..Default::default() }).unwrap();
        let d = Document::load(&r).unwrap();
        assert!(d.get_pages().values().all(|id| d.get_dictionary(*id).unwrap().get(b"Rotate").unwrap().as_i64().unwrap() == 90));
        assert_eq!(pages(&t::pick_pages(&pdf, &o("2-3"), false).unwrap().0), 2);
        assert_eq!(pages(&t::pick_pages(&pdf, &o("1"), true).unwrap().0), 3);
        assert!(t::pick_pages(&pdf, &o("1-4"), true).is_err());
        assert_eq!(t::parse_order("3, 1, 2, 4-", 4), vec![3, 1, 2, 4]);
        assert_eq!(pages(&t::reorder(&pdf, &o("reverse")).unwrap().0), 4);
        assert_eq!(pages(&t::reorder(&pdf, &o("4,2")).unwrap().0), 2);
        let (num, _) = t::number_pages(&pdf, &Options { format: Some("of".into()), ..Default::default() }).unwrap();
        let text = t::text_of(&num).unwrap();
        println!("numbered text: {text:?}");
        assert!(text.contains("Page 1 of 4") && text.contains("Page 4 of 4"));
        let (wm, _) = t::watermark(&pdf, &Options { text: Some("CONFIDENTIAL (draft)".into()), ..Default::default() }).unwrap();
        assert!(t::text_of(&wm).unwrap().contains("CONFIDENTIAL"));
        let (locked, _) = t::protect(&num, &Options { text: Some("s3cret".into()), ..Default::default() }).unwrap();
        assert!(t::is_locked(&locked) && t::page_count(&locked).is_none());
        assert!(t::unlock(&locked, &Options { text: Some("wrong".into()), ..Default::default() }).is_err());
        let (open, _) = t::unlock(&locked, &Options { text: Some("s3cret".into()), ..Default::default() }).unwrap();
        assert!(!t::is_locked(&open) && t::text_of(&open).unwrap().contains("Page 2 of 4"));
        // Web page → PDF with Edge (every Windows PC has it).
        let html = tmp("page.html");
        std::fs::write(&html, "<h1>Hello from My Island</h1><p>Printed by Edge.</p>").unwrap();
        match t::web_to_pdf(Some(&html), None, &Options::default()) {
            Ok((p, b)) => { println!("web → pdf {} ({b} bytes)", p.display()); assert!(t::text_of(&p).unwrap().contains("Hello from My Island")); }
            Err(e) => println!("edge unavailable: {e}"),
        }
        // Office → PDF and PDF → Word, when Office or LibreOffice is here.
        let rtf = tmp("letter.rtf");
        std::fs::write(&rtf, "{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Arial;}} \\f0\\fs28 Dear friend, this came from Word.\\par}").unwrap();
        match t::office_to_pdf(&rtf, &Options::default()) {
            Ok((p, b)) => {
                println!("office → pdf {} ({b} bytes)", p.display());
                assert!(t::text_of(&p).unwrap().contains("Dear friend"));
                match t::pdf_to_word(&p, &Options::default()) {
                    Ok((w, wb)) => println!("pdf → word {} ({wb} bytes)", w.display()),
                    Err(e) => println!("pdf → word: {e}"),
                }
            }
            Err(e) => println!("office unavailable: {e}"),
        }
    }

    /// Needs Word: `cargo test --lib pdf_word -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn pdf_word() {
        let imgs: Vec<PathBuf> = (0..2).map(|i| { let p = tmp(&format!("w{i}.jpg")); photo(400, 500).save(&p).unwrap(); p }).collect();
        let (pdf, _) = images_to_pdf(&imgs, &Options::default()).unwrap();
        let (num, _) = crate::pdftools::number_pages(&pdf, &Options { format: Some("of".into()), ..Default::default() }).unwrap();
        let t = std::time::Instant::now();
        match crate::pdftools::pdf_to_word(&num, &Options::default()) {
            Ok((w, b)) => println!("pdf → word {} ({b} bytes) in {:?}", w.display(), t.elapsed()),
            Err(e) => println!("pdf → word failed after {:?}: {e}", t.elapsed()),
        }
    }

    #[test]
    fn page_ranges() {
        assert_eq!(parse_pages("1-3, 5", 10), vec![1, 2, 3, 5]);
        assert_eq!(parse_pages("8-", 10), vec![8, 9, 10]);
        assert_eq!(parse_pages("3-1", 10), vec![1, 2, 3]);
        assert_eq!(parse_pages("12", 10), Vec::<u32>::new());
    }

    #[test]
    fn shrink_and_convert_images() {
        let src = tmp("photo.png");
        photo(3000, 2000).save(&src).unwrap();
        let before = size_of(&src);
        for preset in ["small", "balanced", "best"] {
            let (out, bytes) = shrink_image(&src, &Options { preset: Some(preset.into()), ..Default::default() }).unwrap();
            println!("shrink {preset}: {before} → {bytes} ({:.0}%) {}", bytes as f64 / before as f64 * 100.0, out.display());
            assert!(bytes < before);
            assert_eq!(ext_of(&out), "jpg");
        }
        let (out, bytes) = shrink_image(&src, &Options { preset: Some("target".into()), target_bytes: Some(200_000), ..Default::default() }).unwrap();
        println!("shrink under 200 KB: {bytes} {}", out.display());
        assert!(bytes <= 200_000);
        for to in ["jpg", "webp", "png", "bmp"] {
            let (out, bytes) = convert_image(&src, &Options { format: Some(to.into()), ..Default::default() }).unwrap();
            println!("convert → {to}: {bytes} {}", out.display());
            assert!(out.exists() && load_image(&out).is_ok());
        }
        // Transparency survives a shrink (stays PNG).
        let alpha = tmp("logo.png");
        DynamicImage::ImageRgba8(image::RgbaImage::from_fn(800, 800, |x, y| image::Rgba([200, 60, 90, if (x / 40 + y / 40) % 2 == 0 { 255 } else { 0 }]))).save(&alpha).unwrap();
        let (out, _) = shrink_image(&alpha, &Options::default()).unwrap();
        assert_eq!(ext_of(&out), "png");
    }

    #[test]
    fn pdfs() {
        let a = tmp("a.jpg");
        let b = tmp("b.png");
        photo(1600, 1200).save(&a).unwrap();
        photo(900, 1400).save(&b).unwrap();
        let (pdf, bytes) = images_to_pdf(&[a.clone(), b.clone()], &Options::default()).unwrap();
        println!("images → pdf: {bytes} {}", pdf.display());
        assert_eq!(load_pdf(&pdf).unwrap().get_pages().len(), 2);
        let (merged, _) = merge_pdfs(&[pdf.clone(), pdf.clone()], &Options::default()).unwrap();
        assert_eq!(load_pdf(&merged).unwrap().get_pages().len(), 4, "merge keeps every page");
        let parts = split_pdf(&merged, &Options::default()).unwrap();
        assert_eq!(parts.len(), 4);
        let one = split_pdf(&merged, &Options { pages: Some("2-3".into()), ..Default::default() }).unwrap();
        assert_eq!(load_pdf(&one[0].0).unwrap().get_pages().len(), 2);
        // A PDF made of big pictures shrinks.
        let big = tmp("big.png");
        photo(4000, 3000).save(&big).unwrap();
        let (bigpdf, before) = images_to_pdf(&[big], &Options { quality: Some(95), ..Default::default() }).unwrap();
        let (small, after) = shrink_pdf(&bigpdf, &Options { preset: Some("small".into()), ..Default::default() }).unwrap();
        println!("pdf shrink: {before} → {after} {}", small.display());
        assert!(after < before / 2);
        assert_eq!(load_pdf(&small).unwrap().get_pages().len(), 1);
    }

    #[test]
    fn qr_round_trip() {
        use base64::Engine;
        let url = workshop_qr("https://island.thegrandeur.studio".into()).unwrap();
        let png = base64::engine::general_purpose::STANDARD.decode(url.trim_start_matches("data:image/png;base64,")).unwrap();
        let img = image::load_from_memory(&png).unwrap();
        assert_eq!(read_qr(&img), vec!["https://island.thegrandeur.studio".to_string()]);
    }

    /// Reads the text in a real screenshot (made by the test script beforehand).
    #[cfg(windows)]
    #[test]
    fn ocr_reads_a_screenshot() {
        let _ = unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED) };
        let shot = tmp("text.png");
        if !shot.exists() {
            return;
        }
        let text = winrt::ocr(&shot).unwrap();
        println!("ocr: {text:?}");
        assert!(text.contains("Invoice October") && text.contains("1,240.50"));
    }

    #[cfg(windows)]
    #[test]
    fn video_shrink_and_audio() {
        let _ = unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED) };
        let sample = PathBuf::from(r"C:\Windows\SystemApps\Microsoft.Windows.CloudExperienceHost_cw5n1h2txyewy\media\oobe-intro.mp4");
        if !sample.exists() {
            return println!("no sample video here");
        }
        let src = tmp("clip.mp4");
        std::fs::copy(&sample, &src).unwrap();
        let seen = std::sync::Arc::new(std::sync::Mutex::new(0.0f64));
        let s2 = seen.clone();
        let (out, bytes) = winrt::transcode(&src, &tmp(""), "480", move |f| *s2.lock().unwrap() = f).unwrap();
        println!("video → {} ({} → {} bytes), last progress {:.2}", out.display(), size_of(&src), bytes, *seen.lock().unwrap());
        assert!(bytes > 1000 && out.extension().unwrap() == "mp4");
        let (audio, ab) = winrt::transcode(&src, &tmp(""), "audio", |_| {}).unwrap_or_else(|e| { println!("audio: {e}"); (PathBuf::new(), 0) });
        println!("audio → {} ({ab} bytes)", audio.display());
    }

    #[test]
    fn windows_ocr_and_pdf_pages() {
        let _ = unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED) };
        let a = tmp("page.jpg");
        photo(1200, 1600).save(&a).unwrap();
        let (pdf, _) = images_to_pdf(&[a], &Options::default()).unwrap();
        let pages = winrt::pdf_to_images(&pdf, &tmp(""), &Options::default()).unwrap();
        println!("pdf → images: {:?}", pages);
        assert_eq!(pages.len(), 1);
        // OCR works when Windows has a recognition language; a picture without text gives "".
        match winrt::ocr(&pages[0].0) {
            Ok(t) => println!("ocr ok ({} chars)", t.len()),
            Err(e) => println!("ocr unavailable here: {e}"),
        }
    }
}
