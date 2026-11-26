//! Diagnostic: set up Windows speech recognition the way the teleprompter does and print
//! exactly what happens (compile status / errors). `cargo run --example speechtest`
#[cfg(windows)]
fn main() {
    use windows::Media::SpeechRecognition::*;
    use windows::Storage::StorageFile;
    use windows_core::HSTRING;
    let r = match SpeechRecognizer::new() { Ok(r) => r, Err(e) => { println!("new: ERR {e:?}"); return; } };
    let lang = r.CurrentLanguage().and_then(|l| l.LanguageTag()).map(|t| t.to_string());
    println!("recognizer language: {lang:?}");
    let words = ["hi", "this", "is", "your", "teleprompter", "it", "sits", "right", "under", "camera"];
    let items: String = words.iter().map(|w| format!("<item>{w}</item>")).collect();
    for (label, garbage) in [("with GARBAGE", true), ("without GARBAGE", false)] {
        let g = if garbage { r#"<item weight="0.15"><ruleref special="GARBAGE"/></item>"# } else { "" };
        let xml = format!(r#"<?xml version="1.0" encoding="UTF-8"?><grammar version="1.0" xml:lang="{}" root="script" xmlns="http://www.w3.org/2001/06/grammar"><rule id="script" scope="public"><item repeat="1-"><one-of>{items}{g}</one-of></item></rule></grammar>"#, lang.clone().unwrap_or("en-US".into()));
        let path = std::env::temp_dir().join(format!("speechtest-{garbage}.grxml"));
        std::fs::write(&path, xml).unwrap();
        let res = (|| -> windows_core::Result<String> {
            let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_os_str()))?.get()?;
            let c = SpeechRecognitionGrammarFileConstraint::Create(&file)?;
            let cs = r.Constraints()?;
            cs.Clear()?;
            cs.Append(&c)?;
            let comp = r.CompileConstraintsAsync()?.get()?;
            Ok(format!("{:?}", comp.Status()?))
        })();
        println!("grammar {label}: {res:?}");
    }
    // The list constraint that worked before, for comparison.
    let res = (|| -> windows_core::Result<String> {
        let list: windows_collections::IIterable<HSTRING> = vec![HSTRING::from("hi this is your teleprompter")].into();
        let c = SpeechRecognitionListConstraint::Create(&list)?;
        let cs = r.Constraints()?;
        cs.Clear()?;
        cs.Append(&c)?;
        Ok(format!("{:?}", r.CompileConstraintsAsync()?.get()?.Status()?))
    })();
    println!("list constraint: {res:?}");
    let s = r.ContinuousRecognitionSession().and_then(|s| s.StartAsync()?.get());
    println!("start session (mic): {s:?}");
    if let Ok(sess) = r.ContinuousRecognitionSession() { let _ = sess.StopAsync().and_then(|a| a.get()); }
}
#[cfg(not(windows))]
fn main() {}
