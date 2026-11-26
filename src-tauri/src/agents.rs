//! A tiny local endpoint so coding agents (Claude Code, Codex, Aider, scripts…) can report
//! what they're doing, and the island can show it live:
//!
//!   curl -s -X POST http://127.0.0.1:47823/notify -d '{"source":"My agent","kind":"done","title":"Done","message":"Tests pass"}'
//!
//! Claude Code hook payloads (UserPromptSubmit, PreToolUse, Notification, Stop, SubagentStop,
//! SessionEnd) are understood natively; other agents' payloads (Codex, Copilot, Cursor, Gemini,
//! Antigravity, Windsurf, OpenCode…) are normalized into that shape first. `?agent=<id>` on the
//! URL names the agent when its payload doesn't. Bound to localhost only; it only displays text.

use serde::Serialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

pub const PORT: u16 = 47823;
/// `|| exit 0` keeps Claude Code quiet when the island isn't running (works in bash and cmd).
const HOOK_CMD: &str = r#"curl -s -m 1 -X POST http://127.0.0.1:47823/notify -H "Content-Type: application/json" --data-binary @- || exit 0"#;
const HOOK_EVENTS: [&str; 6] = ["UserPromptSubmit", "PreToolUse", "Notification", "Stop", "SubagentStop", "SessionEnd"];

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentEvent {
    pub source: String,
    pub title: String,
    pub body: String,
    pub project: String,
    /// "start" | "tool" | "attention" | "done" | "subdone" | "end" | "info"
    pub kind: String,
    pub at: f64,
    pub session: String,
    pub tool: String,
    /// Human description of the current action, e.g. "Editing Island.tsx".
    pub detail: String,
    /// Full path of a file being edited/written, if any.
    pub file: String,
    /// The terminal/IDE window the agent runs in (HWND as integer, 0 if unknown).
    pub window: i64,
    /// That window's executable, e.g. "Code.exe", "WindowsTerminal.exe".
    pub host: String,
    /// What kind of step: "edit" | "read" | "run" | "search" | "web" | "agent" | "plan" | "think" | "other".
    pub category: String,
    /// Lines an edit adds / removes (from the tool's input), for the "+12 −3" ticker.
    pub added: u32,
    pub removed: u32,
    /// The project's current git branch, if it's a repo.
    pub branch: String,
    /// The step failed (reported by agents that tell us: Antigravity, ZCode, Cursor).
    pub failed: bool,
    /// A short excerpt of an edit: "- old" / "+ new" lines (capped, so sessions stay light).
    pub preview: String,
    /// The agent's transcript file, if it told us (used to notice a session you stopped).
    pub transcript: String,
}

/// What a Claude-style transcript says about a session that went quiet:
/// "interrupted" (you stopped it), "done" (its last reply ended the turn), "working", or "unknown".
#[tauri::command]
pub fn agent_transcript_state(path: String) -> String {
    use std::io::{Seek, SeekFrom};
    let Ok(mut f) = std::fs::File::open(&path) else { return "unknown".into() };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let _ = f.seek(SeekFrom::Start(len.saturating_sub(256 * 1024)));
    let mut buf = Vec::new();
    let _ = f.read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf);
    for line in text.lines().rev() {
        let Ok(v) = serde_json::from_str::<Value>(line) else { continue };
        let kind = v.get("type").and_then(|t| t.as_str()).unwrap_or_default();
        if kind != "user" && kind != "assistant" {
            continue;
        }
        let content = v.pointer("/message/content");
        let texts: Vec<String> = match content {
            Some(Value::String(t)) => vec![t.clone()],
            Some(Value::Array(a)) => a.iter().filter_map(|p| p.get("text").and_then(|x| x.as_str()).map(str::to_string)).collect(),
            _ => vec![],
        };
        if kind == "user" {
            if texts.iter().any(|t| t.contains("[Request interrupted by user")) {
                return "interrupted".into();
            }
            // A tool result or a new prompt: it's still going.
            return "working".into();
        }
        // The assistant's newest message: finished the turn unless it's calling a tool.
        let calls_tool = matches!(content, Some(Value::Array(a)) if a.iter().any(|p| p.get("type").and_then(|x| x.as_str()) == Some("tool_use")));
        let stop = v.pointer("/message/stop_reason").and_then(|x| x.as_str());
        return if !calls_tool && matches!(stop, Some("end_turn") | Some("stop_sequence")) { "done".into() } else { "working".into() };
    }
    "unknown".into()
}

