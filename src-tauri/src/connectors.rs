//! One-click connections for coding agents: each connector knows where an agent keeps its hook
//! config, how to add the island's hooks without touching the user's own entries, and how to
//! take them out again.
//!
//! Hooks run the island's own executable in hook mode (see hook.rs) rather than `curl`, because
//! agents run hook commands through different shells on Windows. Every file we change is backed
//! up next to itself (`*.bak`) first, and a file we can't parse is never overwritten.

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConnection {
    pub id: String,
    supported: bool,
    detected: bool,
    pub connected: bool,
    path: Option<String>,
    note: Option<String>,
}

fn home() -> PathBuf {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_default()
}

fn env_dir(var: &str, fallback: PathBuf) -> PathBuf {
    std::env::var_os(var).map(PathBuf::from).filter(|p| !p.as_os_str().is_empty()).unwrap_or(fallback)
}

/// Where the hook launcher lives: a folder without spaces, so hook commands never need quotes.
/// (Some agents escape quotes before handing a command to cmd, e.g. Antigravity sends `\"…\"`,
/// which cmd can't run; and drives without 8.3 names have no space-free short path.)
fn wrapper_path() -> PathBuf {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| home().join("AppData").join("Local"));
    local.join("MyIsland").join("bin").join("my-island-hook.cmd")
}

/// (Re)writes the launcher so it points at the running executable: after installing a new build,
/// existing hooks keep working without reconnecting. Called on connect and at startup.
pub fn refresh_hook_wrapper(create: bool) -> Result<PathBuf, String> {
    let path = wrapper_path();
    if !create && !path.exists() {
        return Ok(path);
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    // `exit /b 0`: if the island was uninstalled, the hook still never fails the agent.
    let script = format!("@echo off\r\n\"{}\" %*\r\nexit /b 0\r\n", exe.display());
    if std::fs::read_to_string(&path).ok().as_deref() != Some(script.as_str()) {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        std::fs::write(&path, script).map_err(|e| e.to_string())?;
    }
    Ok(path)
}

/// The launcher as a path every shell can run unquoted: forward slashes, and the 8.3 short form
/// if the folder still has a space in it (a user name with a space).
fn launcher() -> String {
    let path = refresh_hook_wrapper(true).unwrap_or_else(|_| wrapper_path());
    let p = if path.display().to_string().contains(' ') { short_path(&path).unwrap_or_else(|| path.display().to_string()) } else { path.display().to_string() };
    let p = p.replace('\\', "/");
    if p.contains(' ') { format!("\"{p}\"") } else { p }
}

#[cfg(windows)]
fn short_path(p: &Path) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::GetShortPathNameW;
    let wide = HSTRING::from(p.as_os_str());
    let mut buf = vec![0u16; 1024];
    let n = unsafe { GetShortPathNameW(&wide, Some(&mut buf)) } as usize;
    (n > 0 && n < buf.len()).then(|| String::from_utf16_lossy(&buf[..n]))
}

#[cfg(not(windows))]
fn short_path(_: &Path) -> Option<String> {
    None
}

/// The hook command other modules install (Claude Code's approval hook).
pub(crate) fn hook_cmd(agent: &str, event: &str) -> String {
    cmd(agent, event)
}

/// Hook command for agents that run hooks through cmd (or an unknown shell).
fn cmd(agent: &str, event: &str) -> String {
    format!("{} --hook {agent} --event {event}", launcher())
}

/// Hook command for agents that run hooks in PowerShell (`&` handles a quoted path too).
fn ps(agent: &str, event: &str) -> String {
    let exe = std::env::current_exe().unwrap_or_default().display().to_string().replace('\'', "''");
    format!("& '{exe}' --hook {agent} --event {event}")
}

/// True for hook entries the island added (ours run `--hook`, or the old curl to our port).
fn is_ours(v: &Value) -> bool {
    let t = v.to_string().to_ascii_lowercase();
    (t.contains("--hook") && (t.contains("my-isl") || t.contains("myisland"))) || t.contains("47823")
}

