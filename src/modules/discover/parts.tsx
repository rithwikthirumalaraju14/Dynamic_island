/** Small pieces every Discover screen uses: covers, song rows, the like button, the "…" sheet. */
import { AnimatePresence, motion } from "motion/react";
import { Check, Heart, ListEnd, ListStart, MoreHorizontal, Music2, Plus } from "lucide-react";
import { useState } from "react";
import { cx } from "../../lib/util";
import { sharpArt } from "../../music/sources/ytm";
import type { Track } from "../../music/types";
import { create } from "zustand";
import { addToPlaylist, addToQueue, createPlaylist, deletePlaylist, isLiked, openPlaylist, openSheet, playNext, renamePlaylist, saveAsPlaylist, toggleLike, useMusic } from "../../state/music";
import { toast } from "../../state/toast";

export const len = (s: number) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
export const who = (t: Track) => t.artists.map((a) => a.name).join(", ") || "Unknown artist";
export const iconBtn = "grid place-items-center rounded-full text-ink-2 transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-40";

/** The big cover if YouTube has one, else the small one it gave (some won't upscale). */
export function SharpImg({ src, className, style, big = true }: { src: string; className?: string; style?: React.CSSProperties; big?: boolean }) {
  return (
    <img
      src={sharpArt(src, big)}
      alt=""
      draggable={false}
      loading="lazy"
      onError={(e) => {
        const img = e.currentTarget;
        if (img.src !== src) img.src = src;
      }}
      className={className}
      style={style}
    />
  );
}

export function Art({ t, size, radius = 10, className }: { t: Track | null | undefined; size: number; radius?: number; className?: string }) {
  return t?.art ? (
    // Small rows get a light picture; covers and the player get the big one.
    <SharpImg src={t.art} big={size > 80} className={cx("shrink-0 object-cover ring-1 ring-white/10", className)} style={{ width: size, height: size, borderRadius: radius }} />
  ) : (
    <div className={cx("grid shrink-0 place-items-center bg-white/8 text-ink-4", className)} style={{ width: size, height: size, borderRadius: radius }}>
      <Music2 size={size * 0.35} />
    </div>
  );
}

/** Up to four covers as one (a playlist's picture). */
export function Mosaic({ tracks, size, radius = 12 }: { tracks: Track[]; size: number; radius?: number }) {
  const arts = tracks.filter((t) => t.art).slice(0, 4);
  if (arts.length < 4) return <Art t={arts[0] ?? null} size={size} radius={radius} />;
  return (
    <div className="grid shrink-0 grid-cols-2 overflow-hidden ring-1 ring-white/10" style={{ width: size, height: size, borderRadius: radius }}>
      {arts.map((t) => (
        <SharpImg key={t.key} src={t.art!} big={size > 160} className="h-full w-full object-cover" />
      ))}
    </div>
  );
}

export function LikeButton({ t, size = 15 }: { t: Track; size?: number }) {
  const liked = useMusic((s) => isLiked(t, s.liked));
  return (
    <motion.button
      whileTap={{ scale: 0.8 }}
      onClick={(e) => (e.stopPropagation(), toggleLike(t))}
      aria-label={liked ? "Remove from Liked songs" : "Like"}
      title={liked ? "In Liked songs" : "Like: more like this, and keep it in Liked songs"}
      className={cx(iconBtn, "h-8 w-8", liked && "text-pink hover:text-pink")}
    >
      <motion.span key={String(liked)} initial={{ scale: liked ? 0.4 : 1 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 14 }}>
        <Heart size={size} fill={liked ? "currentColor" : "none"} />
      </motion.span>
    </motion.button>
  );
}

export function MoreButton({ t }: { t: Track }) {
  return (
    <button onClick={(e) => (e.stopPropagation(), openSheet(t))} aria-label="More" title="Play next, add to queue or a playlist" className={cx(iconBtn, "h-8 w-8")}>
      <MoreHorizontal size={15} />
    </button>
  );
}

export function Row({
  t,
  sub,
  onClick,
  actions,
  playing,
  lead,
}: {
  t: Track;
  sub?: React.ReactNode;
  onClick?: () => void;
  actions?: React.ReactNode;
  playing?: boolean;
  lead?: React.ReactNode;
}) {
  return (
    <div onClick={onClick} className={cx("group flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors", onClick && "cursor-pointer hover:bg-white/[0.05]", playing && "bg-white/[0.06]")}>
      {lead}
      <Art t={t} size={36} radius={8} />
      <div className="min-w-0 flex-1">
        <div className={cx("truncate text-[12px] font-medium", playing ? "text-[var(--accent-ink)]" : "text-ink")}>{t.title}</div>
        <div className="truncate text-[10.5px] text-ink-3">{sub ?? [who(t), t.year, t.duration ? len(t.duration) : ""].filter(Boolean).join(" · ")}</div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-1.5 flex items-center justify-between px-1">
      <span className="text-[13px] font-semibold text-ink">{children}</span>
      {right}
    </div>
  );
}

