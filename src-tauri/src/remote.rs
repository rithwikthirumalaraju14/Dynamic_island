//! The remote settings file: a small `remote.json` on the author's domain (GitHub as a fallback)
//! saying when the beta ends, which features are Pro, the lowest supported version and any
//! blocked license ids. Fetched here (not in the webview) so browser cross-origin rules never
//! get in the way. Only these two fixed addresses are ever contacted.

use std::time::Duration;

const URLS: [&str; 2] = [
    "https://updates.thegrandeur.studio/remote.json",
    "https://raw.githubusercontent.com/Kousal29/my-island-releases/main/remote.json",
];

/// The file's text from the first address that answers, or an error. Max 64 KB.
#[tauri::command(async)]
pub fn remote_config() -> Result<String, String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(8)).build();
    let mut last = String::from("no address answered");
    for url in URLS {
        match agent.get(url).call() {
            Ok(resp) => {
                let mut body = String::new();
                use std::io::Read;
                if resp.into_reader().take(64 * 1024).read_to_string(&mut body).is_ok() {
                    return Ok(body);
                }
            }
            Err(e) => last = e.to_string(),
        }
    }
    Err(last)
}

/// Checks a license key typed or pasted by the user.
#[tauri::command]
pub fn license_check(key: String) -> crate::license::LicenseInfo {
    crate::license::check(&key)
}
