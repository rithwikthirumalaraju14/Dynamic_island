//! Hook mode: `my-island.exe --hook <agent> --event <name>`.
//!
//! Coding agents run hook *commands* through different shells on Windows (cmd for Codex,
//! PowerShell for Gemini CLI / Copilot / Windsurf, bash for Claude Code). A `curl` one-liner
//! breaks in PowerShell 5 (`curl` is an alias, `||` doesn't exist, `@-` is the splat operator),
//! so connected agents call the island's own executable instead. It:
//!
//! 1. reads the hook payload from stdin (with a short timeout: some agents send nothing),
//! 2. tags it with the agent and event name,
//! 3. POSTs it to the local endpoint with a 1 s timeout,
//! 4. prints the neutral reply that agent expects, and always exits 0,
//!
//! so a hook can never block or slow an agent, even when the island isn't running.
//! It runs before Tauri starts (see main.rs) and touches nothing else.

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

/// Reads stdin until EOF, giving up after `ms` (an agent that sends no payload never closes it).
fn read_stdin(ms: u64) -> Vec<u8> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = std::io::stdin().lock().read_to_end(&mut buf);
        let _ = tx.send(buf);
    });
    rx.recv_timeout(Duration::from_millis(ms)).unwrap_or_default()
}

fn post(body: &[u8]) {
    let addr: SocketAddr = ([127, 0, 0, 1], crate::agents::PORT).into();
    let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(400)) else { return };
    let _ = s.set_write_timeout(Some(Duration::from_secs(1)));
    let _ = s.set_read_timeout(Some(Duration::from_secs(1)));
    let head = format!("POST /notify HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
    if s.write_all(head.as_bytes()).is_ok() && s.write_all(body).is_ok() {
        // Wait for the reply so the endpoint can still see this process (it finds the agent's
        // window from the connecting process).
        let mut sink = [0u8; 64];
        let _ = s.read(&mut sink);
    }
}

/// Events where the hook waits for your answer in the notch (approvals and questions).
/// Only agents whose event fires *just* when they'd prompt you: hooking one that fires before
/// every tool (Cursor's beforeShellExecution) would stall the agent on every command.
fn blocking(agent: &str, event: &str) -> bool {
    matches!((agent, event), ("claude-code" | "zcode" | "codex", "PermissionRequest"))
}

/// Sends the request to the island and waits for your answer (`None`: no answer, stay silent).
fn ask(body: &[u8]) -> Option<Value> {
    let addr: SocketAddr = ([127, 0, 0, 1], crate::agents::PORT).into();
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_millis(400)).ok()?;
    let _ = s.set_write_timeout(Some(Duration::from_secs(2)));
    // A little longer than the island's own wait, so the island always decides first.
    let _ = s.set_read_timeout(Some(crate::asks::WAIT + Duration::from_secs(4)));
    let head = format!("POST /ask HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
    s.write_all(head.as_bytes()).ok()?;
    s.write_all(body).ok()?;
    let mut resp = Vec::new();
    let _ = s.read_to_end(&mut resp);
    let text = String::from_utf8_lossy(&resp);
    let (head, body) = text.split_once("\r\n\r\n")?;
    if !head.starts_with("HTTP/1.1 200") {
        return None;
    }
    serde_json::from_str(body.trim()).ok()
}

/// Your decision, in the JSON the agent reads. Allow is only ever produced from an explicit
/// `behavior: "allow"` the island sent for this request.
fn decision_output(agent: &str, payload: &Value, d: &Value) -> Option<String> {
    let behavior = d.get("behavior").and_then(|b| b.as_str())?;
    let mut decision = match behavior {
        "allow" => json!({ "behavior": "allow" }),
        "deny" => json!({ "behavior": "deny", "message": d.get("message").and_then(|m| m.as_str()).unwrap_or("Denied from My Island") }),
        _ => return None,
    };
    if behavior == "allow" {
        // Answers to a question go back as the tool's input (Claude Code's AskUserQuestion).
        if let Some(answers) = d.get("answers").filter(|a| a.is_object()) {
            let mut input = payload.get("tool_input").cloned().unwrap_or(json!({}));
            if let Some(o) = input.as_object_mut() {
                let flat: serde_json::Map<String, Value> = answers
                    .as_object()
                    .unwrap()
                    .iter()
                    .map(|(q, a)| {
                        let v = match a {
                            Value::Array(xs) => json!(xs.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(", ")),
                            x => x.clone(),
                        };
                        (q.clone(), v)
                    })
                    .collect();
                o.insert("answers".into(), Value::Object(flat));
            }
            decision["updatedInput"] = input;
        }
        // "Always allow": save the rule the agent itself suggested (Claude Code only).
        if agent == "claude-code" && d.get("always").and_then(|a| a.as_bool()) == Some(true) {
            if let Some(sugg) = payload.get("permission_suggestions").filter(|x| x.as_array().is_some_and(|a| !a.is_empty())) {
                decision["updatedPermissions"] = sugg.clone();
            }
        }
    }
    Some(json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": decision } }).to_string())
}

/// What each agent wants on stdout from a hook that only observes. Invalid output can block an
/// action in some agents (Cursor), and others feed stdout back into the conversation (Kiro).
fn neutral_reply(agent: &str, event: &str) -> &'static str {
    match (agent, event) {
        ("cursor", "beforeSubmitPrompt") => "{\"continue\":true}",
        ("cursor", _) => "{}",
        // Only hooked for `ask_question` (to show it in the notch). Antigravity ignores "allow" and
        // blocks on anything it can't read, so "ask" hands the question back to it unchanged.
        ("antigravity", "PreToolUse") => "{\"decision\":\"ask\"}",
        ("gemini", _) | ("antigravity", _) => "{}",
        _ => "",
    }
}