/** A small on/off switch. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cx("relative h-[18px] w-8 shrink-0 rounded-full transition-colors", on ? "bg-[var(--accent)]" : "bg-white/15")}>
      <motion.span layout transition={{ type: "spring", stiffness: 700, damping: 35 }} className={cx("absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow", on ? "right-[2px]" : "left-[2px]")} />
    </button>
  );
}

/** The "…" sheet: play next, add to the queue, or to a playlist (or a new one). */
export function SongSheet() {
  const t = useMusic((s) => s.sheetFor);
  const playlists = useMusic((s) => s.playlists);
  const close = () => openSheet(null);
  const done = (msg: string) => (toast(msg, undefined, "good"), close());
  return (
    <AnimatePresence>
      {t && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={close} className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 backdrop-blur-[2px]">
          <motion.div
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            transition={{ type: "spring", stiffness: 520, damping: 40 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), close())}
            className="flex max-h-[92%] w-[360px] flex-col rounded-t-2xl bg-[#16161b] p-2 pb-3 ring-1 ring-white/10"
          >
            <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-white/15" />
            <div className="flex items-center gap-2.5 px-2 pb-2">
              <Art t={t} size={40} radius={9} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-semibold text-ink">{t.title}</div>
                <div className="truncate text-[10.5px] text-ink-3">{who(t)}</div>
              </div>
              <LikeButton t={t} />
            </div>
            <SheetItem icon={<ListStart size={15} />} onClick={() => (playNext(t), done("Plays next"))}>
              Play next
            </SheetItem>
            <SheetItem icon={<ListEnd size={15} />} onClick={() => (addToQueue(t), done("Added to the queue"))}>
              Add to queue
            </SheetItem>
            <div className="mx-2 my-1.5 h-px bg-white/[0.07]" />
            <div className="px-2 pb-1 text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase">Add to playlist</div>
            <div className="min-h-0 overflow-y-auto [scrollbar-width:thin]">
              <SheetItem icon={<Plus size={15} />} onClick={() => (close(), openDialog({ kind: "create", first: t }))}>
                New playlist
              </SheetItem>
              {playlists.map((p) => {
                const has = p.tracks.some((x) => x.key === t.key);
                return (
                  <SheetItem key={p.id} icon={<Mosaic tracks={p.tracks} size={22} radius={5} />} onClick={() => (has ? done(`Already in ${p.name}`) : (addToPlaylist(p.id, t), done(`Added to ${p.name}`)))}>
                    <span className="flex-1 truncate">{p.name}</span>
                    {has ? <Check size={13} className="text-[var(--accent)]" /> : <span className="text-[10.5px] text-ink-4">{p.tracks.length}</span>}
                  </SheetItem>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SheetItem({ icon, children, onClick }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-[12.5px] text-ink-2 hover:bg-white/[0.06] hover:text-ink">
      <span className="grid w-[22px] shrink-0 place-items-center text-ink-3">{icon}</span>
      {children}
    </button>
  );
}

// ─── Dialogs: name a playlist, rename one, confirm a delete ─────────────

type Dialog = { kind: "create"; first?: Track } | { kind: "save" } | { kind: "rename"; id: string; name: string } | { kind: "delete"; id: string; name: string; count: number };
export const useDialog = create<{ d: Dialog | null }>(() => ({ d: null }));
export const openDialog = (d: Dialog | null) => useDialog.setState({ d });

export function Dialogs() {
  const d = useDialog((s) => s.d);
  const [name, setName] = useState("");
  const close = () => openDialog(null);
  // A fresh name box each time one opens.
  const key = d ? `${d.kind}:${"id" in d ? d.id : ""}` : "";
  const [lastKey, setLastKey] = useState("");
  if (key !== lastKey) {
    setLastKey(key);
    setName(d?.kind === "rename" ? d.name : d?.kind === "save" ? `Mix · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "");
  }
  const submit = () => {
    if (!d) return;
    if (d.kind === "create") {
      const id = createPlaylist(name || "My playlist", d.first);
      toast(d.first ? `Added to ${name || "My playlist"}` : `Made ${name || "My playlist"}`, { label: "Open", run: () => openPlaylist(id) }, "good");
    } else if (d.kind === "save") {
      const id = saveAsPlaylist(name || "My mix");
      if (id) toast(`Saved as ${name || "My mix"}`, { label: "Open", run: () => openPlaylist(id) }, "good");
    } else if (d.kind === "rename") renamePlaylist(d.id, name);
    else if (d.kind === "delete") {
      const undo = deletePlaylist(d.id);
      toast(`Deleted ${d.name}`, { label: "Undo", run: undo });
    }
    close();
  };
  const title = d?.kind === "create" ? "New playlist" : d?.kind === "save" ? "Save as a playlist" : d?.kind === "rename" ? "Rename playlist" : d?.kind === "delete" ? `Delete ${d.name}?` : "";
  return (
    <AnimatePresence>
      {d && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={close} className="absolute inset-0 z-40 grid place-items-center bg-black/60 backdrop-blur-[2px]">
          <motion.form
            initial={{ scale: 0.95, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 560, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), close())}
            onSubmit={(e) => (e.preventDefault(), submit())}
            className="w-[320px] rounded-2xl bg-[#16161b] p-4 ring-1 ring-white/10"
          >
            <div className="text-[14px] font-semibold text-ink">{title}</div>
            {d.kind === "delete" ? (
              <div className="mt-1 text-[11.5px] leading-relaxed text-ink-3">{d.count ? `Its ${d.count} song${d.count === 1 ? "" : "s"} stay in Liked songs and your other playlists.` : "It's empty."} You can undo this for a few seconds.</div>
            ) : (
              <>
                {d.kind === "save" && <div className="mt-1 text-[11.5px] text-ink-3">What you played this time, what's on, and what's queued.</div>}
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} placeholder="Playlist name" className="mt-3 h-9 w-full rounded-xl bg-white/[0.07] px-3 text-[12.5px] text-ink outline-none ring-1 ring-white/10 placeholder:text-ink-4 focus:ring-white/25" />
              </>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={close} className="h-8 rounded-full px-3.5 text-[12px] font-medium text-ink-2 hover:bg-white/8">
                Cancel
              </button>
              <button type="submit" className={cx("h-8 rounded-full px-4 text-[12px] font-semibold", d.kind === "delete" ? "bg-bad text-white hover:brightness-110" : "bg-ink text-black hover:bg-white")}>
                {d.kind === "delete" ? "Delete" : d.kind === "rename" ? "Save" : "Create"}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
