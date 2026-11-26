//! Voice-follow for the teleprompter.
//!
//! Windows' speech engine listens for **only the words of your script** that come next (a
//! grammar of those words, in any order and number), not for free dictation. That keeps it offline (dictation would use
//! Microsoft's online service), accurate (it knows which words to expect) and light: roughly
//! 20–40 MB while listening, nothing when it's off. What it hears (while you talk, and at
//! each pause) is sent to the island, which finds it in your script and scrolls there.
//!
//! The recognizer lives on its own thread (WinRT objects stay on the thread that made them);
//! commands reach it over a channel.

use serde::Serialize;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter};

enum Cmd {
    /// (Re)start listening for these words (also used to move the window along the script).
    Listen(Vec<String>),
    Stop,
}

#[derive(Serialize, Clone)]
struct Heard {
    text: String,
    /// 0 high … 2 low (3 = rejected, never sent).
    confidence: u8,
    /// Still talking: what's been heard so far (a hypothesis), not a finished phrase.
    partial: bool,
}

static TX: OnceLock<Mutex<Option<Sender<Cmd>>>> = OnceLock::new();

fn sender(app: &AppHandle) -> Sender<Cmd> {
    let slot = TX.get_or_init(|| Mutex::new(None));
    let mut g = slot.lock().unwrap();
    if let Some(tx) = g.as_ref() {
        return tx.clone();
    }
    let (tx, rx) = channel();
    let app = app.clone();
    std::thread::spawn(move || worker(app, rx));
    *g = Some(tx.clone());
    tx
}

