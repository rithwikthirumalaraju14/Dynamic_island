//! License keys, made and checked offline.
//!
//! The author signs a key with a private key that never leaves their PC (see
//! `examples/keytool.rs`); the app carries only the matching public key and can tell a genuine
//! key from a made-up one without any server. A key looks like `MI1.<payload>.<signature>`
//! (base64url); the payload is plain text `kind|name|expires|id`:
//!
//! - `kind`: `pro` (a paying customer) or `team` (the author's team, shared by several people)
//! - `name`: who it is for (an email, or "team")
//! - `expires`: `YYYY-MM-DD`, or `-` for never
//! - `id`: a short random id, so one leaked key can be blocked from the remote settings file
//!
//! Pure Rust (no Tauri types) so the key tool can include this very file.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde::Serialize;
use std::time::{SystemTime, UNIX_EPOCH};

/// The public half of the license key pair (hex). Made by `keytool gen`; safe to publish.
pub const PUBLIC_KEY_HEX: &str = "4c60d648f5be0719e6bcda43d6dcc8ef5a9e2d1e794fdbcf0b7500b1d777f3bd";

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct LicenseInfo {
    /// Genuine, not expired, and a kind we know.
    pub valid: bool,
    pub kind: String,
    pub name: String,
    pub expires: Option<String>,
    pub id: String,
    /// Why it isn't valid ("not a key", "bad signature", "expired").
    pub reason: Option<String>,
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect()
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn public_key() -> Option<VerifyingKey> {
    let b: [u8; 32] = unhex(PUBLIC_KEY_HEX)?.try_into().ok()?;
    VerifyingKey::from_bytes(&b).ok()
}

/// Today as `YYYY-MM-DD` (UTC), without a date library.
pub fn today() -> String {
    let days = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() / 86_400).unwrap_or(0) as i64;
    // Days since 1970-01-01 to a civil date (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    format!("{:04}-{:02}-{:02}", if m <= 2 { y + 1 } else { y }, m, d)
}

fn is_date(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b[4] == b'-' && b[7] == b'-' && s.bytes().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

/// Makes a key (used by the key tool, which holds the private key).
pub fn make(sk: &SigningKey, kind: &str, name: &str, expires: Option<&str>, id: &str) -> String {
    let payload = format!("{kind}|{name}|{}|{id}", expires.unwrap_or("-"));
    let sig = sk.sign(payload.as_bytes());
    format!("MI1.{}.{}", B64.encode(payload.as_bytes()), B64.encode(sig.to_bytes()))
}

/// Checks a key against `today` (`YYYY-MM-DD`).
pub fn check_on(key: &str, today: &str) -> LicenseInfo {
    let bad = |reason: &str| LicenseInfo { reason: Some(reason.into()), ..Default::default() };
    let parts: Vec<&str> = key.trim().split('.').collect();
    if parts.len() != 3 || parts[0] != "MI1" {
        return bad("not a license key");
    }
    let (Ok(payload), Ok(sig)) = (B64.decode(parts[1]), B64.decode(parts[2])) else { return bad("not a license key") };
    let Some(vk) = public_key() else { return bad("this build has no license key set up") };
    let Ok(sig) = Signature::from_slice(&sig) else { return bad("bad signature") };
    if vk.verify(&payload, &sig).is_err() {
        return bad("bad signature");
    }
    let Ok(text) = String::from_utf8(payload) else { return bad("not a license key") };
    let f: Vec<&str> = text.split('|').collect();
    if f.len() != 4 || !matches!(f[0], "pro" | "team") {
        return bad("not a license key");
    }
    let expires = (f[2] != "-").then(|| f[2].to_string());
    if let Some(e) = &expires {
        if !is_date(e) {
            return bad("not a license key");
        }
    }
    let mut info = LicenseInfo { valid: true, kind: f[0].into(), name: f[1].into(), expires: expires.clone(), id: f[3].into(), reason: None };
    if expires.is_some_and(|e| e.as_str() < today) {
        info.valid = false;
        info.reason = Some("expired".into());
    }
    info
}

pub fn check(key: &str) -> LicenseInfo {
    check_on(key, &today())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert!(is_date("2026-12-31"));
        assert!(!is_date("2026-1-31"));
        assert_eq!(today().len(), 10);
    }

    #[test]
    fn garbage_is_rejected() {
        assert!(!check_on("hello", "2026-10-25").valid);
        assert!(!check_on("MI1.abc.def", "2026-10-25").valid);
    }
}
