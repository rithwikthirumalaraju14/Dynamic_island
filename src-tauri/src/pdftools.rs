//! The Workshop's PDF desk, iLovePDF-style but on this PC: rotate, remove / extract / reorder
//! pages, page numbers, watermark, password protect / unlock, PDF → text, plus conversions that
//! borrow what Windows already has: Microsoft Office (or LibreOffice) for Word / Excel /
//! PowerPoint ↔ PDF, and Microsoft Edge for web pages → PDF. Nothing is uploaded.

use crate::workshop::{load_pdf, out_dir, parse_pages, pin_inherited, stem_of, unique, write, Options};
use lopdf::{dictionary, Document, Object, ObjectId, Stream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

type Made = Result<(PathBuf, u64), String>;

fn save(mut doc: Document, src: &Path, o: &Options, suffix: &str) -> Made {
    doc.prune_objects();
    doc.compress();
    let mut buf = Vec::new();
    doc.save_to(&mut buf).map_err(|e| e.to_string())?;
    let out = unique(&out_dir(src, o), &stem_of(src), suffix, "pdf");
    Ok((out.clone(), write(&out, &buf)?))
}

fn pages_of(doc: &Document) -> Vec<ObjectId> {
    doc.get_pages().values().copied().collect()
}

// ───────────────────────── pages ─────────────────────────

/// Turn every page by `angle` (90 = clockwise).
pub fn rotate(src: &Path, o: &Options) -> Made {
    let mut doc = load_pdf(src)?;
    let angle = o.angle.unwrap_or(90);
    for id in pages_of(&doc) {
        pin_inherited(&mut doc, id);
        let d = doc.get_dictionary_mut(id).map_err(|e| e.to_string())?;
        let cur = d.get(b"Rotate").and_then(Object::as_i64).unwrap_or(0);
        d.set("Rotate", (cur + angle as i64).rem_euclid(360));
    }
    save(doc, src, o, &format!(" - rotated {angle}°"))
}

/// Keep only these pages (`remove` = false) or drop them (`remove` = true).
pub fn pick_pages(src: &Path, o: &Options, remove: bool) -> Made {
    let mut doc = load_pdf(src)?;
    let n = doc.get_pages().len() as u32;
    let spec = o.pages.clone().unwrap_or_default();
    let chosen = parse_pages(&spec, n);
    if chosen.is_empty() {
        return Err(format!("No pages match \"{spec}\" (this PDF has {n})."));
    }
    let drop: Vec<u32> = if remove { chosen.clone() } else { (1..=n).filter(|p| !chosen.contains(p)).collect() };
    if drop.len() as u32 >= n {
        return Err("That would leave no pages.".into());
    }
    doc.delete_pages(&drop);
    let tag = spec.replace(' ', "");
    save(doc, src, o, &if remove { format!(" - without {tag}") } else { format!(" - pages {tag}") })
}

/// "3, 1, 2, 5-7" in that order (pages not listed are left out; repeats are ignored).
pub fn parse_order(spec: &str, n: u32) -> Vec<u32> {
    let mut out = Vec::new();
    for part in spec.split([',', ';', ' ']).filter(|s| !s.is_empty()) {
        let (a, b) = match part.split_once('-') {
            Some((a, b)) => (a.trim().parse().unwrap_or(0), if b.trim().is_empty() { n } else { b.trim().parse().unwrap_or(0) }),
            None => {
                let v = part.trim().parse().unwrap_or(0);
                (v, v)
            }
        };
        let range: Vec<u32> = if a <= b { (a..=b).collect() } else { (b..=a).rev().collect() };
        for p in range {
            if p >= 1 && p <= n && !out.contains(&p) {
                out.push(p);
            }
        }
    }
    out
}

/// Put the pages in a new order ("reverse" reverses them).
pub fn reorder(src: &Path, o: &Options) -> Made {
    let mut doc = load_pdf(src)?;
    let pages = pages_of(&doc);
    let n = pages.len() as u32;
    let spec = o.pages.clone().unwrap_or_default();
    let order: Vec<u32> = if spec.trim().eq_ignore_ascii_case("reverse") { (1..=n).rev().collect() } else { parse_order(&spec, n) };
    if order.is_empty() {
        return Err(format!("Type the new order, like \"3, 1, 2\" (this PDF has {n} pages)."));
    }
    let root = doc.catalog().and_then(|c| c.get(b"Pages")).and_then(Object::as_reference).map_err(|e| e.to_string())?;
    for &id in &pages {
        pin_inherited(&mut doc, id);
    }
    let kids: Vec<Object> = order.iter().map(|&p| Object::Reference(pages[p as usize - 1])).collect();
    for &p in &order {
        if let Ok(d) = doc.get_dictionary_mut(pages[p as usize - 1]) {
            d.set("Parent", root);
        }
    }
    let rd = doc.get_dictionary_mut(root).map_err(|e| e.to_string())?;
    rd.set("Kids", kids);
    rd.set("Count", order.len() as i64);
    save(doc, src, o, if spec.trim().eq_ignore_ascii_case("reverse") { " - reversed" } else { " - reordered" })
}

// ───────────────────────── stamping: page numbers, watermark ─────────────────────────

/// Adds a font (Helvetica) and, if asked, a transparency to a page's resources.
fn add_resources(doc: &mut Document, page: ObjectId, font: ObjectId, gs: Option<ObjectId>) -> Result<(), String> {
    pin_inherited(doc, page);
    // Each kind of resource may be inline or a reference: make our own inline copy to add to.
    let mut res = match doc.get_dictionary(page).ok().and_then(|d| d.get(b"Resources").ok()).cloned() {
        Some(Object::Reference(id)) => doc.get_dictionary(id).cloned().unwrap_or_default(),
        Some(Object::Dictionary(d)) => d,
        _ => lopdf::Dictionary::new(),
    };
    let sub = |res: &mut lopdf::Dictionary, key: &[u8], name: &str, id: ObjectId| {
        let mut d = match res.get(key).ok().cloned() {
            Some(Object::Reference(r)) => doc.get_dictionary(r).cloned().unwrap_or_default(),
            Some(Object::Dictionary(d)) => d,
            _ => lopdf::Dictionary::new(),
        };
        d.set(name, id);
        res.set(key.to_vec(), d);
    };
    sub(&mut res, b"Font", "MIF1", font);
    if let Some(g) = gs {
        sub(&mut res, b"ExtGState", "MIG1", g);
    }
    doc.get_dictionary_mut(page).map_err(|e| e.to_string())?.set("Resources", res);
    Ok(())
}

/// Draw `ops` on top of a page, isolated from whatever state the page leaves behind.
fn stamp(doc: &mut Document, page: ObjectId, ops: String) -> Result<(), String> {
    let mut list: Vec<Object> = match doc.get_dictionary(page).ok().and_then(|d| d.get(b"Contents").ok()).cloned() {
        Some(Object::Reference(id)) => vec![Object::Reference(id)],
        Some(Object::Array(a)) => a,
        _ => vec![],
    };
    let pre = doc.add_object(Stream::new(lopdf::Dictionary::new(), b"q\n".to_vec()));
    let post = doc.add_object(Stream::new(lopdf::Dictionary::new(), format!("\nQ\n{ops}").into_bytes()));
    list.insert(0, Object::Reference(pre));
    list.push(Object::Reference(post));
    doc.get_dictionary_mut(page).map_err(|e| e.to_string())?.set("Contents", list);
    Ok(())
}

fn media_box(doc: &Document, page: ObjectId) -> (f32, f32, f32, f32) {
    let num = |o: &Object| o.as_float().ok().or_else(|| o.as_i64().ok().map(|v| v as f32)).unwrap_or(0.0);
    doc.get_dictionary(page)
        .ok()
        .and_then(|d| d.get(b"CropBox").or_else(|_| d.get(b"MediaBox")).ok())
        .and_then(|o| o.as_array().ok())
        .filter(|a| a.len() == 4)
        .map(|a| (num(&a[0]), num(&a[1]), num(&a[2]), num(&a[3])))
        .unwrap_or((0.0, 0.0, 612.0, 792.0))
}

/// Text for a PDF string in WinAnsi (Helvetica's encoding): brackets and backslashes escaped,
/// characters it can't show dropped.
fn pdf_text(s: &str) -> String {
    s.chars()
        .filter_map(|c| match c {
            '(' | ')' | '\\' => Some(format!("\\{c}")),
            c if (c as u32) < 0x7f && c as u32 >= 0x20 => Some(c.to_string()),
            c if (c as u32) >= 0xa0 && (c as u32) <= 0xff => Some(format!("\\{:03o}", c as u32)),
            _ => None,
        })
        .collect()
}

fn helvetica(doc: &mut Document) -> ObjectId {
    doc.add_object(dictionary! { "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica", "Encoding" => "WinAnsiEncoding" })
}

/// Page numbers: `format` "n" (bottom centre: 1, 2, 3) or "of" (bottom right: Page 1 of 9).
pub fn number_pages(src: &Path, o: &Options) -> Made {
    let mut doc = load_pdf(src)?;
    let pages = pages_of(&doc);
    let n = pages.len();
    let font = helvetica(&mut doc);
    let style = o.format.clone().unwrap_or_else(|| "n".into());
    for (i, &page) in pages.iter().enumerate() {
        add_resources(&mut doc, page, font, None)?;
        let (x0, y0, x1, _) = media_box(&doc, page);
        let text = if style == "of" { format!("Page {} of {n}", i + 1) } else { format!("{}", i + 1) };
        let size = 10.0;
        let w = text.len() as f32 * size * 0.5;
        let x = if style == "of" { x1 - 36.0 - w } else { (x0 + x1) / 2.0 - w / 2.0 };
        let y = y0 + 24.0;
        stamp(&mut doc, page, format!("BT 0.35 0.35 0.38 rg /MIF1 {size} Tf {x:.1} {y:.1} Td ({}) Tj ET", pdf_text(&text)))?;
    }
    save(doc, src, o, " - numbered")
}

/// A big, light, diagonal watermark across every page.
pub fn watermark(src: &Path, o: &Options) -> Made {
    let text = o.text.clone().unwrap_or_default();
    let text = text.trim();
    if text.is_empty() {
        return Err("Type the watermark's text.".into());
    }
    let mut doc = load_pdf(src)?;
    let font = helvetica(&mut doc);
    let gs = doc.add_object(dictionary! { "Type" => "ExtGState", "ca" => 0.16, "CA" => 0.16 });
    let t = pdf_text(text);
    for page in pages_of(&doc) {
        add_resources(&mut doc, page, font, Some(gs))?;
        let (x0, y0, x1, y1) = media_box(&doc, page);
        let (w, h) = (x1 - x0, y1 - y0);
        let diag = (w * w + h * h).sqrt();
        let size = (diag * 0.7 / (text.chars().count() as f32 * 0.55)).clamp(18.0, 120.0);
        let a = h.atan2(w);
        let (c, s) = (a.cos(), a.sin());
        let tw = text.chars().count() as f32 * size * 0.55;
        let (cx, cy) = (x0 + w / 2.0, y0 + h / 2.0);
        stamp(&mut doc, page, format!("/MIG1 gs BT 0.45 0.45 0.5 rg /MIF1 {size:.1} Tf {c:.4} {s:.4} {:.4} {c:.4} {cx:.1} {cy:.1} Tm {:.1} {:.1} Td ({t}) Tj ET", -s, -tw / 2.0, -size * 0.35))?;
    }
    save(doc, src, o, " - watermarked")
}

// ───────────────────────── passwords ─────────────────────────

fn random_key() -> [u8; 32] {
    use std::hash::{BuildHasher, Hasher};
    let mut key = [0u8; 32];
    for chunk in key.chunks_mut(8) {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos());
        chunk.copy_from_slice(&h.finish().to_le_bytes());
    }
    key
}