/// The first `lines` lines of `t`, at most `chars` characters.
fn excerpt(t: &str, lines: usize, chars: usize) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut used = 0;
    for l in t.lines().take(lines) {
        let l: String = l.chars().take(140).collect();
        used += l.chars().count();
        if used > chars {
            break;
        }
        out.push(l);
    }
    if t.lines().count() > out.len() {
        out.push("…".into());
    }
    out
}

/// "- old" / "+ new" lines for an edit, whatever the agent calls its fields. Empty if not an edit.
pub(crate) fn edit_preview(tool: &str, input: &Value) -> String {
    let pair = |old: Option<&str>, new: Option<&str>| -> String {
        let mut out: Vec<String> = Vec::new();
        out.extend(excerpt(old.unwrap_or_default(), 5, 360).into_iter().filter(|l| !l.is_empty()).map(|l| if l == "…" { l } else { format!("- {l}") }));
        out.extend(excerpt(new.unwrap_or_default(), 8, 560).into_iter().map(|l| if l == "…" { l } else { format!("+ {l}") }));
        out.join("\n")
    };
    let str_of = |k: &str| input.get(k).and_then(|x| x.as_str());
    match tool.to_ascii_lowercase().as_str() {
        "edit" | "str_replace" | "search_replace" | "replace" => pair(str_of("old_string"), str_of("new_string")),
        "multiedit" => input.get("edits").and_then(|e| e.as_array()).and_then(|es| es.first()).map(|e| pair(e.get("old_string").and_then(|x| x.as_str()), e.get("new_string").and_then(|x| x.as_str()))).unwrap_or_default(),
        "write" | "write_file" | "write_to_file" | "create" | "create_file" => pair(None, str_of("content").or(str_of("CodeContent"))),
        "replace_file_content" | "multi_replace_file_content" => pair(str_of("TargetContent"), str_of("ReplacementContent")),
        "apply_patch" => {
            let patch = str_of("input").or(str_of("patch")).unwrap_or_default();
            let lines: Vec<String> = patch
                .lines()
                .filter(|l| (l.starts_with('+') || l.starts_with('-')) && !l.starts_with("+++") && !l.starts_with("---"))
                .take(12)
                .map(|l| format!("{} {}", &l[..1], l[1..].chars().take(140).collect::<String>()))
                .collect();
            lines.join("\n")
        }
        _ => String::new(),
    }
}

/// Which kind of step a tool is, across agents' tool names (drives icons and the pet's prop).
fn tool_category(tool: &str) -> &'static str {
    let t = tool.to_ascii_lowercase();
    match t.as_str() {
        "edit" | "multiedit" | "replace" | "str_replace" | "str_replace_editor" | "search_replace" | "edit_file" | "apply_patch" | "notebookedit" | "replace_file_content"
        | "multi_replace_file_content" | "write" | "write_file" | "write_to_file" | "create" | "create_file" => "edit",
        "read" | "read_file" | "view" | "view_file" | "read_many_files" => "read",
        "bash" | "shell" | "powershell" | "run_shell_command" | "run_command" | "run_terminal_cmd" | "execute_command" | "terminal" | "exec_command" => "run",
        "grep" | "search" | "grep_search" | "codebase_search" | "search_file_content" | "glob" | "list" | "ls" | "list_dir" | "list_directory" | "find" | "find_by_name" => "search",
        "webfetch" | "web_fetch" | "fetch" | "read_url_content" | "websearch" | "web_search" | "google_web_search" | "search_web" => "web",
        "task" | "agent" | "subagent" => "agent",
        "todowrite" | "todo" | "update_plan" | "todo_write" | "manage_task" => "plan",
        _ if t.starts_with("mcp") || t == "call_mcp_tool" => "web",
        _ => "other",
    }
}