fn read_json(path: &Path) -> Result<Value, String> {
    match std::fs::read_to_string(path) {
        Ok(t) if t.trim().is_empty() => Ok(json!({})),
        Ok(t) => {
            let v: Value = serde_json::from_str(t.trim_start_matches('\u{feff}')).map_err(|e| format!("couldn't read {} ({e}); it was left unchanged", path.display()))?;
            if v.is_object() { Ok(v) } else { Err(format!("{} isn't a JSON object; it was left unchanged", path.display())) }
        }
        Err(_) => Ok(json!({})),
    }
}

fn write_file(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    if path.exists() {
        let mut bak = path.as_os_str().to_owned();
        bak.push(".bak");
        std::fs::copy(path, PathBuf::from(bak)).map_err(|e| e.to_string())?;
    }
    std::fs::write(path, text).map_err(|e| e.to_string())
}

fn write_json(path: &Path, v: &Value) -> Result<(), String> {
    write_file(path, &serde_json::to_string_pretty(v).unwrap())
}

/// `obj[key]` as an object, created if missing.
fn obj<'a>(v: &'a mut Value, key: &str) -> Result<&'a mut Map<String, Value>, String> {
    let m = v.as_object_mut().ok_or("not an object")?;
    m.entry(key).or_insert_with(|| json!({})).as_object_mut().ok_or(format!("\"{key}\" isn't an object"))
}

/// Replaces our entries in `hooks[event]` (an array) with `entry`, keeping everyone else's.
fn put_hook(hooks: &mut Map<String, Value>, event: &str, entry: Value) -> Result<(), String> {
    let arr = hooks.entry(event).or_insert_with(|| json!([])).as_array_mut().ok_or(format!("hooks.{event} isn't a list"))?;
    arr.retain(|e| !is_ours(e));
    arr.push(entry);
    Ok(())
}

/// Removes our entries from every event in `hooks`, dropping events left empty.
fn strip_hooks(hooks: &mut Map<String, Value>) {
    for arr in hooks.values_mut().filter_map(|v| v.as_array_mut()) {
        arr.retain(|e| !is_ours(e));
    }
    hooks.retain(|_, v| v.as_array().map_or(true, |a| !a.is_empty()));
}

fn has_hooks(path: &Path, events: &[&str], pointer: &str) -> bool {
    let Ok(v) = read_json(path) else { return false };
    let Some(h) = v.pointer(pointer) else { return false };
    events.iter().all(|e| h.get(*e).and_then(|a| a.as_array()).is_some_and(|a| a.iter().any(is_ours)))
}

// ---------------------------------------------------------------------------------------------

struct Connector {
    id: &'static str,
    path: fn() -> PathBuf,
    detect: fn() -> bool,
    connected: fn(&Path) -> bool,
    connect: fn(&Path) -> Result<(), String>,
    disconnect: fn(&Path) -> Result<(), String>,
    note: Option<&'static str>,
    /// A problem worth telling you about (an agent too old to report to the island).
    warn: fn() -> Option<String>,
}

// ---------- which version of an agent is installed ----------

/// Where npm puts global packages (Codex and Copilot CLI install this way).
fn npm_root() -> PathBuf {
    std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| home().join("AppData").join("Roaming")).join("npm").join("node_modules")
}

/// Does the installed file contain `needle`? None: we couldn't find the file.
fn file_mentions(paths: &[PathBuf], needle: &[u8]) -> Option<bool> {
    let p = paths.iter().find(|p| p.exists())?;
    let data = std::fs::read(p).ok()?;
    Some(data.windows(needle.len()).any(|w| w == needle))
}

/// Codex got hooks (approvals in the notch) in later versions; older ones only have `notify`.
fn codex_has_hooks() -> Option<bool> {
    let base = npm_root().join("@openai").join("codex").join("vendor");
    let paths = ["x86_64-pc-windows-msvc", "aarch64-pc-windows-msvc"].map(|a| base.join(a).join("codex").join("codex.exe"));
    file_mentions(&paths, b"PermissionRequest")
}

/// Copilot CLI got hooks in later versions.
fn copilot_has_hooks() -> Option<bool> {
    file_mentions(&[npm_root().join("@github").join("copilot").join("index.js")], b"agentStop")
}

// ---------- Codex's `notify` (for versions without hooks) ----------

fn codex_home() -> PathBuf {
    env_dir("CODEX_HOME", home().join(".codex"))
}

