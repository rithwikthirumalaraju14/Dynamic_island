//! Phone ⇄ PC over your Wi-Fi. While the Phone tool is open, a tiny web server on this PC lets a
//! phone download the files you chose and send files back (saved to Downloads\My Island).
//! Nothing goes through the internet, and it stops by itself after 15 minutes without use.
//!
//! Safety:
//! - Every address needs a secret code (in the QR's link); without it there's nothing to see.
//! - Everything is encrypted end to end (XSalsa20-Poly1305, the NaCl "secretbox"): file names,
//!   lists and contents, in 1 MB pieces that can't be read, changed, reordered or cut short.
//!   The key is in the link after the `#`, which browsers never send over the network, so
//!   someone listening on the Wi-Fi sees only scrambled data. The phone's page does its part
//!   with TweetNaCl (public domain), since plain-http pages can't use the browser's own crypto.
//! - The first time a phone connects, you're asked on the PC whether to allow it.
//! - Codes and keys come from Windows' cryptographic random generator.

use crypto_secretbox::aead::{Aead, KeyInit};
use crypto_secretbox::{Key, Nonce, XSalsa20Poly1305};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{IpAddr, UdpSocket};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// Plain bytes in each encrypted piece.
const CHUNK: usize = 1 << 20;
const TAG: usize = 16;
const IDLE: Duration = Duration::from_secs(15 * 60);
const NACL_JS: &str = include_str!("../assets/tweetnacl-fast.min.js");

#[derive(Clone, Serialize)]
pub struct ShareInfo {
    pub url: String,
    pub qr: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PhoneEvent {
    /// "ask" (a phone wants in), "visit", "download", "received", "cancelled", "left" (the phone
    /// disconnected), "text" (the phone sent text: it's in `name`), "stopped".
    kind: &'static str,
    name: String,
    path: Option<String>,
    bytes: u64,
    /// "ask": who's asking.
    ip: Option<String>,
    device: Option<String>,
}

/// How far a transfer is (`dir`: "down" = PC → phone, "up" = phone → PC).
#[derive(Clone, Serialize)]
struct PhoneProgress {
    dir: &'static str,
    name: String,
    done: u64,
    total: u64,
}

/// Tells the island how a transfer is going, a few times a second at most (and always at the end).
struct Ticker {
    app: AppHandle,
    dir: &'static str,
    name: String,
    total: u64,
    last: Instant,
}

impl Ticker {
    fn new(app: &AppHandle, dir: &'static str, name: &str, total: u64) -> Self {
        let t = Ticker { app: app.clone(), dir, name: name.to_string(), total, last: Instant::now() - Duration::from_secs(1) };
        t.send(0);
        t
    }
    fn send(&self, done: u64) {
        let _ = self.app.emit_to("main", "phone://progress", PhoneProgress { dir: self.dir, name: self.name.clone(), done, total: self.total });
    }
    fn tick(&mut self, done: u64) {
        if done >= self.total || self.last.elapsed() >= Duration::from_millis(180) {
            self.last = Instant::now();
            self.send(done.min(self.total));
        }
    }
}

impl PhoneEvent {
    fn new(kind: &'static str) -> Self {
        PhoneEvent { kind, name: String::new(), path: None, bytes: 0, ip: None, device: None }
    }
}

/// A file coming in from the phone, piece by piece.
struct Upload {
    part: PathBuf,
    file: std::fs::File,
    prefix: [u8; 16],
    name: String,
    next: u64,
    written: u64,
    ticker: Ticker,
}

struct Session {
    token: String,
    key: [u8; 32],
    files: Vec<PathBuf>,
    port: u16,
    stop: Arc<AtomicBool>,
    last_use: Arc<Mutex<Instant>>,
    allowed: HashSet<IpAddr>,
    asked: HashSet<IpAddr>,
    denied: HashSet<IpAddr>,
    uploads: HashMap<String, Upload>,
    /// Text sent from the PC (newest first): the phone shows it with a Copy button.
    texts: Vec<String>,
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("Windows' random generator");
    b
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    (0..s.len()).step_by(2).map(|i| s.get(i..i + 2).and_then(|h| u8::from_str_radix(h, 16).ok())).collect()
}

fn b64u(b: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}

fn unb64u(s: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(s.trim_end_matches('=')).ok()
}

/// The nonce of piece `i`: a random prefix for the transfer, the piece number, and whether it's
/// the last one (so a transfer can't be cut short or reordered unnoticed).
fn nonce(prefix: &[u8; 16], i: u64, last: bool) -> [u8; 24] {
    let mut n = [0u8; 24];
    n[..16].copy_from_slice(prefix);
    n[16..].copy_from_slice(&(i | if last { 1 << 63 } else { 0 }).to_be_bytes());
    n
}

/// This PC's address on the local network (no packet is sent).
fn lan_ip() -> Option<String> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("8.8.8.8:80").ok()?;
    Some(s.local_addr().ok()?.ip().to_string())
}