/// Lock with a password (AES-256): it's needed to open the file.
pub fn protect(src: &Path, o: &Options) -> Made {
    use lopdf::encryption::crypt_filters::{Aes256CryptFilter, CryptFilter};
    let pw = o.text.clone().unwrap_or_default();
    if pw.is_empty() {
        return Err("Choose a password.".into());
    }
    let mut doc = load_pdf(src)?;
    doc.compress();
    let filter: std::sync::Arc<dyn CryptFilter> = std::sync::Arc::new(Aes256CryptFilter);
    let key = random_key();
    let state = lopdf::EncryptionState::try_from(lopdf::EncryptionVersion::V5 {
        encrypt_metadata: true,
        crypt_filters: std::collections::BTreeMap::from([(b"StdCF".to_vec(), filter)]),
        file_encryption_key: &key,
        stream_filter: b"StdCF".to_vec(),
        string_filter: b"StdCF".to_vec(),
        owner_password: &pw,
        user_password: &pw,
        permissions: lopdf::Permissions::all(),
    })
    .map_err(|e| e.to_string())?;
    doc.encrypt(&state).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    doc.save_to(&mut buf).map_err(|e| e.to_string())?;
    let out = unique(&out_dir(src, o), &stem_of(src), " - protected", "pdf");
    Ok((out.clone(), write(&out, &buf)?))
}