/// Codex runs this program with a JSON summary when it finishes a turn.
fn codex_notify_line() -> String {
    let exe = std::env::current_exe().unwrap_or_default().display().to_string();
    format!("notify = [{exe:?}, \"--hook\", \"codex\", \"--event\", \"notify\"]  # My Island")
}

fn is_our_notify(line: &str) -> bool {
    let t = line.trim_start();
    t.starts_with("notify") && t.contains("--hook") && t.contains("codex")
}

/// Puts our `notify` in ~/.codex/config.toml (or takes it out). It must be a top-level key, so it
/// goes before the first [table]. A `notify` of your own is left alone.
fn set_codex_notify(on: bool) -> Result<(), String> {
    let path = codex_home().join("config.toml");
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<String> = text.lines().filter(|l| !is_our_notify(l)).map(str::to_string).collect();
    if on {
        let first_table = lines.iter().position(|l| l.trim_start().starts_with('[')).unwrap_or(lines.len());
        if lines[..first_table].iter().any(|l| l.trim_start().starts_with("notify") && l.contains('=')) {
            return Err("Codex already runs a notify program of yours, so My Island left it alone".into());
        }
        lines.insert(first_table, codex_notify_line());
    }
    let out = lines.join("\n") + "\n";
    if out.trim() == text.trim() {
        return Ok(());
    }
    write_file(&path, &out)
}

fn codex_notify_on() -> bool {
    std::fs::read_to_string(codex_home().join("config.toml")).is_ok_and(|t| t.lines().any(is_our_notify))
}

/// Claude-style nested entry: `{ matcher?, hooks: [{ type: command, command, timeout }] }`.
fn nested(command: String, matcher: bool, timeout: u64) -> Value {
    let mut e = json!({ "hooks": [{ "type": "command", "command": command, "timeout": timeout }] });
    if matcher {
        e["matcher"] = json!("*");
    }
    e
}

const CODEX_EVENTS: [(&str, bool); 5] = [("UserPromptSubmit", false), ("PreToolUse", true), ("PermissionRequest", true), ("Stop", false), ("SessionEnd", false)];
// Copilot CLI's own event names (camelCase). Older builds of this file used Claude-style names,
// which Copilot never runs: `agent_connections` repairs those.
const COPILOT_EVENTS: [&str; 6] = ["userPromptSubmitted", "preToolUse", "postToolUse", "notification", "agentStop", "sessionEnd"];
const COPILOT_OLD_EVENTS: [&str; 2] = ["UserPromptSubmit", "Stop"];
// Cursor's pre-* hooks gate the action and block it on bad output, so we only observe post-events.
const CURSOR_EVENTS: [&str; 5] = ["beforeSubmitPrompt", "postToolUse", "afterFileEdit", "stop", "sessionEnd"];
const GEMINI_EVENTS: [&str; 5] = ["BeforeAgent", "BeforeTool", "Notification", "AfterAgent", "SessionEnd"];
const ZCODE_EVENTS: [(&str, bool); 5] = [("UserPromptSubmit", false), ("PreToolUse", true), ("PermissionRequest", true), ("PostToolUseFailure", true), ("Stop", false)];
const WINDSURF_EVENTS: [&str; 4] = ["pre_user_prompt", "pre_run_command", "pre_write_code", "post_cascade_response"];

const OPENCODE_PLUGIN: &str = r#"// Added by My Island: reports this OpenCode session to the island in your notch.
// Remove it from My Island's Agents page, or just delete this file.
const URL = "http://127.0.0.1:47823/notify";
const post = (body) => {
  fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "OpenCode", agent: "opencode", ...body }), signal: AbortSignal.timeout(1000) }).catch(() => {});
};

export const MyIsland = async ({ directory }) => ({
  "chat.message": async (input, output) => {
    const text = (output?.parts ?? []).map((p) => p?.text ?? "").join(" ").trim();
    post({ hook_event_name: "UserPromptSubmit", session_id: input?.sessionID, cwd: directory, prompt: text });
  },
  "tool.execute.before": async (input, output) => {
    post({ hook_event_name: "PreToolUse", session_id: input?.sessionID, cwd: directory, tool_name: input?.tool, tool_input: output?.args ?? {} });
  },
  event: async ({ event }) => {
    const map = { "session.idle": "Stop", "permission.asked": "Notification", "permission.updated": "Notification", "session.deleted": "SessionEnd" };
    const name = map[event?.type];
    if (!name) return;
    const p = event.properties ?? {};
    post({ hook_event_name: name, session_id: p.sessionID ?? p.info?.id, cwd: directory, message: name === "Notification" ? `Permission needed: ${p.permission ?? p.title ?? "approve a tool"}` : undefined });
  },
});
"#;