/// Lines added / removed by an edit, from the tool input (before it runs).
fn edit_counts(tool: &str, input: &Value) -> (u32, u32) {
    let lines = |k: &str| input.get(k).and_then(|x| x.as_str()).map(|t| if t.is_empty() { 0 } else { t.lines().count() as u32 }).unwrap_or(0);
    let t = tool.to_ascii_lowercase();
    match t.as_str() {
        "edit" | "str_replace" | "search_replace" | "replace" => (lines("new_string"), lines("old_string")),
        "multiedit" => input.get("edits").and_then(|e| e.as_array()).map(|es| {
            es.iter().fold((0, 0), |(a, r), e| {
                let n = |k: &str| e.get(k).and_then(|x| x.as_str()).map(|t| t.lines().count() as u32).unwrap_or(0);
                (a + n("new_string"), r + n("old_string"))
            })
        }).unwrap_or((0, 0)),
        "write" | "write_file" | "write_to_file" | "create" | "create_file" => (lines("content").max(lines("CodeContent")), 0),
        "replace_file_content" | "multi_replace_file_content" => (lines("ReplacementContent"), lines("TargetContent")),
        "apply_patch" => {
            let patch = s(input, "input").or_else(|| s(input, "patch")).unwrap_or_default();
            patch.lines().fold((0, 0), |(a, r), l| {
                if l.starts_with("+++") || l.starts_with("---") || l.starts_with("***") { (a, r) }
                else if l.starts_with('+') { (a + 1, r) }
                else if l.starts_with('-') { (a, r + 1) }
                else { (a, r) }
            })
        }
        _ => (0, 0),
    }
}

/// The checked-out branch of the repo containing `cwd` (walks up to find `.git`), cached briefly.
fn git_branch(cwd: &str) -> String {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    static CACHE: OnceLock<Mutex<HashMap<String, (std::time::Instant, String)>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some((t, b)) = cache.lock().unwrap().get(cwd) {
        if t.elapsed() < Duration::from_secs(20) {
            return b.clone();
        }
    }
    let mut dir = Some(std::path::Path::new(cwd));
    let mut branch = String::new();
    while let Some(d) = dir {
        let head = d.join(".git").join("HEAD");
        if let Ok(text) = std::fs::read_to_string(&head) {
            branch = text.trim().strip_prefix("ref: refs/heads/").map(str::to_string).unwrap_or_else(|| text.trim().chars().take(7).collect());
            break;
        }
        dir = d.parent();
    }
    cache.lock().unwrap().insert(cwd.to_string(), (std::time::Instant::now(), branch.clone()));
    branch
}

/// Claude Code's last reply, from the newest assistant text in its transcript.
fn last_reply(transcript: &str) -> Option<String> {
    use std::io::{Seek, SeekFrom};
    let mut f = std::fs::File::open(transcript).ok()?;
    let len = f.metadata().ok()?.len();
    f.seek(SeekFrom::Start(len.saturating_sub(512 * 1024))).ok()?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf).ok()?;
    let text = String::from_utf8_lossy(&buf);
    text.lines().rev().filter_map(|l| serde_json::from_str::<Value>(l).ok()).find_map(|v| {
        if v.get("type").and_then(|t| t.as_str()) != Some("assistant") {
            return None;
        }
        let parts = v.pointer("/message/content")?.as_array()?;
        let t: Vec<&str> = parts.iter().filter(|p| p.get("type").and_then(|x| x.as_str()) == Some("text")).filter_map(|p| p.get("text").and_then(|x| x.as_str())).collect();
        (!t.is_empty()).then(|| t.join("\n").trim().to_string()).filter(|t| !t.is_empty())
    })
}

fn s(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(|x| x.as_str()).map(str::to_string).filter(|x| !x.trim().is_empty())
}

fn basename(p: &str) -> String {
    p.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or(p).to_string()
}

/// The project a path belongs to: the folder holding its `.git` (so a session that wanders into
/// `src` or `src-tauri` keeps its name), else the folder itself. Cached; it's asked per event.
fn project_name(path: &str) -> String {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    static CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(hit) = cache.lock().ok().and_then(|c| c.get(path).cloned()) {
        return hit;
    }
    let start = std::path::Path::new(path);
    let root = start.ancestors().take(12).find(|d| d.join(".git").exists()).unwrap_or(start);
    let name = basename(&root.to_string_lossy());
    if let Ok(mut c) = cache.lock() {
        if c.len() > 500 {
            c.clear();
        }
        c.insert(path.to_string(), name.clone());
    }
    name
}

fn clip(t: &str, n: usize) -> String {
    let one = t.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.chars().count() > n { format!("{}…", one.chars().take(n).collect::<String>()) } else { one }
}