/// Take the password off (you need to know it).
pub fn unlock(src: &Path, o: &Options) -> Made {
    let pw = o.text.clone().unwrap_or_default();
    let doc = Document::load_with_password(src, &pw).map_err(|_| "That password doesn't open this PDF.".to_string())?;
    if doc.is_encrypted() {
        return Err("That password doesn't open this PDF.".into());
    }
    let mut doc = doc;
    doc.trailer.remove(b"Encrypt");
    save(doc, src, o, " - unlocked")
}

/// Is this PDF locked with a password?
pub fn is_locked(p: &Path) -> bool {
    Document::load(p).map(|d| d.is_encrypted()).unwrap_or(false)
}

/// Page count (for the page pickers), cheap enough for files up to ~60 MB.
pub fn page_count(p: &Path) -> Option<u32> {
    if std::fs::metadata(p).map(|m| m.len()).unwrap_or(u64::MAX) > 60_000_000 {
        return None;
    }
    Document::load(p).ok().filter(|d| !d.is_encrypted()).map(|d| d.get_pages().len() as u32)
}

/// The text of a PDF (its real text; scanned pages are left to OCR by the caller).
pub fn text_of(src: &Path) -> Result<String, String> {
    let doc = load_pdf(src)?;
    let n: Vec<u32> = doc.get_pages().keys().copied().collect();
    let t = doc.extract_text(&n).unwrap_or_default();
    Ok(t.lines().map(str::trim_end).collect::<Vec<_>>().join("\n").trim().to_string())
}

