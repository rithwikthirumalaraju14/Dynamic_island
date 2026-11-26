//! Drag plain text out of the island (a clipboard clip into a chat box, an editor, a browser),
//! the way dragging selected text from any app works: an OLE drag with CF_UNICODETEXT.
use tauri::AppHandle;

#[cfg(windows)]
mod imp {
    use std::mem::ManuallyDrop;
    use windows::Win32::Foundation::{DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, S_OK};
    use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, STGMEDIUM, STGMEDIUM_0, TYMED_HGLOBAL};
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    use windows::Win32::System::Ole::{DoDragDrop, IDropSource, IDropSource_Impl, OleInitialize, CF_UNICODETEXT, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_MOVE, DROPEFFECT_NONE};
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
    use windows::Win32::UI::Shell::SHCreateDataObject;
    use windows_core::{implement, BOOL, HRESULT};

    #[implement(IDropSource)]
    struct Source;

    impl IDropSource_Impl for Source_Impl {
        fn QueryContinueDrag(&self, escape: BOOL, keys: MODIFIERKEYS_FLAGS) -> HRESULT {
            if escape.as_bool() {
                DRAGDROP_S_CANCEL
            } else if keys.0 & MK_LBUTTON.0 == 0 {
                DRAGDROP_S_DROP
            } else {
                S_OK
            }
        }
        fn GiveFeedback(&self, _effect: DROPEFFECT) -> HRESULT {
            DRAGDROP_S_USEDEFAULTCURSORS
        }
    }

    /// Runs the drag (blocks until it's dropped or cancelled). Must be on the UI thread. True only
    /// when an app actually took the text (a drop it refused counts as not dropped).
    pub fn drag_text(text: &str) -> windows_core::Result<bool> {
        unsafe {
            let _ = OleInitialize(None);
            let data: IDataObject = SHCreateDataObject(None, None, None)?;
            let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
            let mem = GlobalAlloc(GMEM_MOVEABLE, wide.len() * 2)?;
            let ptr = GlobalLock(mem) as *mut u16;
            std::ptr::copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
            let _ = GlobalUnlock(mem);
            let format = FORMATETC { cfFormat: CF_UNICODETEXT.0, ptd: std::ptr::null_mut(), dwAspect: DVASPECT_CONTENT.0, lindex: -1, tymed: TYMED_HGLOBAL.0 as u32 };
            let medium = STGMEDIUM { tymed: TYMED_HGLOBAL.0 as u32, u: STGMEDIUM_0 { hGlobal: mem }, pUnkForRelease: ManuallyDrop::new(None) };
            data.SetData(&format, &medium, true)?;
            let source: IDropSource = Source.into();
            let mut effect = DROPEFFECT::default();
            // Copy or move, like dragging selected text from any app: some apps (editors, chat
            // boxes) only take a drop that may be a move. Nothing is removed from the island.
            let r = DoDragDrop(&data, &source, DROPEFFECT_COPY | DROPEFFECT_MOVE, &mut effect);
            Ok(r == DRAGDROP_S_DROP && effect != DROPEFFECT_NONE)
        }
    }
}

/// Starts a text drag from the island; resolves with whether it was dropped somewhere.
#[tauri::command(async)]
pub fn drag_text(app: AppHandle, text: String) -> bool {
    #[cfg(windows)]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        let _ = app.run_on_main_thread(move || {
            let _ = tx.send(imp::drag_text(&text).unwrap_or(false));
        });
        rx.recv().unwrap_or(false)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, text);
        false
    }
}