/// The file a tool works on, whatever the agent calls the field (or from an apply_patch body).
fn tool_file(input: &Value) -> String {
    for k in ["file_path", "filePath", "path", "AbsolutePath", "TargetFile", "target_file", "absolute_path", "notebook_path"] {
        if let Some(f) = s(input, k) {
            return f;
        }
    }
    let patch = s(input, "input").or_else(|| s(input, "patch")).or_else(|| input.as_str().map(str::to_string)).unwrap_or_default();
    patch
        .lines()
        .find_map(|l| l.strip_prefix("*** Update File: ").or_else(|| l.strip_prefix("*** Add File: ")))
        .map(|f| f.trim().to_string())
        .unwrap_or_default()
}

/// "Editing Island.tsx", "Running: npm test", "Searching for HitRect"… across agents' tool names.
fn describe_tool(tool: &str, input: &Value) -> (String, String) {
    let file = tool_file(input);
    let name = basename(&file);
    let command = s(input, "command").or_else(|| s(input, "command_line")).or_else(|| s(input, "CommandLine")).or_else(|| s(input, "cmd")).unwrap_or_default();
    let t = tool.to_ascii_lowercase();
    let (detail, edits) = match t.as_str() {
        "edit" | "multiedit" | "replace" | "str_replace" | "str_replace_editor" | "search_replace" | "edit_file" | "apply_patch" | "notebookedit" | "replace_file_content" | "multi_replace_file_content" => (format!("Editing {name}"), true),
        "write" | "write_file" | "write_to_file" | "create" | "create_file" => (format!("Writing {name}"), true),
        "read" | "read_file" | "view" | "view_file" | "read_many_files" => (format!("Reading {name}"), false),
        "bash" | "shell" | "powershell" | "run_shell_command" | "run_command" | "run_terminal_cmd" | "execute_command" | "terminal" | "exec_command" => (
            s(input, "description").map(|d| clip(&d, 60)).unwrap_or_else(|| format!("Running: {}", clip(&command, 52))),
            false,
        ),
        "grep" | "search" | "grep_search" | "codebase_search" | "search_file_content" => (format!("Searching for “{}”", clip(&s(input, "pattern").or_else(|| s(input, "query")).unwrap_or_default(), 40)), false),
        "glob" | "list" | "ls" | "list_dir" | "list_directory" | "find" | "find_by_name" => (format!("Finding {}", clip(&s(input, "pattern").or_else(|| s(input, "path")).unwrap_or_default(), 40)), false),
        "webfetch" | "web_fetch" | "fetch" | "read_url_content" => (format!("Reading {}", clip(&s(input, "url").unwrap_or_default(), 48)), false),
        "websearch" | "web_search" | "google_web_search" => (format!("Searching the web: {}", clip(&s(input, "query").unwrap_or_default(), 40)), false),
        "task" | "agent" | "subagent" => (format!("Agent: {}", clip(&s(input, "description").unwrap_or_else(|| "working".into()), 48)), false),
        "todowrite" | "todo" | "update_plan" | "todo_write" => ("Updating the plan".into(), false),
        _ if t.starts_with("mcp__") || t.starts_with("mcp_") => (format!("Using {}", tool.rsplit("__").next().unwrap_or(tool)), false),
        _ if !name.is_empty() => (format!("{tool} · {name}"), false),
        _ => (format!("Using {tool}"), false),
    };
    (detail, if edits { file } else { String::new() })
}

/// Title + edited file for an approval card, preferring the agent's own wording (`toolAction`).
pub(crate) fn describe_for_ask(tool: &str, input: &Value) -> (String, String) {
    let (mut title, file) = describe_tool(tool, input);
    if let Some(a) = s(input, "toolAction") {
        title = clip(&a, 60);
    }
    // Approvals show the file even for tools that don't edit (Read outside the project, …).
    let file = if file.is_empty() { tool_file(input) } else { file };
    (title, file)
}

/// The project a payload belongs to (its working folder's name).
pub(crate) fn project_of(v: &Value) -> String {
    s(v, "cwd").or_else(|| s(v, "project")).map(|p| project_name(&p)).unwrap_or_default()
}

/// Display name for an agent id sent by hook mode or `?agent=` (the frontend maps it to a pet).
fn agent_name(id: &str) -> Option<&'static str> {
    Some(match id {
        "claude-code" | "claude" => "Claude Code",
        "codex" => "Codex",
        "copilot" => "Copilot",
        "cursor" => "Cursor",
        "opencode" => "OpenCode",
        "gemini" => "Gemini CLI",
        "antigravity" => "Antigravity",
        "windsurf" => "Windsurf",
        "cline" => "Cline",
        "aider" => "Aider",
        "qwen" => "Qwen Code",
        "factory" => "Factory Droid",
        "zcode" => "ZCode",
        _ => return None,
    })
}