/// Antigravity's hook payloads don't say which tool ran, what you asked, or what it answered,
/// but every payload names its conversation transcript (JSONL, one step per line). Reading the
/// newest steps fills those in: tool calls carry a ready-made `toolAction` ("Editing .env"),
/// `USER_INPUT` steps hold your prompt, and `ask_question` means it's waiting on you.
fn enrich_antigravity(v: &mut Value, event: &str) {
    let Some(path) = v.get("transcriptPath").and_then(|p| p.as_str()).map(str::to_string) else { return };
    let Some(steps) = read_tail_jsonl(&path, 256 * 1024) else { return };
    let o = v.as_object_mut().unwrap();

    // Newest model tool call (planner steps list the calls they make).
    let last_call = steps.iter().rev().find_map(|s| s.get("tool_calls").and_then(|t| t.as_array()).and_then(|a| a.last()).cloned());
    let decode = |call: &Value| -> (String, Value) {
        let name = call.get("name").and_then(|n| n.as_str()).unwrap_or_default().to_string();
        // `args` is a JSON string whose values are themselves JSON-encoded.
        let raw: Value = match call.get("args") {
            Some(Value::String(s)) => serde_json::from_str(s).unwrap_or(json!({})),
            Some(x) => x.clone(),
            None => json!({}),
        };
        let mut args = serde_json::Map::new();
        if let Some(m) = raw.as_object() {
            for (k, val) in m {
                let val = match val {
                    Value::String(s) => serde_json::from_str::<Value>(s).unwrap_or(Value::String(s.clone())),
                    x => x.clone(),
                };
                args.insert(k.clone(), val);
            }
        }
        (name, Value::Object(args))
    };
    // The newest thing that isn't system bookkeeping.
    let latest = steps.iter().rev().find(|s| !matches!(s.get("source").and_then(|x| x.as_str()), Some("SYSTEM")));
    let latest_type = latest.and_then(|s| s.get("type")).and_then(|t| t.as_str()).unwrap_or_default();

    match event {
        "PreInvocation" if latest_type == "USER_INPUT" => {
            // A new message from you: start of a turn.
            let text = latest.and_then(|s| s.get("content")).and_then(|c| c.as_str()).unwrap_or_default();
            let prompt = text.replace("<USER_REQUEST>", "").replace("</USER_REQUEST>", "");
            o.insert("agent_event".into(), json!("UserPromptSubmit"));
            o.insert("hook_event_name".into(), json!("UserPromptSubmit"));
            o.insert("prompt".into(), json!(prompt.trim()));
        }
        "PostToolUse" | "PreToolUse" => {
            let call = o.get("toolCall").cloned().filter(|c| c.get("name").is_some()).or(last_call);
            if let Some(call) = call {
                let (name, args) = decode(&call);
                if name == "ask_question" {
                    // It's asking you something: show the question.
                    let q = args.get("questions").and_then(|q| q.as_array()).and_then(|a| a.first()).and_then(|q| q.get("question").or_else(|| q.get("text"))).and_then(|t| t.as_str()).map(str::to_string);
                    let msg = q.or_else(|| args.get("toolAction").and_then(|t| t.as_str()).map(str::to_string)).unwrap_or_else(|| "Antigravity has a question for you".into());
                    if event == "PreToolUse" {
                        o.insert("agent_event".into(), json!("Notification"));
                        o.insert("hook_event_name".into(), json!("Notification"));
                        o.insert("message".into(), json!(msg));
                        return;
                    }
                }
                o.insert("tool_name".into(), json!(name));
                o.insert("tool_input".into(), args);
            }
        }
        "Stop" => {
            // Its last reply becomes the "finished" summary.
            let reply = steps.iter().rev().find(|s| s.get("type").and_then(|t| t.as_str()) == Some("PLANNER_RESPONSE") && s.get("content").is_some()).and_then(|s| s.get("content")).and_then(|c| c.as_str());
            if let Some(r) = reply {
                o.insert("message".into(), json!(r));
            }
        }
        _ => {}
    }
}