fn connectors() -> Vec<Connector> {
    vec![
        Connector {
            id: "claude-code",
            path: || home().join(".claude").join("settings.json"),
            detect: || home().join(".claude").exists(),
            connected: |_| crate::agents::claude_code_connected(),
            connect: |_| crate::agents::connect_claude_code().map(|_| ()),
            disconnect: |p| {
                let mut v = read_json(p)?;
                strip_hooks(obj(&mut v, "hooks")?);
                write_json(p, &v)
            },
            note: None,
            warn: || None,
        },
        Connector {
            id: "codex",
            path: || env_dir("CODEX_HOME", home().join(".codex")).join("hooks.json"),
            detect: || env_dir("CODEX_HOME", home().join(".codex")).exists(),
            connected: |p| has_hooks(p, &CODEX_EVENTS.map(|e| e.0), "/hooks") || codex_notify_on(),
            connect: |p| {
                let mut v = read_json(p)?;
                let hooks = obj(&mut v, "hooks")?;
                for (e, m) in CODEX_EVENTS {
                    // PermissionRequest waits for your click in the notch (up to 110 s).
                    let timeout = if e == "PermissionRequest" { 120 } else { 5 };
                    put_hook(hooks, e, nested(cmd("codex", e), m, timeout))?;
                }
                write_json(p, &v)?;
                // A Codex without hooks never reads that file: its `notify` at least reports
                // when it finishes. (Not both: a Codex with hooks would report twice.)
                set_codex_notify(codex_has_hooks() == Some(false))
            },
            disconnect: |p| {
                let mut v = read_json(p)?;
                strip_hooks(obj(&mut v, "hooks")?);
                write_json(p, &v)?;
                set_codex_notify(false)
            },
            note: Some("Codex asks you to trust new hooks once: run /hooks in Codex and approve them."),
            warn: || {
                (codex_has_hooks() == Some(false)).then(|| {
                    "Your Codex is too old for hooks, so My Island can only show when it finishes, not approvals. Update it: npm i -g @openai/codex@latest, then connect again.".to_string()
                })
            },
        },
        Connector {
            id: "copilot",
            path: || env_dir("COPILOT_HOME", home().join(".copilot")).join("hooks").join("my-island.json"),
            detect: || env_dir("COPILOT_HOME", home().join(".copilot")).exists(),
            connected: |p| has_hooks(p, &COPILOT_EVENTS, "/hooks"),
            connect: |p| {
                // Our own file in Copilot's hooks folder: nothing of the user's to merge with.
                // PowerShell on Windows, bash elsewhere.
                let mut hooks = Map::new();
                for e in COPILOT_EVENTS {
                    hooks.insert(e.into(), json!([{ "type": "command", "powershell": ps("copilot", e), "bash": cmd("copilot", e), "timeoutSec": 5 }]));
                }
                write_json(p, &json!({ "version": 1, "hooks": hooks }))
            },
            disconnect: |p| std::fs::remove_file(p).or_else(|e| if p.exists() { Err(e.to_string()) } else { Ok(()) }),
            note: Some("Copilot CLI. Copilot in VS Code reports only when its hooks preview is on."),
            warn: || {
                (copilot_has_hooks() == Some(false))
                    .then(|| "Your Copilot CLI is too old for hooks, so it can't report to My Island yet. Update it: npm i -g @github/copilot@latest.".to_string())
            },
        },
        Connector {
            id: "cursor",
            path: || home().join(".cursor").join("hooks.json"),
            detect: || home().join(".cursor").exists(),
            connected: |p| has_hooks(p, &CURSOR_EVENTS, "/hooks"),
            connect: |p| {
                let mut v = read_json(p)?;
                v.as_object_mut().unwrap().entry("version").or_insert(json!(1));
                let hooks = obj(&mut v, "hooks")?;
                for e in CURSOR_EVENTS {
                    put_hook(hooks, e, json!({ "command": cmd("cursor", e), "timeout": 5 }))?;
                }
                write_json(p, &v)
            },
            disconnect: |p| {
                let mut v = read_json(p)?;
                strip_hooks(obj(&mut v, "hooks")?);
                write_json(p, &v)
            },
            note: Some("Cursor doesn't report when it's waiting for you, only progress and when it finishes."),
            warn: || None,
        },
        Connector {
            id: "gemini",
            path: || home().join(".gemini").join("settings.json"),
            detect: || home().join(".gemini").join("settings.json").exists() || home().join(".gemini").join("oauth_creds.json").exists(),
            connected: |p| has_hooks(p, &GEMINI_EVENTS, "/hooks"),
            connect: |p| {
                let mut v = read_json(p)?;
                let hooks = obj(&mut v, "hooks")?;
                for e in GEMINI_EVENTS {
                    put_hook(hooks, e, json!({ "matcher": "*", "hooks": [{ "type": "command", "name": "my-island", "command": ps("gemini", e), "timeout": 5000 }] }))?;
                }
                write_json(p, &v)
            },
            disconnect: |p| {
                let mut v = read_json(p)?;
                strip_hooks(obj(&mut v, "hooks")?);
                write_json(p, &v)
            },
            note: None,
            warn: || None,
        },
        Connector {
            id: "antigravity",
            path: || home().join(".gemini").join("config").join("hooks.json"),
            detect: || {
                let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_default();
                local.join("Programs").join("Antigravity").exists() || home().join(".gemini").join("antigravity").exists()
            },
            connected: |p| read_json(p).ok().and_then(|v| v.get("my-island").cloned()).is_some_and(|h| ["PreInvocation", "PostToolUse", "Stop"].iter().all(|e| h.get(*e).is_some_and(is_ours))),
            connect: |p| {
                // Antigravity keys hook sets by name; ours is "my-island". It runs hooks with
                // `cmd /c` and has no prompt or "needs you" events: a session starts at the first
                // model call (PreInvocation), steps are PostToolUse, and Stop ends the turn.
                // Tool events are grouped under a matcher; the others are flat lists.
                let mut v = read_json(p)?;
                v.as_object_mut().unwrap().insert(
                    "my-island".into(),
                    json!({
                        "PreInvocation": [{ "type": "command", "command": cmd("antigravity", "PreInvocation"), "timeout": 5 }],
                        // Only for its questions to you, so they show as "needs your input".
                        "PreToolUse": [{ "matcher": "ask_question", "hooks": [{ "type": "command", "command": cmd("antigravity", "PreToolUse"), "timeout": 5 }] }],
                        "PostToolUse": [nested(cmd("antigravity", "PostToolUse"), true, 5)],
                        "Stop": [{ "type": "command", "command": cmd("antigravity", "Stop"), "timeout": 5 }],
                    }),
                );
                write_json(p, &v)
            },
            disconnect: |p| {
                let mut v = read_json(p)?;
                v.as_object_mut().unwrap().remove("my-island");
                write_json(p, &v)
            },
            note: Some("Antigravity reports when it's thinking, each step, and when it finishes. Reload Antigravity after connecting."),
            warn: || None,
        },
        Connector {
            id: "windsurf",
            path: || home().join(".codeium").join("windsurf").join("hooks.json"),
            detect: || home().join(".codeium").join("windsurf").exists(),
            connected: |p| has_hooks(p, &WINDSURF_EVENTS, "/hooks"),
            connect: |p| {
                let mut v = read_json(p)?;
                let hooks = obj(&mut v, "hooks")?;
                for e in WINDSURF_EVENTS {
                    put_hook(hooks, e, json!({ "command": cmd("windsurf", e), "powershell": ps("windsurf", e), "show_output": false }))?;
                }
                write_json(p, &v)
            },
            disconnect: |p| {
                let mut v = read_json(p)?;
                strip_hooks(obj(&mut v, "hooks")?);
                write_json(p, &v)
            },
            note: Some("Windsurf (Cascade) doesn't report when it's waiting for you."),
            warn: || None,
        },
        Connector {
            id: "zcode",
            path: || home().join(".zcode").join("cli").join("config.json"),
            detect: || home().join(".zcode").exists(),
            connected: |p| has_hooks(p, &ZCODE_EVENTS.map(|e| e.0), "/hooks/events"),
            connect: |p| {
                // ZCode keeps hooks off until `hooks.enabled`; events live under `hooks.events`.
                let mut v = read_json(p)?;
                let hooks = obj(&mut v, "hooks")?;
                hooks.insert("enabled".into(), json!(true));
                let mut root = Value::Object(std::mem::take(hooks));
                let events = obj(&mut root, "events")?;
                for (e, m) in ZCODE_EVENTS {
                    let ms = if e == "PermissionRequest" { 120_000 } else { 5_000 };
                    let mut entry = json!({ "hooks": [{ "type": "command", "command": cmd("zcode", e), "timeoutMs": ms }] });
                    if m {
                        entry["matcher"] = json!("*");
                    }
                    put_hook(events, e, entry)?;
                }
                *obj(&mut v, "hooks")? = root.as_object().cloned().unwrap_or_default();
                write_json(p, &v)
            },
            disconnect: |p| {
                let mut v = read_json(p)?;
                if let Some(events) = v.pointer_mut("/hooks/events").and_then(|e| e.as_object_mut()) {
                    strip_hooks(events);
                }
                write_json(p, &v)
            },
            note: Some("Approvals work from the notch. ZCode has no \"waiting for you\" event, so questions show in ZCode."),
            warn: || None,
        },
        Connector {
            id: "opencode",
            path: || env_dir("XDG_CONFIG_HOME", home().join(".config")).join("opencode").join("plugins").join("my-island.js"),
            detect: || env_dir("XDG_CONFIG_HOME", home().join(".config")).join("opencode").exists(),
            connected: |p| std::fs::read_to_string(p).is_ok_and(|t| t.contains("47823")),
            connect: |p| write_file(p, OPENCODE_PLUGIN),
            disconnect: |p| std::fs::remove_file(p).or_else(|e| if p.exists() { Err(e.to_string()) } else { Ok(()) }),
            note: Some("Takes effect the next time you start OpenCode."),
            warn: || None,
        },
    ]
}