/// Every agent's event names, mapped to the Claude Code names the rest of this file understands.
fn canonical_event(name: &str) -> Option<&'static str> {
    Some(match name {
        "UserPromptSubmit" | "userPromptSubmitted" | "beforeSubmitPrompt" | "BeforeAgent" | "pre_user_prompt" | "TaskStart" => "UserPromptSubmit",
        "PreToolUse" | "preToolUse" | "PostToolUse" | "postToolUse" | "BeforeTool" | "afterFileEdit" | "beforeShellExecution" | "beforeMCPExecution" | "pre_run_command"
        | "pre_write_code" | "pre_read_code" | "pre_mcp_tool_use" => "PreToolUse",
        "Notification" | "notification" | "PermissionRequest" | "permissionRequest" => "Notification",
        "Stop" | "stop" | "agentStop" | "AfterAgent" | "post_cascade_response" | "TaskComplete" | "afterAgentResponse" => "Stop",
        "SubagentStop" | "subagentStop" => "SubagentStop",
        "SessionEnd" | "sessionEnd" | "TaskCancel" => "SessionEnd",
        "PreInvocation" | "PostInvocation" => "Progress",
        "PostToolUseFailure" | "postToolUseFailure" => "ToolFailed",
        _ => return None,
    })
}

fn first_str(v: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|k| {
        let x = if k.starts_with('/') { v.pointer(k) } else { v.get(*k) };
        match x {
            Some(Value::String(s)) if !s.trim().is_empty() => Some(s.clone()),
            Some(Value::Array(a)) => a.first().and_then(|f| f.as_str()).map(str::to_string),
            _ => None,
        }
    })
}

