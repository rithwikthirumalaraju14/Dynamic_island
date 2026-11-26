//! Answering agents from the notch: permission prompts ("Allow Bash: npm test?") and questions
//! (Claude Code's AskUserQuestion).
//!
//! A *blocking* hook (see hook.rs) POSTs the request to `/ask` and waits. We show it in the
//! island and hold the HTTP response open until you click, then reply with your decision and the
//! hook prints it in the agent's own format. Safety rules:
//!
//! * We only ever answer "allow" for an explicit click on that exact request (by id).
//! * No click within [`WAIT`], the island quitting, or the hook going away (you answered in the
//!   terminal) all mean *no answer*: the hook prints nothing and the agent shows its normal prompt.

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Write;
use std::net::TcpStream;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

/// How long a hook waits for you. Hooks are registered with a 120 s timeout, so this stays under it.
pub const WAIT: Duration = Duration::from_secs(110);

static PENDING: OnceLock<Mutex<HashMap<String, mpsc::Sender<Value>>>> = OnceLock::new();
static NEXT: AtomicU64 = AtomicU64::new(1);

fn pending() -> &'static Mutex<HashMap<String, mpsc::Sender<Value>>> {
    PENDING.get_or_init(Default::default)
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AgentAsk {
    pub id: String,
    pub session: String,
    pub source: String,
    pub project: String,
    /// "permission" | "question"
    pub kind: String,
    pub tool: String,
    /// One line: "Running: npm test", "Editing Island.tsx".
    pub title: String,
    /// The agent's own explanation, if it gave one.
    pub description: String,
    pub command: String,
    pub file: String,
    /// A short excerpt of what will change (edit diff or new file content).
    pub preview: String,
    /// AskUserQuestion questions: [{ question, header, options: [{ label, description }], multiSelect }]
    pub questions: Value,
    /// The agent offered a rule we can save ("Always allow").
    pub can_always: bool,
    pub at: f64,
    pub window: i64,
    pub host: String,
}

fn str_of(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or_default().to_string()
}

/// Builds the card from a (normalized, Claude-shaped) hook payload.
pub fn ask_from(v: &Value, agent: &str) -> AgentAsk {
    let tool = str_of(v, "tool_name");
    let input = v.get("tool_input").cloned().unwrap_or(json!({}));
    let question = tool == "AskUserQuestion" || input.get("questions").is_some_and(|q| q.is_array());
    let (title, file) = crate::agents::describe_for_ask(&tool, &input);
    let preview = crate::agents::edit_preview(&tool, &input);
    AgentAsk {
        id: format!("ask-{}", NEXT.fetch_add(1, Ordering::Relaxed)),
        session: str_of(v, "session_id"),
        source: str_of(v, "source"),
        project: crate::agents::project_of(v),
        kind: if question { "question" } else { "permission" }.into(),
        tool,
        title: if question { "Has a question for you".into() } else { title },
        description: str_of(&input, "description"),
        command: str_of(&input, "command"),
        file,
        preview,
        questions: input.get("questions").cloned().unwrap_or(json!([])),
        // Only Claude Code documents saving a rule from a hook; Codex fails closed on it.
        can_always: agent == "claude-code" && v.get("permission_suggestions").and_then(|s| s.as_array()).is_some_and(|a| !a.is_empty()),
        at: SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0),
        window: 0,
        host: String::new(),
    }
}

/// True while the hook on the other end is still waiting (it's killed if you answer in the terminal).
fn still_there(stream: &TcpStream) -> bool {
    let _ = stream.set_nonblocking(true);
    let mut b = [0u8; 1];
    let alive = match stream.peek(&mut b) {
        Ok(0) => false,
        Ok(_) => true,
        Err(e) => e.kind() == std::io::ErrorKind::WouldBlock,
    };
    let _ = stream.set_nonblocking(false);
    alive
}

/// Shows the request in the island and holds the connection until you answer (or it lapses).
pub fn handle(app: &AppHandle, mut stream: TcpStream, mut ask: AgentAsk) {
    if let Some((hwnd, host)) = stream.peer_addr().ok().and_then(|a| crate::winsrc::source_window(a.port(), crate::agents::PORT)) {
        ask.window = hwnd as i64;
        ask.host = host;
    }
    let id = ask.id.clone();
    let (tx, rx) = mpsc::channel();
    pending().lock().unwrap().insert(id.clone(), tx);
    let _ = app.emit_to("main", "agent://ask", ask);

    let started = Instant::now();
    let decision = loop {
        match rx.recv_timeout(Duration::from_millis(400)) {
            Ok(d) => break Some(d),
            Err(mpsc::RecvTimeoutError::Disconnected) => break None,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if started.elapsed() >= WAIT || !still_there(&stream) {
                    break None;
                }
            }
        }
    };
    pending().lock().unwrap().remove(&id);
    match decision {
        Some(d) => {
            let body = d.to_string();
            let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        }
        None => {
            let _ = app.emit_to("main", "agent://ask-cancel", json!({ "id": id }));
            let _ = write!(stream, "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        }
    }
}

/// Your answer from the island: `{ behavior: "allow"|"deny", always?, answers?, message? }`.
/// Returns false if the request already lapsed (the agent is showing its own prompt).
#[tauri::command]
pub fn answer_agent(id: String, decision: Value) -> bool {
    let behavior = decision.get("behavior").and_then(|b| b.as_str());
    if !matches!(behavior, Some("allow" | "deny")) {
        return false;
    }
    let tx = pending().lock().unwrap().get(&id).cloned();
    tx.is_some_and(|tx| tx.send(decision).is_ok())
}