fn link(ip: &str, s: &Session) -> Result<ShareInfo, String> {
    // The key goes after the `#`: browsers never send that part to the server, or anywhere.
    let url = format!("http://{ip}:{}/{}/#k={}", s.port, s.token, b64u(&s.key));
    Ok(ShareInfo { qr: crate::workshop::qr_data_url(&url)?, url })
}

/// Share these files (may be none: then the page is just for sending to the PC).
#[tauri::command]
pub fn phone_share(app: AppHandle, files: Vec<String>) -> Result<ShareInfo, String> {
    let ip = lan_ip().ok_or("This PC isn't on a network")?;
    let files: Vec<PathBuf> = files.into_iter().map(PathBuf::from).filter(|p| p.is_file()).collect();
    let mut guard = SESSION.lock().unwrap();
    // Already running: just swap the files (same link; an open phone page picks them up).
    if let Some(s) = guard.as_mut() {
        if !s.stop.load(Ordering::Relaxed) {
            s.files = files;
            *s.last_use.lock().unwrap() = Instant::now();
            return link(&ip, s);
        }
    }
    let server = tiny_http::Server::http("0.0.0.0:0").map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().map(|a| a.port()).ok_or("No port")?;
    let stop = Arc::new(AtomicBool::new(false));
    let last_use = Arc::new(Mutex::new(Instant::now()));
    let s = Session { token: hex(&random::<12>()), key: random::<32>(), files, port, stop: stop.clone(), last_use: last_use.clone(), allowed: HashSet::new(), asked: HashSet::new(), denied: HashSet::new(), uploads: HashMap::new(), texts: Vec::new() };
    let info = link(&ip, &s)?;
    let tok = s.token.clone();
    *guard = Some(s);
    drop(guard);
    std::thread::spawn(move || serve(app, server, tok, stop, last_use));
    Ok(info)
}

#[tauri::command]
pub fn phone_stop() {
    if let Some(s) = SESSION.lock().unwrap().take() {
        s.stop.store(true, Ordering::Relaxed);
        for (_, u) in s.uploads {
            let _ = std::fs::remove_file(u.part);
        }
    }
}

/// Your answer to "Allow this phone?".
#[tauri::command]
pub fn phone_allow(ip: String, allow: bool) {
    let Ok(ip) = ip.parse::<IpAddr>() else { return };
    if let Some(s) = SESSION.lock().unwrap().as_mut() {
        s.asked.remove(&ip);
        if allow {
            s.allowed.insert(ip);
            s.denied.remove(&ip);
        } else {
            s.denied.insert(ip);
        }
    }
}

fn header(k: &str, v: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap()
}

fn text(status: u16, body: impl Into<String>) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    tiny_http::Response::from_string(body.into()).with_status_code(status).with_header(header("Cache-Control", "no-store"))
}

/// "iPhone", "Android · SM-S918B"… from the browser's description of itself.
fn device_of(ua: &str) -> String {
    if ua.contains("iPhone") {
        return "iPhone".into();
    }
    if ua.contains("iPad") {
        return "iPad".into();
    }
    if let Some(rest) = ua.split("Android").nth(1) {
        let model = rest.split(';').nth(1).map(|m| m.split(')').next().unwrap_or("").trim().to_string()).filter(|m| !m.is_empty() && m != "K");
        return model.map(|m| format!("Android · {m}")).unwrap_or_else(|| "Android phone".into());
    }
    "A phone".into()
}

/// Streams a file as encrypted pieces: the transfer's prefix, then each piece sealed.
struct Sealed {
    file: std::fs::File,
    cipher: XSalsa20Poly1305,
    prefix: [u8; 16],
    pieces: u64,
    i: u64,
    out: Vec<u8>,
    pos: usize,
    /// Progress for the island (None in tests).
    ticker: Option<Ticker>,
    sent: u64,
}

impl Read for Sealed {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if self.pos >= self.out.len() {
            if self.i >= self.pieces {
                return Ok(0);
            }
            let mut plain = vec![0u8; CHUNK];
            let mut got = 0;
            while got < CHUNK {
                let n = self.file.read(&mut plain[got..])?;
                if n == 0 {
                    break;
                }
                got += n;
            }
            plain.truncate(got);
            self.sent += got as u64;
            let sent = self.sent;
            if let Some(t) = self.ticker.as_mut() {
                t.tick(sent);
            }
            let last = self.i + 1 == self.pieces;
            self.out = self.cipher.encrypt(Nonce::from_slice(&nonce(&self.prefix, self.i, last)), plain.as_slice()).map_err(|_| std::io::Error::other("seal"))?;
            self.pos = 0;
            self.i += 1;
        }
        let n = buf.len().min(self.out.len() - self.pos);
        buf[..n].copy_from_slice(&self.out[self.pos..self.pos + n]);
        self.pos += n;
        Ok(n)
    }
}