/// Rewrites another agent's hook payload into Claude Code's shape: `hook_event_name`,
/// `session_id`, `cwd`, `prompt`, `tool_name`, `tool_input`, `message`, plus `source`.
fn normalize(mut v: Value, query_agent: Option<&str>) -> Value {
    let Some(o) = v.as_object_mut() else { return v };
    let agent = o.get("agent").and_then(|a| a.as_str()).map(str::to_string).or(query_agent.map(str::to_string));
    if !o.contains_key("source") {
        if let Some(name) = agent.as_deref().and_then(agent_name) {
            o.insert("source".into(), json!(name));
        }
    }
    let raw_event = o
        .get("agent_event")
        .or_else(|| o.get("hook_event_name"))
        .or_else(|| o.get("hookName"))
        .or_else(|| o.get("agent_action_name"))
        .and_then(|e| e.as_str())
        .map(str::to_string);
    let Some(raw_event) = raw_event else { return v };
    let snapshot = v.clone();
    let o = v.as_object_mut().unwrap();
    let mut event = canonical_event(&raw_event).map(str::to_string);

    // Copilot "notification" covers both "needs you" and "went idle (finished)".
    if event.as_deref() == Some("Notification") {
        match first_str(&snapshot, &["notification_type", "notificationType"]).as_deref() {
            Some("agent_idle" | "agent_completed" | "idle_prompt") => event = Some("Stop".into()),
            Some("shell_completed") => return json!({}),
            _ => {}
        }
    }
    if event.as_deref() == Some("Stop") && snapshot.get("fullyIdle").and_then(|f| f.as_bool()) == Some(false) {
        event = Some("Progress".into());
    }
    if let Some(e) = &event {
        o.insert("hook_event_name".into(), json!(e));
    }

    if !o.contains_key("session_id") {
        if let Some(id) = first_str(&snapshot, &["sessionId", "conversation_id", "conversationId", "trajectory_id", "taskId", "thread-id"]) {
            o.insert("session_id".into(), json!(id));
        }
    }
    if !o.contains_key("cwd") {
        if let Some(cwd) = first_str(&snapshot, &["workspace_roots", "workspacePaths", "workspaceRoots", "/tool_info/cwd", "directory"]) {
            o.insert("cwd".into(), json!(cwd));
        }
    }
    if !o.contains_key("prompt") {
        if let Some(p) = first_str(&snapshot, &["/tool_info/user_prompt", "/userPromptSubmit/prompt"]) {
            o.insert("prompt".into(), json!(p));
        }
    }

    if event.as_deref() == Some("PreToolUse") {
        // Tool name: whatever the agent calls it, or implied by the event (Windsurf, Cursor).
        let implied = match raw_event.as_str() {
            "pre_run_command" | "beforeShellExecution" => Some("Bash"),
            "pre_write_code" | "afterFileEdit" => Some("Edit"),
            "pre_read_code" => Some("Read"),
            _ => None,
        };
        let name = implied.map(str::to_string).or_else(|| first_str(&snapshot, &["tool_name", "toolName", "/toolCall/name", "tool", "/preToolUse/tool"])).unwrap_or_default();
        o.insert("tool_name".into(), json!(name));
        if !snapshot.get("tool_input").is_some_and(|t| t.is_object()) {
            let input = match raw_event.as_str() {
                "pre_run_command" | "pre_write_code" | "pre_read_code" | "pre_mcp_tool_use" => snapshot.get("tool_info").cloned(),
                "beforeShellExecution" => Some(json!({ "command": first_str(&snapshot, &["command"]).unwrap_or_default() })),
                "afterFileEdit" => Some(json!({ "file_path": first_str(&snapshot, &["file_path"]).unwrap_or_default() })),
                _ => snapshot
                    .pointer("/toolCall/args")
                    .or_else(|| snapshot.get("toolArgs"))
                    .or_else(|| snapshot.pointer("/preToolUse/parameters"))
                    .or_else(|| snapshot.get("args"))
                    .cloned(),
            };
            // Copilot sends toolArgs as a JSON string.
            let input = match input {
                Some(Value::String(s)) => serde_json::from_str(&s).unwrap_or(json!({ "input": s })),
                Some(x) => x,
                None => json!({}),
            };
            o.insert("tool_input".into(), input);
        }
    }

    if event.as_deref() == Some("Notification") && !o.contains_key("message") {
        let tool = first_str(&snapshot, &["tool_name", "toolName"]);
        let msg = first_str(&snapshot, &["details", "title", "/tool_input/description"]).or_else(|| tool.map(|t| format!("Approve {t}?"))).unwrap_or_else(|| "Needs your approval".into());
        o.insert("message".into(), json!(msg));
    }
    if event.as_deref() == Some("Stop") && !o.contains_key("message") {
        let reply = first_str(&snapshot, &["last_assistant_message", "prompt_response", "text", "/tool_info/response"])
            .or_else(|| first_str(&snapshot, &["transcript_path"]).and_then(|t| last_reply(&t)));
        if let Some(m) = reply {
            o.insert("message".into(), json!(m));
        }
    }
    v
}