/// Codex's `notify` (versions without hooks): `{"type":"agent-turn-complete","thread-id",
/// "input-messages":[…],"last-assistant-message":…}` → the same "finished" the hooks send.
fn codex_notify(v: &mut Value) {
    let Some(o) = v.as_object_mut() else { return };
    let kind = o.get("type").and_then(|t| t.as_str()).unwrap_or_default().to_string();
    let event = if kind.contains("approval") { "Notification" } else { "Stop" };
    o.insert("hook_event_name".into(), json!(event));
    o.insert("agent_event".into(), json!(event));
    if let Some(id) = o.get("thread-id").or_else(|| o.get("turn-id")).cloned() {
        o.insert("session_id".into(), id);
    }
    if let Some(prompt) = o.get("input-messages").and_then(|m| m.as_array()).and_then(|a| a.last()).cloned() {
        o.insert("prompt".into(), prompt);
    }
    if let Some(reply) = o.get("last-assistant-message").cloned().filter(|r| !r.is_null()) {
        o.insert("message".into(), reply);
    }
}

/// Parses the last `max` bytes of a JSONL file (skipping a partial first line).
fn read_tail_jsonl(path: &str, max: u64) -> Option<Vec<Value>> {
    use std::io::{Seek, SeekFrom};
    let mut f = std::fs::File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    let start = len.saturating_sub(max);
    f.seek(SeekFrom::Start(start)).ok()?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf).ok()?;
    let text = String::from_utf8_lossy(&buf);
    let mut lines = text.lines();
    if start > 0 {
        lines.next();
    }
    Some(lines.filter_map(|l| serde_json::from_str(l).ok()).collect())
}

pub fn run(args: &[String]) {
    let agent = arg(args, "--hook").unwrap_or_else(|| "agent".into());
    let event = arg(args, "--event").unwrap_or_default();
    // Codex's `notify` passes its JSON as the last argument (and nothing on stdin).
    let raw = match args.iter().rev().find(|a| a.trim_start().starts_with('{')) {
        Some(json) => json.clone().into_bytes(),
        None => read_stdin(1500),
    };
    // MY_ISLAND_HOOK_DEBUG=1 prints what arrived, for setting up a new agent.
    let debug = std::env::var_os("MY_ISLAND_HOOK_DEBUG").is_some();
    if debug {
        eprintln!("my-island hook: agent={agent} event={event} bytes={} parse={:?}", raw.len(), serde_json::from_slice::<Value>(&raw).err().map(|e| e.to_string()));
    }
    // A `debug-hooks` file next to the launcher keeps each agent's last payload per event, so a
    // new or changed agent can be mapped without guessing. Off unless that file exists.
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from) {
        let dir = local.join("MyIsland");
        if dir.join("debug-hooks").exists() {
            let _ = std::fs::create_dir_all(dir.join("payloads"));
            let _ = std::fs::write(dir.join("payloads").join(format!("{agent}-{event}.json")), &raw);
        }
    }
    // Same repair as the endpoint (unescaped Windows backslashes); plain text becomes a message.
    let mut v: Value = match crate::agents::parse_lenient(&raw) {
        Value::String(t) if t.trim().is_empty() => json!({}),
        Value::String(t) => json!({ "message": t.trim() }),
        v => v,
    };
    if let Some(o) = v.as_object_mut() {
        o.insert("agent".into(), json!(agent));
        // Some agents (Antigravity, Cline) don't name the event in the payload.
        if !event.is_empty() {
            o.entry("hook_event_name").or_insert_with(|| json!(event));
            o.insert("agent_event".into(), json!(event));
        }
    }
    if agent == "antigravity" && v.is_object() {
        enrich_antigravity(&mut v, &event);
    }
    if agent == "codex" && event == "notify" {
        codex_notify(&mut v);
    }
    if blocking(&agent, &event) {
        // Wait for your click in the notch; with no answer, print nothing so the agent asks you itself.
        if let Some(out) = ask(&serde_json::to_vec(&v).unwrap_or_default()).and_then(|d| decision_output(&agent, &v, &d)) {
            let mut o = std::io::stdout().lock();
            let _ = o.write_all(out.as_bytes());
            let _ = o.flush();
        }
        return;
    }
    post(&serde_json::to_vec(&v).unwrap_or_default());
    let reply = neutral_reply(&agent, &event);
    if !reply.is_empty() {
        let mut out = std::io::stdout().lock();
        let _ = out.write_all(reply.as_bytes());
        let _ = out.flush();
    }
}