/// Agents we can't wire up automatically, with how to connect them by hand.
const MANUAL: [(&str, &str); 2] = [
    ("aider", "Add notifications-command to .aider.conf.yml: it reports when Aider is waiting for you."),
    ("cline", "Turn on hooks in Cline's settings, then point them at the endpoint below."),
];

#[tauri::command]
pub fn agent_connections() -> Vec<AgentConnection> {
    repair_old_setups();
    let mut out: Vec<AgentConnection> = connectors()
        .into_iter()
        .map(|c| {
            let path = (c.path)();
            AgentConnection {
                id: c.id.into(),
                supported: true,
                detected: (c.detect)(),
                connected: (c.connected)(&path),
                path: Some(path.display().to_string()),
                note: (c.warn)().or(c.note.map(str::to_string)),
            }
        })
        .collect();
    out.extend(MANUAL.iter().map(|(id, note)| AgentConnection { id: (*id).into(), supported: false, detected: false, connected: false, path: None, note: Some((*note).into()) }));
    out
}

/// Setups written by older versions of My Island that the agent never ran: Copilot with
/// Claude-style event names, and a Codex too old for hooks without its `notify`.
pub fn repair_old_setups() {
    let copilot = env_dir("COPILOT_HOME", home().join(".copilot")).join("hooks").join("my-island.json");
    if has_hooks(&copilot, &COPILOT_OLD_EVENTS, "/hooks") {
        if let Some(c) = connectors().into_iter().find(|c| c.id == "copilot") {
            let _ = (c.connect)(&copilot);
        }
    }
    let codex = codex_home().join("hooks.json");
    if has_hooks(&codex, &["Stop"], "/hooks") && codex_has_hooks() == Some(false) && !codex_notify_on() {
        let _ = set_codex_notify(true);
    }
}

#[tauri::command]
pub fn connect_agent(id: String) -> Result<String, String> {
    let c = connectors().into_iter().find(|c| c.id == id).ok_or(format!("{id} can't be connected automatically"))?;
    let path = (c.path)();
    (c.connect)(&path)?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub fn disconnect_agent(id: String) -> Result<(), String> {
    let c = connectors().into_iter().find(|c| c.id == id).ok_or(format!("unknown agent {id}"))?;
    let path = (c.path)();
    if !path.exists() {
        return Ok(());
    }
    (c.disconnect)(&path)
}