fn to_event(v: &Value) -> AgentEvent {
    let hook = s(v, "hook_event_name");
    let source = s(v, "source").unwrap_or_else(|| if hook.is_some() { "Claude Code".into() } else { "Agent".into() });
    let project = s(v, "cwd").or_else(|| s(v, "project")).map(|p| project_name(&p)).unwrap_or_default();
    let message = s(v, "message").or_else(|| s(v, "body")).unwrap_or_default();
    let session = s(v, "session_id").or_else(|| s(v, "session")).unwrap_or_else(|| format!("{source}:{project}"));
    let branch = s(v, "cwd").map(|c| git_branch(&c)).unwrap_or_default();
    let transcript = s(v, "transcript_path").or_else(|| s(v, "transcriptPath")).unwrap_or_default();
    let mut e = AgentEvent {
        source,
        project,
        session,
        branch,
        transcript,
        at: SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0),
        ..Default::default()
    };
    match hook.as_deref() {
        Some("UserPromptSubmit") => {
            e.kind = "start".into();
            e.title = "Working".into();
            e.body = clip(&s(v, "prompt").unwrap_or_default(), 160);
            e.detail = "Thinking…".into();
        }
        Some("PreToolUse") => {
            let tool = s(v, "tool_name").unwrap_or_default();
            let input = v.get("tool_input").unwrap_or(&Value::Null);
            let (mut detail, file) = if tool.is_empty() { ("Working…".to_string(), String::new()) } else { describe_tool(&tool, input) };
            // Some agents (Antigravity) describe each call themselves: "Editing .env".
            if let Some(action) = s(input, "toolAction") {
                detail = clip(&action, 60);
            }
            e.category = if tool.is_empty() { "think".into() } else { tool_category(&tool).into() };
            (e.added, e.removed) = edit_counts(&tool, input);
            if e.category == "edit" {
                e.preview = edit_preview(&tool, input);
                // The full path, so the session can open the file.
                if e.file.is_empty() {
                    e.file = tool_file(input);
                }
            }
            // Antigravity's PostToolUse carries the failure, if any.
            if s(v, "error").is_some() {
                e.failed = true;
            }
            e.kind = "tool".into();
            e.title = "Working".into();
            e.tool = tool;
            e.detail = detail;
            e.file = file;
        }
        // Still working, no new step (Antigravity's model calls, or a Stop with background tasks).
        Some("Progress") => {
            e.kind = "tool".into();
            e.title = "Working".into();
            e.detail = "Thinking…".into();
            e.category = "think".into();
        }
        Some("ToolFailed") => {
            let tool = s(v, "tool_name").unwrap_or_default();
            let (detail, file) = describe_tool(&tool, v.get("tool_input").unwrap_or(&Value::Null));
            e.kind = "tool".into();
            e.title = "Working".into();
            e.detail = format!("Failed: {detail}");
            e.tool = tool.clone();
            e.file = file;
            e.category = tool_category(&tool).into();
            e.failed = true;
        }
        Some("Notification") => {
            e.kind = "attention".into();
            e.title = "Needs your input".into();
            e.body = message;
        }
        Some("Stop") => {
            e.kind = "done".into();
            e.title = "Finished".into();
            // Long enough for the "last reply" on the session card.
            e.body = message.chars().take(1200).collect();
        }
        Some("SubagentStop") => {
            e.kind = "subdone".into();
            e.title = "Subagent finished".into();
        }
        Some("SessionEnd") => {
            e.kind = "end".into();
            e.title = "Session ended".into();
        }
        _ => {
            e.kind = match s(v, "kind").as_deref() {
                Some(k @ ("attention" | "done" | "start" | "tool" | "end")) => k.to_string(),
                _ => "info".into(),
            };
            e.title = s(v, "title").unwrap_or_else(|| "Update".into());
            e.body = message;
            e.detail = s(v, "detail").unwrap_or_default();
        }
    }
    if let Some(t) = s(v, "title") {
        e.title = t;
    }
    e
}

/// Parses JSON, repairing the most common hand-written mistake on Windows: unescaped
/// backslashes in paths (e.g. `"cwd": "C:\Users\me"`).
pub(crate) fn parse_lenient(body: &[u8]) -> Value {
    if let Ok(v) = serde_json::from_slice(body) {
        return v;
    }
    let text = String::from_utf8_lossy(body);
    let mut fixed = String::with_capacity(text.len() + 16);
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.peek() {
                Some('"' | '\\' | '/' | 'b' | 'f' | 'n' | 'r' | 't' | 'u') => {
                    fixed.push(c);
                    fixed.push(chars.next().unwrap());
                }
                _ => fixed.push_str("\\\\"),
            }
        } else {
            fixed.push(c);
        }
    }
    serde_json::from_str(&fixed).unwrap_or_else(|_| Value::String(text.into_owned()))
}