/// The prefix comes first, then the pieces.
struct WithPrefix {
    head: std::io::Cursor<Vec<u8>>,
    body: Sealed,
}

impl Read for WithPrefix {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.head.read(buf)?;
        if n > 0 { Ok(n) } else { self.body.read(buf) }
    }
}

fn serve(app: AppHandle, server: tiny_http::Server, tok: String, stop: Arc<AtomicBool>, last_use: Arc<Mutex<Instant>>) {
    let prefix = format!("/{tok}/");
    loop {
        if stop.load(Ordering::Relaxed) || last_use.lock().unwrap().elapsed() > IDLE {
            break;
        }
        let Ok(Some(mut req)) = server.recv_timeout(Duration::from_millis(500)) else { continue };
        let url = req.url().to_string();
        // Anything without the secret code gets nothing.
        let Some(rest) = url.strip_prefix(&prefix) else {
            let _ = req.respond(tiny_http::Response::empty(404));
            continue;
        };
        *last_use.lock().unwrap() = Instant::now();
        let ip = req.remote_addr().map(|a| a.ip());
        let (path, query) = rest.split_once('?').unwrap_or((rest, ""));
        let q = |k: &str| query.split('&').find_map(|kv| kv.strip_prefix(&format!("{k}=")).map(str::to_string));
        let mut guard = SESSION.lock().unwrap();
        let Some(s) = guard.as_mut().filter(|s| s.token == tok) else {
            let _ = req.respond(tiny_http::Response::empty(404));
            continue;
        };
        let allowed = ip.is_some_and(|ip| s.allowed.contains(&ip));
        let cipher = XSalsa20Poly1305::new(Key::from_slice(&s.key));
        match (req.method(), path) {
            (tiny_http::Method::Get, "") => {
                drop(guard);
                let _ = req.respond(tiny_http::Response::from_string(page()).with_header(header("Content-Type", "text/html; charset=utf-8")).with_header(header("Cache-Control", "no-store")));
            }
            // Knock knock: allowed, waiting for you to answer on the PC, or turned away.
            (tiny_http::Method::Get, "hello") => {
                let Some(ip) = ip else { continue };
                let state = if s.allowed.contains(&ip) {
                    "ok"
                } else if s.denied.contains(&ip) {
                    "denied"
                } else {
                    if s.asked.insert(ip) {
                        let ua = req.headers().iter().find(|h| h.field.equiv("User-Agent")).map(|h| h.value.to_string()).unwrap_or_default();
                        let _ = app.emit_to("main", "phone://event", PhoneEvent { ip: Some(ip.to_string()), device: Some(device_of(&ua)), ..PhoneEvent::new("ask") });
                    }
                    "wait"
                };
                drop(guard);
                let _ = req.respond(text(200, state));
                if state == "ok" {
                    let _ = app.emit_to("main", "phone://event", PhoneEvent::new("visit"));
                }
            }
            // The phone's Disconnect: it has to be allowed again to come back.
            (tiny_http::Method::Post, "bye") => {
                if let Some(ip) = ip {
                    s.allowed.remove(&ip);
                    s.asked.remove(&ip);
                }
                drop(guard);
                let _ = req.respond(text(200, "bye"));
                let _ = app.emit_to("main", "phone://event", PhoneEvent::new("left"));
            }
            _ if !allowed => {
                drop(guard);
                let _ = req.respond(text(403, "not allowed"));
            }
            // The list of files, sealed: names are private too.
            (tiny_http::Method::Get, "list") => {
                let files: Vec<serde_json::Value> = s.files.iter().map(|f| serde_json::json!({ "name": f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), "size": std::fs::metadata(f).map(|m| m.len()).unwrap_or(0) })).collect();
                let list = serde_json::json!({ "files": files, "texts": s.texts });
                let n = random::<24>();
                let sealed = cipher.encrypt(Nonce::from_slice(&n), serde_json::to_vec(&list).unwrap_or_default().as_slice()).unwrap_or_default();
                drop(guard);
                let _ = req.respond(text(200, b64u(&[n.as_slice(), &sealed].concat())));
            }
            (tiny_http::Method::Get, p) if p.starts_with("f/") => {
                let i: usize = p[2..].parse().unwrap_or(usize::MAX);
                let Some(f) = s.files.get(i).cloned() else {
                    drop(guard);
                    let _ = req.respond(tiny_http::Response::empty(404));
                    continue;
                };
                drop(guard);
                let Ok(file) = std::fs::File::open(&f) else {
                    let _ = req.respond(tiny_http::Response::empty(404));
                    continue;
                };
                let size = file.metadata().map(|m| m.len()).unwrap_or(0);
                let pieces = size.div_ceil(CHUNK as u64).max(1);
                let pre = random::<16>();
                let name = f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let ticker = Some(Ticker::new(&app, "down", &name, size));
                let body = WithPrefix { head: std::io::Cursor::new(pre.to_vec()), body: Sealed { file, cipher, prefix: pre, pieces, i: 0, out: Vec::new(), pos: 0, ticker, sent: 0 } };
                let len = 16 + size + pieces * TAG as u64;
                let resp = tiny_http::Response::new(tiny_http::StatusCode(200), vec![header("Content-Type", "application/octet-stream"), header("Cache-Control", "no-store")], body, Some(len as usize), None);
                let ok = req.respond(resp).is_ok();
                if ok {
                    let _ = app.emit_to("main", "phone://event", PhoneEvent { name, path: Some(f.display().to_string()), bytes: size, ..PhoneEvent::new("download") });
                } else {
                    let _ = app.emit_to("main", "phone://event", PhoneEvent { name, ..PhoneEvent::new("cancelled") });
                }
            }
            // Text from the phone (sealed like everything else): it lands on the PC's clipboard.
            (tiny_http::Method::Post, "text") => {
                drop(guard);
                let mut body = Vec::new();
                let _ = req.as_reader().take(MAX_TEXT as u64 + 64).read_to_end(&mut body);
                let opened = (body.len() > 24 && body.len() <= MAX_TEXT + 64).then(|| cipher.decrypt(Nonce::from_slice(&body[..24]), &body[24..]).ok()).flatten();
                match opened {
                    Some(t) => {
                        let _ = req.respond(text(200, "ok"));
                        let _ = app.emit_to("main", "phone://event", PhoneEvent { name: String::from_utf8_lossy(&t).into_owned(), ..PhoneEvent::new("text") });
                    }
                    None => {
                        let _ = req.respond(text(400, "bad"));
                    }
                }
            }
            // A piece of a file from the phone: opened, checked, written straight to disk.
            (tiny_http::Method::Post, "up") => {
                let (Some(id), Some(i)) = (q("u"), q("i").and_then(|v| v.parse::<u64>().ok())) else {
                    drop(guard);
                    let _ = req.respond(text(400, "bad"));
                    continue;
                };
                let last = q("f").as_deref() == Some("1");
                // The first piece names the file (sealed) and starts it.
                if i == 0 {
                    let name = q("name").and_then(|n| unb64u(&n)).filter(|b| b.len() > 24).and_then(|b| cipher.decrypt(Nonce::from_slice(&b[..24]), &b[24..]).ok()).map(|n| sanitize(&String::from_utf8_lossy(&n)));
                    let pre = q("p").and_then(|p| unhex(&p)).filter(|p| p.len() == 16);
                    let (Some(name), Some(pre)) = (name, pre) else {
                        drop(guard);
                        let _ = req.respond(text(400, "bad"));
                        continue;
                    };
                    let dir = downloads().join("My Island");
                    let _ = std::fs::create_dir_all(&dir);
                    let part = dir.join(format!(".{id}.part"));
                    let Ok(file) = std::fs::File::create(&part) else {
                        drop(guard);
                        let _ = req.respond(text(500, "disk"));
                        continue;
                    };
                    let mut prefix = [0u8; 16];
                    prefix.copy_from_slice(&pre);
                    let total = q("t").and_then(|t| t.parse::<u64>().ok()).unwrap_or(0);
                    let ticker = Ticker::new(&app, "up", &name, total);
                    s.uploads.insert(id.clone(), Upload { part, file, prefix, name, next: 0, written: 0, ticker });
                }
                let mut body = Vec::with_capacity(CHUNK + TAG);
                let read_ok = req.as_reader().take((CHUNK + TAG) as u64 + 1).read_to_end(&mut body).is_ok();
                let Some(up) = s.uploads.get_mut(&id) else {
                    drop(guard);
                    let _ = req.respond(text(400, "bad"));
                    continue;
                };
                let plain = if read_ok && up.next == i { cipher.decrypt(Nonce::from_slice(&nonce(&up.prefix, i, last)), body.as_slice()).ok() } else { None };
                let Some(plain) = plain.filter(|p| up.file.write_all(p).is_ok()) else {
                    // Tampered, out of order or unreadable: drop the whole file.
                    if let Some(up) = s.uploads.remove(&id) {
                        drop(up.file);
                        let _ = std::fs::remove_file(up.part);
                    }
                    drop(guard);
                    let _ = req.respond(text(400, "rejected"));
                    continue;
                };
                up.written += plain.len() as u64;
                let written = up.written;
                up.ticker.tick(written);
                up.next += 1;
                let done = if last { s.uploads.remove(&id) } else { None };
                drop(guard);
                if let Some(up) = done {
                    drop(up.file);
                    let dir = up.part.parent().map(PathBuf::from).unwrap_or_else(downloads);
                    let target = unique(&dir, &up.name);
                    if std::fs::rename(&up.part, &target).is_ok() {
                        let bytes = std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
                        let _ = app.emit_to("main", "phone://event", PhoneEvent { name: up.name, path: Some(target.display().to_string()), bytes, ..PhoneEvent::new("received") });
                    }
                }
                let _ = req.respond(text(200, "ok"));
            }
            _ => {
                drop(guard);
                let _ = req.respond(tiny_http::Response::empty(404));
            }
        }
    }
    stop.store(true, Ordering::Relaxed);
    // Only if this server's session is still the current one (a new link may have replaced it).
    let mut guard = SESSION.lock().unwrap();
    if guard.as_ref().is_some_and(|s| s.token == tok) {
        if let Some(s) = guard.take() {
            for (_, u) in s.uploads {
                let _ = std::fs::remove_file(u.part);
            }
        }
        drop(guard);
        let _ = app.emit_to("main", "phone://event", PhoneEvent::new("stopped"));
    }
}