#[cfg(windows)]
fn worker(app: AppHandle, rx: Receiver<Cmd>) {
    use windows::Foundation::TypedEventHandler;
    use windows::Media::SpeechRecognition::{
        SpeechContinuousRecognitionResultGeneratedEventArgs, SpeechContinuousRecognitionSession, SpeechRecognitionConfidence, SpeechRecognitionGrammarFileConstraint,
        SpeechRecognitionHypothesisGeneratedEventArgs, SpeechRecognitionResultStatus, SpeechRecognizer,
    };
    use windows::Storage::StorageFile;
    use windows_core::HSTRING;

    let mut rec: Option<SpeechRecognizer> = None;
    let mut generation = 0u32;
    let stop = |r: &SpeechRecognizer| {
        if let Ok(s) = r.ContinuousRecognitionSession() {
            let _ = s.StopAsync().and_then(|a| a.get());
        }
    };
    let err = |e: windows_core::Error| e.message().to_string();
    for cmd in rx {
        match cmd {
            Cmd::Listen(words) => {
                generation += 1;
                let result = (|| -> Result<(), String> {
                    let fresh = rec.is_none();
                    let r = match rec.take() {
                        Some(r) => {
                            stop(&r);
                            r
                        }
                        None => SpeechRecognizer::new().map_err(err)?,
                    };
                    // (Windows rejects the SRGS GARBAGE rule here — the grammar fails to compile — so
                    // off-script words are simply not matched; the island's alignment skips them.)
                    // A grammar of your script's next words, in any order and any number: you can
                    // read as much as you like in one breath and it's still recognized. Still only
                    // your script's words, so it stays offline and accurate.
                    let lang = r.CurrentLanguage().and_then(|l| l.LanguageTag()).map(|t| t.to_string()).unwrap_or_else(|_| "en-US".into());
                    let items: String = words.iter().map(|w| format!("<item>{}</item>", xml_escape(w))).collect();
                    let grammar = format!(
                        r#"<?xml version="1.0" encoding="UTF-8"?><grammar version="1.0" xml:lang="{lang}" root="script" xmlns="http://www.w3.org/2001/06/grammar"><rule id="script" scope="public"><item repeat="1-"><one-of>{items}</one-of></item></rule></grammar>"#
                    );
                    let path = std::env::temp_dir().join(format!("my-island-prompter-{generation}.grxml"));
                    std::fs::write(&path, grammar).map_err(|e| e.to_string())?;
                    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str())).and_then(|op| op.get()).map_err(err)?;
                    let constraint = SpeechRecognitionGrammarFileConstraint::Create(&file).map_err(err)?;
                    let cs = r.Constraints().map_err(err)?;
                    cs.Clear().map_err(err)?;
                    cs.Append(&constraint).map_err(err)?;
                    let compiled = r.CompileConstraintsAsync().and_then(|op| op.get()).map_err(err)?;
                    // The previous window's grammar file isn't needed any more.
                    if generation > 1 {
                        let _ = std::fs::remove_file(std::env::temp_dir().join(format!("my-island-prompter-{}.grxml", generation - 1)));
                    }
                    if compiled.Status().map_err(err)? != SpeechRecognitionResultStatus::Success {
                        return Err("Windows couldn't prepare speech recognition for your script.".into());
                    }
                    let session = r.ContinuousRecognitionSession().map_err(err)?;
                    if fresh {
                        // What you've said so far, while you're still talking (makes it keep up).
                        let a = app.clone();
                        let partial = TypedEventHandler::<SpeechRecognizer, SpeechRecognitionHypothesisGeneratedEventArgs>::new(move |_, args| {
                            if let Some(args) = args.as_ref() {
                                let text = args.Hypothesis()?.Text()?.to_string();
                                if !text.is_empty() {
                                    let _ = a.emit_to("main", "prompter://heard", Heard { text, confidence: 1, partial: true });
                                }
                            }
                            Ok(())
                        });
                        r.HypothesisGenerated(&partial).map_err(err)?;
                        // A finished phrase (at a pause).
                        let a = app.clone();
                        let done = TypedEventHandler::<SpeechContinuousRecognitionSession, SpeechContinuousRecognitionResultGeneratedEventArgs>::new(move |_, args| {
                            if let Some(args) = args.as_ref() {
                                let res = args.Result()?;
                                let conf = res.Confidence()?;
                                if conf != SpeechRecognitionConfidence::Rejected {
                                    let text = res.Text()?.to_string();
                                    if !text.is_empty() {
                                        let _ = a.emit_to("main", "prompter://heard", Heard { text, confidence: conf.0 as u8, partial: false });
                                    }
                                }
                            }
                            Ok(())
                        });
                        session.ResultGenerated(&done).map_err(err)?;
                    }
                    session.StartAsync().and_then(|a| a.get()).map_err(err)?;
                    rec = Some(r);
                    Ok(())
                })();
                if let Err(message) = result {
                    rec = None;
                    let _ = app.emit_to("main", "prompter://voice-error", friendly(&message));
                } else {
                    let _ = app.emit_to("main", "prompter://listening", true);
                }
            }
            Cmd::Stop => {
                if let Some(r) = rec.take() {
                    stop(&r);
                }
                let _ = std::fs::remove_file(std::env::temp_dir().join(format!("my-island-prompter-{generation}.grxml")));
                let _ = app.emit_to("main", "prompter://listening", false);
            }
        }
    }
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

#[cfg(not(windows))]
fn worker(app: AppHandle, rx: Receiver<Cmd>) {
    for _ in rx {
        let _ = app.emit_to("main", "prompter://voice-error", "Voice follow needs Windows.".to_string());
    }
}

/// Turns Windows' error into something actionable.
fn friendly(raw: &str) -> String {
    let r = raw.to_ascii_lowercase();
    if r.contains("access") || r.contains("denied") || r.contains("privacy") || r.contains("0x80045509") {
        "Microphone access is off for desktop apps. Turn it on in Windows Settings → Privacy & security → Microphone.".into()
    } else if r.contains("language") || r.contains("not supported") {
        "Windows speech recognition isn't set up for your language. Add a speech pack in Windows Settings → Time & language → Speech.".into()
    } else {
        format!("Voice follow couldn't start: {raw}")
    }
}

/// Start listening for these words (or move to the next stretch of the script while running).
#[tauri::command]
pub fn speech_listen(app: AppHandle, words: Vec<String>) {
    let mut seen = std::collections::HashSet::new();
    let words: Vec<String> = words.into_iter().map(|w| w.trim().to_string()).filter(|w| !w.is_empty() && seen.insert(w.clone())).take(400).collect();
    if words.is_empty() {
        return;
    }
    let _ = sender(&app).send(Cmd::Listen(words));
}

#[tauri::command]
pub fn speech_stop(app: AppHandle) {
    let _ = sender(&app).send(Cmd::Stop);
}
