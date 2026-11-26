/**
 * Bring a playlist in: a YouTube / YouTube Music playlist link (read as it is), or a pasted song
 * list from anywhere (Spotify, Apple Music, a text file), each line matched by search.
 */
import { AnimatePresence, motion } from "motion/react";
import { Link2, ListMusic, Loader2 } from "lucide-react";
import { useState } from "react";
import { create } from "zustand";
import { cx } from "../../lib/util";
import { importLink, importSongList, listIdFromLink, openPlaylist } from "../../state/music";
import { toast } from "../../state/toast";

export const useImport = create<{ open: boolean }>(() => ({ open: false }));
export const openImport = (open: boolean) => useImport.setState({ open });

export function ImportDialog() {
  const open = useImport((s) => s.open);
  const [tab, setTab] = useState<"link" | "list">("link");
  const [link, setLink] = useState("");
  const [list, setList] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    if (busy) return;
    openImport(false);
    setError(null);
  };
  const lines = list.split(/\r?\n/).filter((l) => l.trim()).length;
  const linkOk = !!listIdFromLink(link);

  const run = async () => {
    setError(null);
    try {
      if (tab === "link") {
        setBusy("Reading the playlist…");
        const r = await importLink(link, name);
        toast(`Imported ${r.count} songs`, { label: "Open", run: () => openPlaylist(r.id) }, "good");
        openPlaylist(r.id);
      } else {
        setBusy(`Finding songs… 0 of ${lines}`);
        const r = await importSongList(list, name || "Imported", (d, t) => setBusy(`Finding songs… ${d} of ${t}`));
        toast(r.missed.length ? `Imported ${r.found} songs · ${r.missed.length} not found` : `Imported ${r.found} songs`, { label: "Open", run: () => openPlaylist(r.id) }, "good");
        openPlaylist(r.id);
      }
      setLink("");
      setList("");
      setName("");
      setBusy(null);
      openImport(false);
    } catch (e) {
      setBusy(null);
      setError(String(e).replace(/^Error:\s*/, ""));
    }
  };

  const tabBtn = (id: "link" | "list", label: string, Icon: typeof Link2) => (
    <button type="button" onClick={() => (setTab(id), setError(null))} className={cx("flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full text-[11.5px] font-semibold transition-colors", tab === id ? "bg-white/12 text-ink" : "text-ink-3 hover:text-ink-2")}>
      <Icon size={13} /> {label}
    </button>
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={close} className="absolute inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-[2px]">
          <motion.form
            initial={{ scale: 0.95, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 560, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), close())}
            onSubmit={(e) => (e.preventDefault(), void run())}
            className="w-[400px] rounded-2xl bg-[#16161b] p-4 ring-1 ring-white/10"
          >
            <div className="text-[14px] font-semibold text-ink">Import a playlist</div>
            <div className="mt-3 flex gap-1 rounded-full bg-white/[0.05] p-0.5">
              {tabBtn("link", "Playlist link", Link2)}
              {tabBtn("list", "Paste a song list", ListMusic)}
            </div>
            {tab === "link" ? (
              <>
                <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://music.youtube.com/playlist?list=…" className="mt-3 h-9 w-full rounded-xl bg-white/[0.07] px-3 text-[12px] text-ink outline-none ring-1 ring-white/10 placeholder:text-ink-4 focus:ring-white/25" />
                <div className="mt-1.5 text-[10.5px] text-ink-4">{link && !linkOk ? "That doesn't look like a playlist link." : "A public YouTube or YouTube Music playlist."}</div>
              </>
            ) : (
              <>
                <textarea
                  autoFocus
                  value={list}
                  onChange={(e) => setList(e.target.value)}
                  rows={6}
                  placeholder={"One song per line, e.g.\nThe Weeknd - Blinding Lights\nKesariya by Arijit Singh"}
                  className="mt-3 w-full resize-none rounded-xl bg-white/[0.07] px-3 py-2 text-[12px] leading-relaxed text-ink outline-none ring-1 ring-white/10 [scrollbar-width:thin] placeholder:text-ink-4 focus:ring-white/25"
                />
                <div className="mt-1 text-[10.5px] text-ink-4">From Spotify, Apple Music or anywhere: copy the song names and paste them here. {lines ? `${lines} song${lines === 1 ? "" : "s"}.` : ""}</div>
              </>
            )}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tab === "link" ? "Name (optional: keeps the playlist's own)" : "Playlist name"} className="mt-3 h-8 w-full rounded-xl bg-white/[0.05] px-3 text-[12px] text-ink outline-none ring-1 ring-white/[0.08] placeholder:text-ink-4 focus:ring-white/25" />
            {error && <div className="mt-2 text-[11px] text-bad">{error}</div>}
            <div className="mt-4 flex items-center justify-end gap-2">
              {busy && (
                <span className="mr-auto flex items-center gap-1.5 text-[11px] text-ink-3">
                  <Loader2 size={12} className="animate-spin" /> {busy}
                </span>
              )}
              <button type="button" disabled={!!busy} onClick={close} className="h-8 rounded-full px-3.5 text-[12px] font-medium text-ink-2 hover:bg-white/8 disabled:opacity-40">
                Cancel
              </button>
              <button type="submit" disabled={!!busy || (tab === "link" ? !linkOk : !lines)} className="h-8 rounded-full bg-ink px-4 text-[12px] font-semibold text-black hover:bg-white disabled:opacity-40">
                Import
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