fn downloads() -> PathBuf {
    std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join("Downloads")).unwrap_or_else(std::env::temp_dir)
}

fn sanitize(name: &str) -> String {
    let n: String = name.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let n = n.trim().trim_matches('.').to_string();
    if n.is_empty() { "from-phone".into() } else { n.chars().take(120).collect() }
}

fn unique(dir: &std::path::Path, name: &str) -> PathBuf {
    let p = dir.join(name);
    if !p.exists() {
        return p;
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) => (s.to_string(), format!(".{e}")),
        None => (name.to_string(), String::new()),
    };
    (2..).map(|i| dir.join(format!("{stem} ({i}){ext}"))).find(|p| !p.exists()).unwrap()
}

/// The page the phone sees. Everything secret happens in it with the key from the link's `#`.
/// The most text one message may carry (bytes).
const MAX_TEXT: usize = 64 * 1024;

/// What the phone shows under "From your PC" as text (newest first, at most 20).
#[tauri::command]
pub fn phone_texts(texts: Vec<String>) {
    if let Some(s) = SESSION.lock().unwrap().as_mut() {
        s.texts = texts.into_iter().filter(|t| !t.trim().is_empty()).map(|t| t.chars().take(MAX_TEXT / 4).collect()).take(20).collect();
    }
}