// ───────────────────────── borrowed engines: Office, LibreOffice, Edge ─────────────────────────

/// Run a program hidden, giving up after `limit`.
fn run_hidden(mut cmd: Command, limit: Duration) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let start = Instant::now();
    loop {
        if let Some(st) = child.try_wait().map_err(|e| e.to_string())? {
            return if st.success() { Ok(()) } else { Err(format!("exit {}", st.code().unwrap_or(-1))) };
        }
        if start.elapsed() > limit {
            let _ = child.kill();
            return Err("It took too long.".into());
        }
        std::thread::sleep(Duration::from_millis(120));
    }
}

fn find(paths: &[&str]) -> Option<PathBuf> {
    let pf = |v: &str| std::env::var(v).ok();
    let roots = [pf("ProgramFiles"), pf("ProgramFiles(x86)"), pf("LOCALAPPDATA")];
    for p in paths {
        for r in roots.iter().flatten() {
            let full = Path::new(r).join(p);
            if full.exists() {
                return Some(full);
            }
        }
    }
    None
}

fn soffice() -> Option<PathBuf> {
    find(&["LibreOffice\\program\\soffice.exe"])
}

pub fn edge() -> Option<PathBuf> {
    find(&["Microsoft\\Edge\\Application\\msedge.exe"])
}

