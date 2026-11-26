//! Music: a thin bridge to YouTube Music's web API (search and radio queues). The page can't call
//! it itself (another origin), so this only makes the request and hands back the JSON. Parsing,
//! ranking and the queue live in the frontend (src/music/), where they're easy to change and test.

use std::time::Duration;

/// Only these endpoints go through: nothing here can be used as a general web proxy.
const ALLOWED: [&str; 3] = ["search", "next", "browse"];
const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

#[tauri::command]
pub async fn music_api(endpoint: String, body: serde_json::Value) -> Result<String, String> {
    if !ALLOWED.contains(&endpoint.as_str()) {
        return Err(format!("Unknown music endpoint: {endpoint}"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://music.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false");
        let res = ureq::post(&url)
            .timeout(Duration::from_secs(12))
            .set("Content-Type", "application/json")
            .set("Origin", "https://music.youtube.com")
            .set("User-Agent", UA)
            .send_string(&body.to_string());
        match res {
            Ok(r) => r.into_string().map_err(|e| e.to_string()),
            Err(ureq::Error::Status(code, _)) => Err(format!("YouTube Music answered {code}")),
            Err(e) => Err(format!("Couldn't reach YouTube Music: {e}")),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