fn page() -> String {
    PAGE.replace("/*NACL*/", NACL_JS)
}

const PAGE: &str = r#"<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My Island</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;background:#0b0b10;color:#f2f2f7;padding:22px 16px 40px}
.top{display:flex;align-items:center;gap:10px;margin-bottom:4px}h1{font-size:21px;margin:0;flex:1}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;border-radius:99px;padding:4px 10px;background:#17171f;border:1px solid #23232e;color:#c9c9d6}
.chip i{width:7px;height:7px;border-radius:9px;background:#3fe0b0;display:inline-block}.chip.wait i{background:#ffc24a;animation:p 1.2s infinite}.chip.off i{background:#ff6b6b}
.sub{color:#9a9aab;margin:6px 0 16px;font-size:12.5px}.lock{color:#3fe0b0}
button.out{border:0;border-radius:99px;padding:7px 12px;background:#23232e;color:#f2f2f7;font:600 13px system-ui}
h2{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:#9a9aab;margin:22px 0 10px}
.row{position:relative;display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:16px;background:#17171f;margin-bottom:8px;border:1px solid #23232e;width:100%;color:inherit;font:inherit;text-align:left;overflow:hidden}
.row .fill{position:absolute;left:0;top:0;bottom:0;width:0;background:#8b7cff22;transition:width .25s}
.ic{position:relative;width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:#8b7cff33;color:#b9b0ff;font-weight:700;flex:none}.up .ic{background:#3fe0b033;color:#7ff0cf}
.nm{position:relative;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sz{position:relative;color:#9a9aab;font-size:12px;white-space:nowrap}.sz.done{color:#3fe0b0;font-weight:600}.sz.bad{color:#ff8b8b}
.muted{color:#77778a;font-size:13px}label.btn{display:block;text-align:center;padding:16px;border-radius:16px;background:#f2f2f7;color:#0b0b10;font-weight:700}input{display:none}
.msg{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:16px;background:#17171f;border:1px solid #23232e;margin-bottom:8px}.tx{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto;user-select:text;-webkit-user-select:text}
.say{margin-top:12px}.say textarea{width:100%;border-radius:14px;border:1px solid #23232e;background:#17171f;color:#f2f2f7;font:15px system-ui;padding:12px;resize:vertical}.say .go{margin-top:8px;border:0;border-radius:99px;padding:9px 16px;background:#8b7cff;color:#fff;font:600 14px system-ui;margin-right:10px}
.wait{padding:22px;border-radius:18px;background:#17171f;border:1px solid #23232e;text-align:center;color:#c9c9d6}.wait button{margin-top:14px}.dot{display:inline-block;width:8px;height:8px;border-radius:9px;background:#ffc24a;margin-right:8px;animation:p 1.2s infinite}@keyframes p{50%{opacity:.3}}
</style></head><body>
<div class="top"><h1>My Island</h1><span class="chip wait" id="chip"><i></i><span>Connecting</span></span></div>
<p class="sub">Your PC, on your Wi-Fi. <span class="lock">🔒 End-to-end encrypted.</span> Nothing goes through the internet.</p>
<div id="app"><div class="wait"><span class="dot"></span>Connecting…</div></div>
<script>/*NACL*/</script>
<script>
const CH=1<<20,app=document.getElementById('app'),chip=document.getElementById('chip');
const ub=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
const b64u=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
const K=(()=>{const m=location.hash.match(/k=([\w-]+)/);return m?ub(m[1]):null})();
const nonce=(p,i,last)=>{const n=new Uint8Array(24);n.set(p);n[16]=last?0x80:0;n[20]=(i>>>24)&255;n[21]=(i>>>16)&255;n[22]=(i>>>8)&255;n[23]=i&255;return n};
const size=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let misses=0,checking=0,busy=0,texts=[],draft='',files=[],listKey='',gone=false,beat=null;
function setChip(kind,text){chip.className='chip '+kind;chip.querySelector('span').textContent=text}
function screen(html){app.innerHTML='<div class="wait">'+html+'</div>'}
function ended(text){gone=true;clearInterval(beat);setChip('off','Disconnected');screen(esc(text)+'<br><button class="out" onclick="location.reload()">Reconnect</button>')}
async function start(){
  if(!K||K.length!==32){setChip('off','No key');screen('This link is missing its key. Scan the QR code on your PC again.');return}
  for(;;){
    let s='';try{s=await (await fetch('hello',{cache:'no-store'})).text()}catch(e){}
    if(s==='ok')break;
    if(s==='denied'){setChip('off','Not allowed');screen('Your PC didn’t allow this phone.');return}
    if(!s){setChip('off','Can’t reach your PC');screen('Can’t reach your PC. Check that the phone is on the same Wi-Fi, then try again.<br><button class="out" onclick="location.reload()">Try again</button>');return}
    setChip('wait','Waiting');screen('<span class="dot"></span>Allow this phone on your PC…');await sleep(1200);
  }
  setChip('','Connected');
  await refresh(true);
  // Keep in touch: new files from the PC show up, and if the PC stops sharing we say so.
  beat=setInterval(async()=>{if(busy||gone||checking)return;checking=1;let s='';try{s=await (await fetch('hello',{cache:'no-store',signal:AbortSignal.timeout(3000)})).text()}catch(e){}checking=0;if(busy||gone)return;
    if(s==='ok')misses=0;else if(s==='denied'||++misses>=2)return ended(s==='denied'?'Your PC disconnected this phone.':'Your PC stopped sharing.');else return;refresh(false)},2500);
}
async function list(){const b=ub(await (await fetch('list',{cache:'no-store'})).text());const o=nacl.secretbox.open(b.slice(24),b.slice(0,24),K);if(!o)throw 0;const j=JSON.parse(new TextDecoder().decode(o));return Array.isArray(j)?{files:j,texts:[]}:j}
async function refresh(first){
  let f;try{f=await list()}catch(e){if(first)screen('Couldn’t open the list. Scan the QR code again.');return}
  const key=JSON.stringify(f);if(!first&&key===listKey)return;if(!first&&typing())return;listKey=key;files=f.files||[];texts=f.texts||[];render();
}
function render(){
  const msgs=texts.length?'<h2>Text from your PC</h2>'+texts.map((t,i)=>`<div class="msg"><div class="tx">${esc(t)}</div><button class="out cp" data-t="${i}">Copy</button></div>`).join(''):'';
  app.innerHTML=msgs+'<h2>From your PC</h2><div id="down">'+(files.length?files.map((f,i)=>`<button class="row" data-i="${i}"><span class="fill"></span><span class="ic">↓</span><span class="nm">${esc(f.name)}</span><span class="sz">${size(f.size)}</span></button>`).join(''):'<p class="muted">Nothing shared from the PC yet. Drop files on “To phone” on your PC.</p>')+'</div>'
   +'<h2>Send to your PC</h2><label class="btn">Choose photos or files<input id="f" type="file" multiple></label><div id="up" style="margin-top:10px"></div>'
   +'<div class="say"><textarea id="say" rows="3" placeholder="Or type or paste text: it lands on your PC’s clipboard"></textarea><button class="go" id="send">Send text</button><span class="sz" id="said"></span></div>'
   +'<div style="margin-top:26px;text-align:center"><button class="out" id="bye">Disconnect</button></div>';
  app.querySelectorAll('[data-i]').forEach(el=>el.onclick=()=>get(+el.dataset.i,el));
  document.getElementById('f').onchange=e=>send([...e.target.files],e.target);
  app.querySelectorAll('[data-t]').forEach(el=>el.onclick=()=>copyText(texts[+el.dataset.t],el));
  const say=document.getElementById('say');say.value=draft;say.oninput=()=>draft=say.value;
  document.getElementById('send').onclick=()=>sendText(say);
  document.getElementById('bye').onclick=async()=>{try{await fetch('bye',{method:'POST'})}catch(e){};ended('You disconnected. Scan the QR code on your PC to come back.')};
}
function mark(el,pct,text,cls){el.querySelector('.fill').style.width=pct+'%';const s=el.querySelector('.sz');s.textContent=text;s.className='sz'+(cls?' '+cls:'')}
async function get(i,el){
  const f=files[i];if(el.dataset.busy)return;el.dataset.busy=1;busy++;mark(el,0,'0%');
  try{
    const r=await fetch('f/'+i,{cache:'no-store'});if(!r.ok)throw new Error('Not available any more');const rd=r.body.getReader();
    let buf=new Uint8Array(0),pre=null,n=0,got=0;const parts=[];const total=f.size+16+Math.max(1,Math.ceil(f.size/CH))*16;
    const take=(last)=>{const len=last?buf.length:CH+16;const box=buf.slice(0,len);buf=buf.slice(len);const o=nacl.secretbox.open(box,nonce(pre,n,last),K);if(!o)throw new Error('Changed on the way, try again');parts.push(o);n++};
    for(;;){const {done,value}=await rd.read();
      if(value){const nb=new Uint8Array(buf.length+value.length);nb.set(buf);nb.set(value,buf.length);buf=nb;got+=value.length;const p=Math.round(got/total*100);mark(el,p,p+'%')}
      if(!pre&&buf.length>=16){pre=buf.slice(0,16);buf=buf.slice(16)}
      while(pre&&buf.length>CH+16)take(false);
      if(done){if(pre)take(true);break}
    }
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(parts));a.download=f.name;document.body.appendChild(a);a.click();
    mark(el,100,'Saved ✓','done');
  }catch(e){mark(el,0,e.message||'Failed','bad')}
  busy--;delete el.dataset.busy;
}
async function send(list,input){
  const up=document.getElementById('up');busy++;
  for(const file of list){
    const row=document.createElement('div');row.className='row up';row.innerHTML='<span class="fill"></span><span class="ic">↑</span><span class="nm">'+esc(file.name)+'</span><span class="sz">0%</span>';up.prepend(row);
    const pre=nacl.randomBytes(16),id=hex(nacl.randomBytes(8)),nn=nacl.randomBytes(24);
    const nb=nacl.secretbox(new TextEncoder().encode(file.name),nn,K);const name=new Uint8Array(24+nb.length);name.set(nn);name.set(nb,24);
    const pieces=Math.max(1,Math.ceil(file.size/CH));let ok=true,sent=0;
    for(let i=0;i<pieces;i++){
      const plain=new Uint8Array(await file.slice(i*CH,(i+1)*CH).arrayBuffer());const last=i===pieces-1;
      const box=nacl.secretbox(plain,nonce(pre,i,last),K);
      let url='up?u='+id+'&i='+i+'&f='+(last?1:0);if(i===0)url+='&p='+hex(pre)+'&name='+b64u(name)+'&t='+file.size;
      let r=null;try{r=await fetch(url,{method:'POST',body:box})}catch(e){}
      if(!r||!r.ok){ok=false;break}
      sent+=plain.length;const p=Math.round(sent/Math.max(1,file.size)*100);mark(row,p,p+'%');
    }
    mark(row,ok?100:0,ok?'On your PC ✓':'Couldn’t send',ok?'done':'bad');
  }
  busy--;input.value='';
}
function typing(){const a=document.activeElement;return a&&a.id==='say'}
async function copyText(t,el){let ok=false;try{await navigator.clipboard.writeText(t);ok=true}catch(e){}
  if(!ok){const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();try{ok=document.execCommand('copy')}catch(e){}ta.remove()}
  el.textContent=ok?'Copied ✓':'Hold the text to copy';setTimeout(()=>el.textContent='Copy',1600)}
async function sendText(box){const t=box.value.trim(),out=document.getElementById('said');if(!t)return;
  const n=nacl.randomBytes(24),b=nacl.secretbox(new TextEncoder().encode(t),n,K),body=new Uint8Array(24+b.length);body.set(n);body.set(b,24);
  out.className='sz';out.textContent='Sending…';let r=null;try{r=await fetch('text',{method:'POST',body})}catch(e){}
  if(r&&r.ok){box.value='';draft='';out.className='sz done';out.textContent='On your PC’s clipboard ✓'}else{out.className='sz bad';out.textContent='Couldn’t send'}}
start();
</script></body></html>"#;

#[cfg(test)]
mod tests {
    use super::*;

    /// Writes sealed pieces for the TweetNaCl cross-check (scratchpad pw/naclcheck.mjs), and opens
    /// the reply it sealed.
    #[test]
    #[ignore]
    fn nacl_vectors() {
        let dir = std::env::temp_dir().join("my-island-phone-test");
        let _ = std::fs::create_dir_all(&dir);
        let key = [7u8; 32];
        let pre = [9u8; 16];
        let cipher = XSalsa20Poly1305::new(Key::from_slice(&key));
        let a = cipher.encrypt(Nonce::from_slice(&nonce(&pre, 0, false)), vec![1u8; CHUNK].as_slice()).unwrap();
        let b = cipher.encrypt(Nonce::from_slice(&nonce(&pre, 1, true)), b"hello from the PC".as_slice()).unwrap();
        std::fs::write(dir.join("rust.bin"), [pre.as_slice(), &a, &b].concat()).unwrap();
        if let Ok(reply) = std::fs::read(dir.join("js.bin")) {
            let opened = cipher.decrypt(Nonce::from_slice(&nonce(&pre, 5, true)), reply.as_slice()).expect("Rust opens what the phone sealed");
            assert_eq!(opened, b"hello from the phone");
            println!("rust opened the phone's piece");
        }
    }

    /// How fast the PC seals a transfer: `cargo test --release --lib seal_speed -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn seal_speed() {
        let cipher = XSalsa20Poly1305::new(Key::from_slice(&[3u8; 32]));
        let piece = vec![5u8; CHUNK];
        let t = Instant::now();
        for i in 0..64u64 {
            let _ = cipher.encrypt(Nonce::from_slice(&nonce(&[1u8; 16], i, false)), piece.as_slice()).unwrap();
        }
        let s = t.elapsed().as_secs_f64();
        println!("sealed 64 MB in {s:.2} s = {:.0} MB/s on one core", 64.0 / s);
    }

    /// What the phone's page does (TweetNaCl's secretbox) matches what the PC does.
    #[test]
    fn sealed_pieces_round_trip() {
        let key = random::<32>();
        let cipher = XSalsa20Poly1305::new(Key::from_slice(&key));
        let dir = std::env::temp_dir().join("my-island-phone-test");
        let _ = std::fs::create_dir_all(&dir);
        let src = dir.join("data.bin");
        let data: Vec<u8> = (0..(CHUNK * 2 + 12345)).map(|i| (i * 31 % 251) as u8).collect();
        std::fs::write(&src, &data).unwrap();
        let pre = random::<16>();
        let pieces = (data.len() as u64).div_ceil(CHUNK as u64);
        let mut body = WithPrefix { head: std::io::Cursor::new(pre.to_vec()), body: Sealed { file: std::fs::File::open(&src).unwrap(), cipher: cipher.clone(), prefix: pre, pieces, i: 0, out: Vec::new(), pos: 0, ticker: None, sent: 0 } };
        let mut wire = Vec::new();
        body.read_to_end(&mut wire).unwrap();
        assert_eq!(wire.len() as u64, 16 + data.len() as u64 + pieces * TAG as u64);
        // Open it like the phone does: piece by piece, the last one flagged.
        let mut out = Vec::new();
        let mut rest = &wire[16..];
        for i in 0..pieces {
            let last = i + 1 == pieces;
            let len = if last { rest.len() } else { CHUNK + TAG };
            out.extend(cipher.decrypt(Nonce::from_slice(&nonce(&pre, i, last)), &rest[..len]).unwrap());
            rest = &rest[len..];
        }
        assert_eq!(out, data);
        // Reordered or cut short: refused.
        assert!(cipher.decrypt(Nonce::from_slice(&nonce(&pre, 0, true)), &wire[16..16 + CHUNK + TAG]).is_err());
        assert!(cipher.decrypt(Nonce::from_slice(&nonce(&pre, 1, false)), &wire[16..16 + CHUNK + TAG]).is_err());
        assert_eq!(device_of("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit"), "Android · SM-S918B");
        assert_eq!(device_of("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), "iPhone");
    }
}