/// An Office automation script: Word, Excel or PowerPoint opens the file unseen and saves it.
/// It notes the process it started (in `$pidFile`), so a stuck one can be closed: never an Office
/// window you have open yourself.
fn office_script(app: &str, to_word: bool) -> String {
    const SCRIPT: &str = r#"param($in, $out, $pidFile)
$ErrorActionPreference = 'Stop'
QUIET
$before = @(Get-Process PROC -ErrorAction SilentlyContinue | ForEach-Object Id)
$x = New-Object -ComObject COMAPP
Get-Process PROC -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object Id | Set-Content $pidFile
BODY
"#;
    // Word asks "Word will now convert your PDF…" even when hidden: switch that question off.
    const QUIET_PDF: &str = r#"foreach ($v in '16.0', '15.0') {
  if (Test-Path "HKCU:\Software\Microsoft\Office\$v\Word") {
    $k = "HKCU:\Software\Microsoft\Office\$v\Word\Options"
    New-Item -Path $k -Force | Out-Null
    Set-ItemProperty -Path $k -Name DisableConvertPdfWarning -Value 1 -Type DWord
  }
}"#;
    let (proc, com, body) = match app {
        "excel" => ("EXCEL", "Excel.Application", "$x.Visible = $false; $x.DisplayAlerts = $false\ntry { $b = $x.Workbooks.Open($in, 0, $true); $b.ExportAsFixedFormat(0, $out); $b.Close($false) } finally { $x.Quit() }"),
        "powerpoint" => ("POWERPNT", "PowerPoint.Application", "try { $d = $x.Presentations.Open($in, -1, 0, 0); $d.SaveAs($out, 32); $d.Close() } finally { $x.Quit() }"),
        _ if to_word => ("WINWORD", "Word.Application", "$x.Visible = $false; $x.DisplayAlerts = 0\ntry { $d = $x.Documents.Open($in, $false, $true); $d.SaveAs2($out, 16); $d.Close(0) } finally { $x.Quit() }"),
        _ => ("WINWORD", "Word.Application", "$x.Visible = $false; $x.DisplayAlerts = 0\ntry { $d = $x.Documents.Open($in, $false, $true); $d.ExportAsFixedFormat($out, 17); $d.Close(0) } finally { $x.Quit() }"),
    };
    SCRIPT.replace("QUIET", if to_word { QUIET_PDF } else { "" }).replace("PROC", proc).replace("COMAPP", com).replace("BODY", body)
}

fn via_office(app: &str, src: &Path, out: &Path, to_word: bool) -> Result<(), String> {
    let script = std::env::temp_dir().join(format!("my-island-{app}.ps1"));
    std::fs::write(&script, office_script(app, to_word)).map_err(|e| e.to_string())?;
    let pid_file = std::env::temp_dir().join(format!("my-island-{app}.pid"));
    let _ = std::fs::remove_file(&pid_file);
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]).arg(&script).arg(src).arg(out).arg(&pid_file);
    let r = run_hidden(cmd, Duration::from_secs(150));
    // Stuck or failed: close the Office process this run started (only that one).
    if r.is_err() {
        if let Ok(ids) = std::fs::read_to_string(&pid_file) {
            for id in ids.split_whitespace().filter(|s| s.chars().all(|c| c.is_ascii_digit())) {
                let mut kill = Command::new("taskkill");
                kill.args(["/F", "/PID", id]);
                let _ = run_hidden(kill, Duration::from_secs(10));
            }
        }
    }
    let _ = std::fs::remove_file(&script);
    let _ = std::fs::remove_file(&pid_file);
    r?;
    if out.exists() && std::fs::metadata(out).map(|m| m.len()).unwrap_or(0) > 0 { Ok(()) } else { Err("Office didn't produce a file.".into()) }
}