fn handle(app: &AppHandle, mut stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let mut parts = line.split_whitespace();
    let (method, target) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let query_agent = query.split('&').find_map(|kv| kv.strip_prefix("agent=")).map(str::to_string);
    let mut len = 0usize;
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).is_err() || h == "\r\n" || h.is_empty() {
            break;
        }
        if let Some(v) = h.to_ascii_lowercase().strip_prefix("content-length:") {
            len = v.trim().parse().unwrap_or(0);
        }
    }
    // Tool payloads can carry whole files (Write); read it all, but cap at 16 MB.
    let mut body = vec![0u8; len.min(16 * 1024 * 1024)];
    let _ = reader.read_exact(&mut body);
    let status = match (method, path) {
        ("POST", "/notify") => {
            let v = parse_lenient(&body);
            let v = if v.is_string() { json!({ "message": v }) } else { v };
            let v = normalize(v, query_agent.as_deref());
            if v.as_object().is_some_and(|o| o.is_empty()) {
                // Nothing worth showing (e.g. Copilot's "shell finished" notification).
                let _ = write!(stream, "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                return;
            }
            let mut e = to_event(&v);
            // Tool steps are frequent; resolve the source window only on milestones.
            if e.kind != "tool" {
                if let Some((hwnd, host)) = stream.peer_addr().ok().and_then(|a| crate::winsrc::source_window(a.port(), PORT)) {
                    e.window = hwnd as i64;
                    e.host = host;
                }
            }
            let _ = app.emit_to("main", "agent://notify", e);
            "204 No Content"
        }
        // A blocking hook asking you to approve or answer (see asks.rs). Answers on its own.
        ("POST", "/ask") => {
            let v = parse_lenient(&body);
            let agent = v.get("agent").and_then(|a| a.as_str()).unwrap_or_default().to_string();
            let v = normalize(v, query_agent.as_deref());
            let ask = crate::asks::ask_from(&v, &agent);
            crate::asks::handle(app, stream, ask);
            return;
        }
        ("GET", "/health") => "200 OK",
        _ => "404 Not Found",
    };
    let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let Ok(listener) = TcpListener::bind(("127.0.0.1", PORT)) else {
            eprintln!("agent endpoint: port {PORT} unavailable");
            return;
        };
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            // Hooks fire in bursts (one per tool call); don't let one slow client block others.
            std::thread::spawn(move || handle(&app, stream));
        }
    });
}

fn claude_settings_path() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(|h| PathBuf::from(h).join(".claude").join("settings.json"))
}

fn has_our_hook(v: &Value, event: &str) -> bool {
    v.pointer(&format!("/hooks/{event}"))
        .and_then(|a| a.as_array())
        .map(|arr| arr.iter().any(|e| e.to_string().contains("47823")))
        .unwrap_or(false)
}

/// True only when every hook the live view needs is installed.
#[tauri::command]
pub fn claude_code_connected() -> bool {
    let Some(p) = claude_settings_path() else { return false };
    let Ok(text) = std::fs::read_to_string(p) else { return false };
    let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    HOOK_EVENTS.iter().all(|e| has_our_hook(&v, e)) && v.pointer("/hooks/PermissionRequest").is_some_and(|a| a.to_string().contains("--hook"))
}

/// Adds (or upgrades) the island's hooks in ~/.claude/settings.json, backing up the original.
#[tauri::command]
pub fn connect_claude_code() -> Result<String, String> {
    let path = claude_settings_path().ok_or("home folder not found")?;
    let text = std::fs::read_to_string(&path).unwrap_or_else(|_| "{}".into());
    let mut v: Value = serde_json::from_str(&text).map_err(|e| format!("couldn't parse {}: {e}", path.display()))?;
    if !v.is_object() {
        return Err("settings.json isn't a JSON object".into());
    }
    if path.exists() {
        std::fs::copy(&path, path.with_extension("json.bak")).map_err(|e| e.to_string())?;
    }
    let hooks = v.as_object_mut().unwrap().entry("hooks").or_insert_with(|| serde_json::json!({}));
    let hooks = hooks.as_object_mut().ok_or("\"hooks\" isn't an object")?;
    for event in HOOK_EVENTS {
        let arr = hooks.entry(event).or_insert_with(|| serde_json::json!([]));
        let arr = arr.as_array_mut().ok_or(format!("hooks.{event} isn't an array"))?;
        // Replace an older island hook (e.g. without `|| exit 0`) rather than duplicating it.
        arr.retain(|e| !e.to_string().contains("47823"));
        let entry = if event == "PreToolUse" {
            serde_json::json!({ "matcher": "*", "hooks": [{ "type": "command", "command": HOOK_CMD }] })
        } else {
            serde_json::json!({ "hooks": [{ "type": "command", "command": HOOK_CMD }] })
        };
        arr.push(entry);
    }
    // Approvals and questions from the notch: a blocking hook that waits for your click (asks.rs).
    // It runs the island's own launcher; 120 s so the hook's 110 s wait always fits.
    let arr = hooks.entry("PermissionRequest").or_insert_with(|| serde_json::json!([]));
    let arr = arr.as_array_mut().ok_or("hooks.PermissionRequest isn't an array")?;
    arr.retain(|e| !(e.to_string().contains("47823") || e.to_string().contains("--hook")));
    arr.push(serde_json::json!({ "matcher": "*", "hooks": [{ "type": "command", "command": crate::connectors::hook_cmd("claude-code", "PermissionRequest"), "timeout": 120 }] }));
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&v).unwrap()).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}