fn via_libreoffice(src: &Path, dir: &Path, to: &str, import_pdf: bool) -> Result<PathBuf, String> {
    let exe = soffice().ok_or("no LibreOffice")?;
    let tmp = std::env::temp_dir().join(format!("my-island-lo-{}", std::process::id()));
    let _ = std::fs::create_dir_all(&tmp);
    let mut cmd = Command::new(exe);
    cmd.arg("--headless");
    if import_pdf {
        cmd.arg("--infilter=writer_pdf_import");
    }
    cmd.args(["--convert-to", to, "--outdir"]).arg(&tmp).arg(src);
    run_hidden(cmd, Duration::from_secs(240))?;
    let made = tmp.join(format!("{}.{}", stem_of(src), to.split(':').next().unwrap_or(to)));
    if !made.exists() {
        return Err("LibreOffice didn't produce a file.".into());
    }
    let ext = to.split(':').next().unwrap_or(to);
    let out = unique(dir, &stem_of(src), "", ext);
    std::fs::rename(&made, &out).or_else(|_| std::fs::copy(&made, &out).map(|_| ()))
        .map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir_all(&tmp);
    Ok(out)
}

const NO_OFFICE: &str = "This needs Microsoft Office (Word, Excel or PowerPoint) or the free LibreOffice installed on this PC.";

fn office_app(ext: &str) -> &'static str {
    match ext {
        "xls" | "xlsx" | "xlsm" | "csv" | "ods" => "excel",
        "ppt" | "pptx" | "pps" | "ppsx" | "odp" => "powerpoint",
        _ => "word",
    }
}

/// Word, Excel or PowerPoint (or OpenDocument) → PDF.
pub fn office_to_pdf(src: &Path, o: &Options) -> Made {
    let ext = src.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let dir = out_dir(src, o);
    let out = unique(&dir, &stem_of(src), "", "pdf");
    let made = match via_office(office_app(&ext), src, &out, false) {
        Ok(()) => out,
        Err(_) => {
            let _ = std::fs::remove_file(&out);
            via_libreoffice(src, &dir, "pdf", false).map_err(|_| NO_OFFICE.to_string())?
        }
    };
    let b = std::fs::metadata(&made).map(|m| m.len()).unwrap_or(0);
    Ok((made, b))
}

/// PDF → an editable Word document (Word reflows the PDF; best for text documents).
pub fn pdf_to_word(src: &Path, o: &Options) -> Made {
    let dir = out_dir(src, o);
    let out = unique(&dir, &stem_of(src), "", "docx");
    let made = match via_office("word", src, &out, true) {
        Ok(()) => out,
        Err(_) => {
            let _ = std::fs::remove_file(&out);
            via_libreoffice(src, &dir, "docx:MS Word 2007 XML", true).map_err(|_| "This needs Microsoft Word or the free LibreOffice installed on this PC.".to_string())?
        }
    };
    let b = std::fs::metadata(&made).map(|m| m.len()).unwrap_or(0);
    Ok((made, b))
}

/// A web page (a link or a saved .html file) → PDF, printed by Microsoft Edge in the background.
pub fn web_to_pdf(src: Option<&Path>, url: Option<&str>, o: &Options) -> Made {
    let exe = edge().ok_or("Microsoft Edge isn't installed.")?;
    let (target, stem, dir) = match (src, url) {
        (Some(p), _) => (format!("file:///{}", p.display().to_string().replace('\\', "/")), stem_of(p), out_dir(p, o)),
        (None, Some(u)) => {
            let u = if u.contains("://") { u.to_string() } else { format!("https://{u}") };
            let host = u.split("://").nth(1).unwrap_or(&u).split('/').next().unwrap_or("page").replace(':', "-");
            let dir = o.out_dir.clone().map(PathBuf::from).unwrap_or_else(|| std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join("Downloads")).unwrap_or_else(std::env::temp_dir));
            (u, host, dir)
        }
        _ => return Err("Give a link or an .html file.".into()),
    };
    let out = unique(&dir, &stem, "", "pdf");
    let profile = std::env::temp_dir().join("my-island-edge-print");
    let mut cmd = Command::new(exe);
    cmd.args(["--headless=new", "--disable-gpu", "--no-first-run", "--no-pdf-header-footer", "--run-all-compositor-stages-before-draw", "--virtual-time-budget=8000"])
        .arg(format!("--user-data-dir={}", profile.display()))
        .arg(format!("--print-to-pdf={}", out.display()))
        .arg(&target);
    run_hidden(cmd, Duration::from_secs(90))?;
    let b = std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
    if b == 0 {
        return Err("Edge couldn't print that page.".into());
    }
    Ok((out, b))
}
