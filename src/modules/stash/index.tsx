import { ClipThumb } from "../../ui/ClipThumb";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle, Archive, Check, ClipboardList, Code2, Copy, ExternalLink, File, FileArchive, FileAudio, FileCode2, FileImage, FileSpreadsheet,
  FileText, FileVideo, Folder, FolderOpen, FolderPlus, Hash, Link2, Mail, MoreHorizontal, Palette, Phone, Pin, PinOff, Plus, RefreshCw, Search,
  Trash2, Type, X, FileText as DocIcon,
  FileDown,
  FilePlus2,
  ChevronRight, Folders, FolderTree,
  ScrollText, ListChecks, LayoutGrid, List,
  Image as ImageIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, isTauri, type LinkMeta } from "../../lib/bridge";
import { bus } from "../../lib/bus";
import type { ClipType } from "../../lib/clipType";
import { play } from "../../lib/sound";
import { cx, formatBytes, fuzzyScore, hostOf, timeAgo } from "../../lib/util";
import { dragFile, fileDragProps, linkFile } from "../../lib/fileDrag";
import { useIsland } from "../../state/island";
import { scriptFromDoc } from "../../state/teleprompter";
import { useSettings } from "../../state/settings";
import { collectionInWorkspace, itemSearchText, itemTitle, stashInWorkspace, useStash, type ClipItem, type FileItem, type LinkItem, type NoteItem, type StashItem } from "../../state/stash";
import { ALL, useCurrentWorkspace, useWorkspaces } from "../../state/workspaces";
import { DOC_TEMPLATES } from "../../lib/docTemplates";
import { docStats, plainPreview } from "../../lib/markdown";
import { DocEditor } from "./DocEditor";
import { WorkspaceDot } from "../../ui/workspaces";
import { InlineIcon } from "../../ui/icons";
import { toast } from "../../state/toast";
import { Chip, Empty, HScroll, IconButton, Menu, Popover, bouncy, spring } from "../../ui/primitives";
import type { IslandModule } from "../types";

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico"]);

function fileVisual(ext: string, isDir: boolean) {
  if (isDir) return { Icon: Folder, color: "#ffc94a" };
  if (IMAGE_EXT.has(ext)) return { Icon: FileImage, color: "#ff8fb8" };
  if (["mp4", "mov", "mkv", "avi", "webm"].includes(ext)) return { Icon: FileVideo, color: "#b18cff" };
  if (["mp3", "wav", "flac", "m4a", "ogg"].includes(ext)) return { Icon: FileAudio, color: "#3fe0b0" };
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { Icon: FileArchive, color: "#ff9f6e" };
  if (["xlsx", "xls", "csv", "numbers"].includes(ext)) return { Icon: FileSpreadsheet, color: "#4ade80" };
  if (["js", "ts", "tsx", "jsx", "rs", "py", "go", "java", "c", "cpp", "cs", "json", "html", "css", "md", "yml", "yaml", "toml", "sh", "ps1"].includes(ext))
    return { Icon: FileCode2, color: "#4fb4ff" };
  if (["pdf", "doc", "docx", "txt", "rtf", "pages", "ppt", "pptx", "key"].includes(ext)) return { Icon: FileText, color: "#ff6b7d" };
  return { Icon: File, color: "rgb(255 255 255 / 0.55)" };
}

const CLIP_ICON: Record<ClipType, typeof Type> = {
  text: Type, url: Link2, email: Mail, color: Palette, code: Code2, number: Hash, path: FolderOpen, phone: Phone, json: Code2, image: ImageIcon,
};

/** Images: image files you stashed and pictures you copied. */
const isImage = (i: StashItem) => (i.kind === "clip" && i.clip.type === "image") || (i.kind === "file" && IMAGE_EXT.has(i.file.ext));
const imageSrc = (i: StashItem) => (i.kind === "clip" && i.clip.image ? convertFileSrc(i.clip.image.path) : i.kind === "file" ? convertFileSrc(i.file.path) : "");

/** Clipboard history, by what was copied. */
type ClipKind = "all" | "text" | "link" | "image" | "code" | "color";
const CLIP_KINDS: { id: ClipKind; label: string; icon: React.ReactNode; match: (t: ClipType) => boolean }[] = [
  { id: "all", label: "All", icon: null, match: () => true },
  { id: "text", label: "Text", icon: <Type size={11} />, match: (t) => t === "text" || t === "email" || t === "number" || t === "phone" || t === "path" },
  { id: "link", label: "Links", icon: <Link2 size={11} />, match: (t) => t === "url" },
  { id: "image", label: "Images", icon: <ImageIcon size={11} />, match: (t) => t === "image" },
  { id: "code", label: "Code", icon: <Code2 size={11} />, match: (t) => t === "code" || t === "json" },
  { id: "color", label: "Colours", icon: <Palette size={11} />, match: (t) => t === "color" },
];

async function copy(text: string, id?: string) {
  try {
    if (isTauri) await writeText(text);
    else await navigator.clipboard.writeText(text);
    if (id) useStash.getState().touch(id);
    bus.emit("clip:copied", { text });
    play("tick");
    return true;
  } catch {
    toast("Couldn't copy to clipboard", undefined, "bad");
    return false;
  }
}

function ItemMenu({ item }: { item: StashItem }) {
  const { togglePin, remove, restore, moveTo, collections, addNote, refreshLink, moveToWorkspace } = useStash();
  const workspaces = useWorkspaces((s) => s.workspaces);
  return (
    <Menu
      trigger={(open) => (
        <IconButton label="More" size="sm" onClick={(e) => (e.stopPropagation(), open())}>
          <MoreHorizontal size={14} />
        </IconButton>
      )}
      items={[
        { label: item.pinned ? "Unpin" : "Pin to top", icon: item.pinned ? <PinOff size={13} /> : <Pin size={13} />, onSelect: () => togglePin(item.id) },
        item.kind === "file" && { label: "Show in Explorer", icon: <FolderOpen size={13} />, onSelect: () => void api.revealPath(item.file.path) },
        item.kind === "file" && { label: "Copy path", icon: <Copy size={13} />, onSelect: () => void copy(item.file.path) },
        item.kind === "link" && { label: "Copy link", icon: <Copy size={13} />, onSelect: () => void copy(item.link.url) },
        item.kind === "link" && { label: "Refresh preview", icon: <RefreshCw size={13} />, onSelect: () => void refreshLink(item.id) },
        item.kind === "clip" && { label: "Save as doc", icon: <DocIcon size={13} />, onSelect: () => (addNote(item.clip.text), toast("Saved as doc")) },
        item.kind === "note" && { label: "Use as teleprompter", icon: <ScrollText size={13} />, onSelect: () => scriptFromDoc(item.id, itemTitle(item), item.note.text) },
        { header: "Move to folder" },
        ...workspaces.map((w) => ({
          label: w.name,
          icon: <InlineIcon name={w.icon} color={w.color} />,
          hint: item.workspaceId === w.id ? <Check size={12} /> : undefined,
          onSelect: () => (moveToWorkspace(item.id, w.id), toast(`Moved to ${w.name}`)),
        })),
        { header: "Subfolder" },
        ...collections.filter((c) => collectionInWorkspace(c, item.workspaceId ?? ALL)).map((c) => ({
          label: c.name,
          icon: <InlineIcon name={c.icon} color={c.color} />,
          hint: item.collectionId === c.id ? <Check size={12} /> : undefined,
          onSelect: () => moveTo(item.id, item.collectionId === c.id ? null : c.id),
        })),
        "sep",
        {
          label: "Delete",
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () => {
            const it = remove(item.id);
            if (it) toast(`Removed “${itemTitle(it).slice(0, 26)}”`, { label: "Undo", run: () => restore(it) });
          },
        },
      ]}
    />
  );
}

/**
 * Drag a row out of the island into another app (a chat box, an email, a browser bar).
 * The island stays open while you drag, and ignores the drag if you drop it back on itself.
 */
function dragOutProps(data?: { text: string; uri?: string }) {
  if (!data) return {};
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "copy";
      e.dataTransfer.setData("text/plain", data.text);
      if (data.uri) e.dataTransfer.setData("text/uri-list", data.uri);
      const s = useIsland.getState();
      if (!s.outgoingDrag) s.hold(1);
      s.set({ outgoingDrag: true });
    },
    onDragEnd: () => {
      const s = useIsland.getState();
      if (s.outgoingDrag) s.hold(-1);
      s.set({ outgoingDrag: false, dragging: false });
    },
  };
}

function Row({ item, onClick, icon, title, subtitle, aside, dragData, filePath }: { item: StashItem; onClick: () => void; icon: React.ReactNode; title: React.ReactNode; subtitle?: React.ReactNode; aside?: React.ReactNode; dragData?: { text: string; uri?: string }; filePath?: string | (() => Promise<string>) }) {
  const collection = useStash((s) => s.collections.find((c) => c.id === item.collectionId));
  const showWs = useWorkspaces((s) => s.current === ALL);
  const ws = useWorkspaces((s) => s.workspaces.find((w) => w.id === item.workspaceId) ?? null);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={spring}
      onClick={onClick}
      whileTap={{ scale: 0.99 }}
      {...fileDragProps(filePath)}
      title={filePath ? "Click to open · drag it anywhere" : undefined}
      className="clickable group flex items-center rounded-xl px-2 py-1.5 transition-colors hover:bg-white/[0.06] active:bg-white/[0.09]"
    >
      <div {...dragOutProps(dragData)} title={dragData ? "Click to copy · drag into any app" : undefined} className="flex min-w-0 flex-1 items-center gap-3">
      <div className="relative shrink-0">
        {icon}
        {item.pinned && (
          <span className="absolute -top-1 -right-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-ink text-black">
            <Pin size={8} strokeWidth={3} />
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium text-ink">{title}</div>
        <div className="flex items-center gap-1.5 truncate text-[10.5px] text-ink-3">
          {showWs && ws && <WorkspaceDot ws={ws} size={14} />}
          {collection && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-[1px]" style={{ background: `color-mix(in oklab, ${collection.color} 18%, transparent)`, color: collection.color }}>
              <InlineIcon name={collection.icon} size={10} />
              {collection.name}
            </span>
          )}
          <span className="truncate">{subtitle}</span>
        </div>
      </div>
      {aside}
      </div>
      <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
        <IconButton
          label={item.pinned ? "Unpin" : "Pin"}
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            useStash.getState().togglePin(item.id);
          }}
        >
          {item.pinned ? <PinOff size={13} /> : <Pin size={13} />}
        </IconButton>
        <ItemMenu item={item} />
      </div>
    </motion.div>
  );
}

function FileRow({ item }: { item: FileItem }) {
  const { file } = item;
  const { Icon, color } = fileVisual(file.ext, file.isDir);
  const img = IMAGE_EXT.has(file.ext) && file.exists && isTauri;
  const folder = file.path.split(/[\\/]/).slice(-2, -1)[0] ?? "";
  return (
    <Row
      item={item}
      onClick={() => {
        if (!file.exists) return toast("File not found — it may have moved", undefined, "bad");
        useStash.getState().touch(item.id);
        void api.openPath(file.path);
      }}
      filePath={file.exists ? file.path : undefined}
      icon={
        img ? (
          <img src={convertFileSrc(file.path)} draggable={false} className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/10" />
        ) : (
          <div className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}>
            <Icon size={17} />
          </div>
        )
      }
      title={file.name}
      subtitle={
        file.exists ? (
          <>
            {file.isDir ? "Folder" : `${file.ext.toUpperCase() || "File"} · ${formatBytes(file.size)}`} · {folder}
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-warn">
            <AlertTriangle size={10} /> Missing — {file.path}
          </span>
        )
      }
    />
  );
}

function Favicon({ src, size = 36 }: { src?: string; size?: number }) {
  const [ok, setOk] = useState(true);
  return (
    <div className="grid place-items-center overflow-hidden rounded-xl bg-white/90" style={{ width: size, height: size }}>
      {src && ok ? <img src={src} onError={() => setOk(false)} draggable={false} className="h-5 w-5 object-contain" /> : <Link2 size={16} className="text-[#333]" />}
    </div>
  );
}

function LinkRow({ item }: { item: LinkItem }) {
  const { link } = item;
  const m = link.meta;
  const previews = useSettings((s) => s.linkPreviews);
  return (
    <Row
      item={item}
      filePath={linkFile(link.url, link.meta?.title)}
      onClick={() => {
        useStash.getState().touch(item.id);
        void api.openUrl(link.url);
      }}
      icon={previews ? <Favicon src={m?.favicon} /> : <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#4fb4ff]/16 text-[#4fb4ff]"><Link2 size={16} /></div>}
      title={link.status === "loading" && !m?.title ? <span className="skeleton inline-block h-3 w-40 rounded" /> : m?.title || hostOf(link.url)}
      subtitle={
        <>
          {m?.siteName || hostOf(link.url)}
          {m?.description ? ` · ${m.description}` : ""}
        </>
      }
      aside={
        <div className="flex items-center gap-2">
          {previews && m?.image && <img src={m.image} draggable={false} onError={(e) => (e.currentTarget.style.display = "none")} className="hidden h-9 w-14 rounded-lg object-cover ring-1 ring-white/10 sm:block" />}
          <ExternalLink size={12} className="text-ink-4 opacity-0 transition group-hover:opacity-100" />
        </div>
      }
    />
  );
}

function ClipRow({ item }: { item: ClipItem }) {
  const { clip } = item;
  const [copied, setCopied] = useState(false);
  if (clip.image) return <ImageClipRow item={item} />;
  const Icon = CLIP_ICON[clip.type];
  const preview = clip.text.trim().replace(/\s+/g, " ");
  const lines = clip.text.split("\n").length;
  return (
    <Row
      item={item}
      dragData={{ text: clip.text }}
      onClick={async () => {
        if (await copy(clip.text, item.id)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }
      }}
      icon={
        clip.type === "color" ? (
          <div className="h-9 w-9 rounded-xl ring-1 ring-white/15" style={{ background: clip.text.trim() }} />
        ) : (
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-white/7 text-ink-2">
            <Icon size={16} />
          </div>
        )
      }
      title={<span className={cx(clip.type === "code" || clip.type === "json" ? "font-mono text-[11.5px]" : "")}>{preview.slice(0, 140)}</span>}
      subtitle={
        <>
          {clip.type !== "text" ? clip.type.toUpperCase() + " · " : ""}
          {lines > 1 ? `${lines} lines · ` : ""}
          {clip.text.length > 60 ? `${clip.text.length} chars · ` : ""}
          {timeAgo(item.updatedAt)}
        </>
      }
      aside={
        <AnimatePresence>
          {copied && (
            <motion.span
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              className="inline-flex items-center gap-1 rounded-full bg-good/16 px-2 py-0.5 text-[10.5px] font-semibold text-good"
            >
              <Check size={11} strokeWidth={3} /> Copied
            </motion.span>
          )}
        </AnimatePresence>
      }
    />
  );
}

async function copyImage(item: ClipItem) {
  if (!item.clip.image) return false;
  try {
    await api.clipCopyImage(item.clip.image.path);
    useStash.getState().touch(item.id);
    play("tick");
    return true;
  } catch {
    toast("Couldn't copy that image", undefined, "bad");
    return false;
  }
}

function ImageClipRow({ item }: { item: ClipItem }) {
  const [copied, setCopied] = useState(false);
  const img = item.clip.image!;
  return (
    <Row
      item={item}
      onClick={async () => {
        if (await copyImage(item)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }
      }}
      icon={<ClipThumb path={img.path} className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/10" />}
      title={`Image · ${img.w}×${img.h}`}
      subtitle={<>{copied ? <span className="text-good">Copied</span> : "Click to copy"} · {timeAgo(item.updatedAt)}</>}
    />
  );
}

/** A grid of thumbnails for images (copied pictures and image files). */
function ImageGrid({ items, max }: { items: StashItem[]; max?: number }) {
  const list = max ? items.slice(0, max) : items;
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {list.map((i) => (
        <motion.div
          key={i.id}
          layout="position"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={spring}
          className="group/img relative aspect-square overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/[0.06]"
        >
          <button
            {...fileDragProps(i.kind === "clip" ? i.clip.image?.path : i.kind === "file" && i.file.exists ? i.file.path : undefined)}
            onClick={async () => {
              if (i.kind === "clip") {
                if (await copyImage(i)) {
                  setCopied(i.id);
                  setTimeout(() => setCopied(null), 1100);
                }
              } else if (i.kind === "file") {
                useStash.getState().touch(i.id);
                void api.openPath(i.file.path);
              }
            }}
            title={i.kind === "clip" ? "Click to copy · drag into any app" : "Click to open · drag into any app"}
            className="block h-full w-full"
          >
            <img src={imageSrc(i)} draggable={false} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover/img:scale-105" />
          </button>
          <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-3 pb-1 text-[9.5px] text-white/85 opacity-0 transition-opacity group-hover/img:opacity-100">
            {i.kind === "clip" && i.clip.image ? `${i.clip.image.w}×${i.clip.image.h}` : i.kind === "file" ? i.file.name : ""}
          </span>
          <span className="absolute top-1 right-1 opacity-0 transition-opacity group-hover/img:opacity-100">
            <ItemMenu item={i} />
          </span>
          {i.pinned && <Pin size={10} className="absolute top-1.5 left-1.5 text-white drop-shadow" />}
          <AnimatePresence>
            {copied === i.id && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 grid place-items-center bg-black/55 text-[11px] font-semibold text-good">
                <Check size={16} strokeWidth={3} />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.div>
      ))}
    </div>
  );
}

/** A doc's icon: its colour as a soft squircle, a checklist or page glyph inside. */
function DocThumb({ color, tasks }: { color: string; tasks: number }) {
  const I = tasks > 0 ? ListChecks : FileText;
  return (
    <span
      className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px]"
      style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${color} 30%, transparent), color-mix(in oklab, ${color} 12%, transparent))`, color, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 28%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.08)` }}
    >
      <I size={16} strokeWidth={2} />
    </span>
  );
}

function DocCard({ item, onOpen }: { item: NoteItem; onOpen: (id: string) => void }) {
  const c = item.note.color;
  const st = docStats(item.note.text);
  const showWs = useWorkspaces((s) => s.current === ALL);
  const ws = useWorkspaces((s) => s.workspaces.find((w) => w.id === item.workspaceId) ?? null);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, x: 20, transition: { duration: 0.15 } }}
      transition={spring}
      {...fileDragProps(dragFile(`${item.note.title || "Untitled doc"}.md`, item.note.text))}
      title="Click to open · drag it anywhere as a .md file"
      className="clickable group relative flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.06]"
      onClick={() => onOpen(item.id)}
    >
      <motion.div whileHover={{ rotate: -4, y: -1 }} transition={bouncy}>
        <DocThumb color={c} tasks={st.tasks} />
      </motion.div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold text-ink">{item.note.title || plainPreview(item.note.text, 60) || "Untitled doc"}</span>
          {item.pinned && <Pin size={10} className="shrink-0 text-[var(--accent-ink)]" />}
        </div>
        {(() => {
          // Untitled docs show their first line as the title, so preview what comes after it.
          const sub = item.note.title ? plainPreview(item.note.text) || "Empty doc" : plainPreview(item.note.text.split("\n").slice(1).join("\n"));
          return sub ? <div className="truncate text-[11px] text-ink-3">{sub}</div> : null;
        })()}
        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-ink-4">
          {showWs && ws && (
            <span className="flex items-center gap-1">
              <WorkspaceDot ws={ws} size={12} />
              {ws.name}
            </span>
          )}
          <span>{st.words} words</span>
          {st.tasks > 0 && (
            <span className="inline-flex items-center gap-1">
              <Check size={10} /> {st.done}/{st.tasks}
            </span>
          )}
          <span>{timeAgo(item.updatedAt)}</span>
        </div>
      </div>
      <div className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
        <IconButton label="Copy text" size="sm" onClick={() => void copy(item.note.text, item.id)}>
          <Copy size={12} />
        </IconButton>
        <ItemMenu item={item} />
      </div>
    </motion.div>
  );
}

function StashItemView({ item, onOpenDoc }: { item: StashItem; onOpenDoc: (id: string) => void }) {
  switch (item.kind) {
    case "file": return <FileRow item={item} />;
    case "link": return <LinkRow item={item} />;
    case "clip": return <ClipRow item={item} />;
    case "note": return <DocCard item={item} onOpen={onOpenDoc} />;
  }
}

/** Native file/folder picker → stash (paths only; files stay where they are). */
async function pickAndStash(directory: boolean) {
  if (!isTauri) return;
  const picked = await openDialog({ multiple: true, directory, title: directory ? "Add a folder to your Library" : "Add files to your Library" });
  const paths = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
  if (!paths.length) return;
  const n = await useStash.getState().addFiles(paths);
  play(n ? "success" : "tick");
  toast(n ? `Added ${n} ${directory ? "folder" : "file"}${n > 1 ? "s" : ""}` : "Already in your Library");
}

export type StashMode = "saved" | "docs" | "clipboard";

/** Search that opens in place: an icon until you need it (Ctrl+F opens it too). */
function SearchToggle({ query, setQuery, placeholder }: { query: string; setQuery: (q: string) => void; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const show = open || !!query;
  return (
    <>
      <AnimatePresence initial={false} mode="popLayout">
        {show ? (
          <motion.div key="field" initial={{ width: 28, opacity: 0 }} animate={{ width: 190, opacity: 1 }} exit={{ width: 28, opacity: 0 }} transition={spring} className="flex h-7 items-center gap-1.5 overflow-hidden rounded-full bg-white/[0.07] pr-1 pl-2.5 ring-1 ring-white/[0.06] focus-within:ring-[var(--accent)]/45">
            <Search size={12} className="shrink-0 text-ink-3" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={() => !query && setOpen(false)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setQuery("");
                  setOpen(false);
                }
              }}
              placeholder={placeholder}
              className="h-full min-w-0 flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-ink-4"
            />
            {query && (
              <button onClick={() => (setQuery(""), setOpen(false))} className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink" aria-label="Clear search">
                <X size={11} />
              </button>
            )}
          </motion.div>
        ) : (
          <motion.span key="icon" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <IconButton label="Search (Ctrl+F)" size="sm" onClick={() => setOpen(true)}>
              <Search size={14} />
            </IconButton>
          </motion.span>
        )}
      </AnimatePresence>
      <SearchHotkey onOpen={() => setOpen(true)} />
    </>
  );
}

/** Saved's "+": paste a link or jot a note, or pick files and folders. */
function AddButton() {
  const { addLink, addNote } = useStash();
  const [text, setText] = useState("");
  const isUrl = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(text.trim());
  return (
    <Popover
      align="right"
      width={300}
      estHeight={150}
      trigger={(toggle, open) => (
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={toggle}
          title="Add a link, note, files or a folder"
          aria-label="Add"
          className={cx("flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors", open ? "bg-white/14 text-ink" : "bg-ink text-black hover:bg-white")}
        >
          <Plus size={13} strokeWidth={2.6} /> Add
        </motion.button>
      )}
    >
      {(close) => (
        <div className="space-y-1.5 p-2">
          <div className="flex h-9 items-center gap-2 rounded-xl bg-white/[0.06] px-2.5 ring-1 ring-white/[0.06] focus-within:ring-[var(--accent)]/45">
            {isUrl ? <Link2 size={13} className="shrink-0 text-ink-3" /> : <Plus size={13} className="shrink-0 text-ink-3" />}
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && text.trim()) {
                  if (isUrl) addLink(text.trim());
                  else addNote(text.trim());
                  play("pop");
                  setText("");
                  close();
                }
              }}
              placeholder="Paste a link or type a note"
              className="h-full min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink-4"
            />
          </div>
          <div className="flex gap-1.5">
            <button onClick={() => (close(), void pickAndStash(false))} className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] text-[11.5px] text-ink-2 hover:bg-white/[0.09] hover:text-ink">
              <FilePlus2 size={13} /> Files…
            </button>
            <button onClick={() => (close(), void pickAndStash(true))} className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] text-[11.5px] text-ink-2 hover:bg-white/[0.09] hover:text-ink">
              <FolderPlus size={13} /> Folder…
            </button>
          </div>
          <div className="px-1 text-[10.5px] text-ink-4">Or drop anything onto the island.</div>
        </div>
      )}
    </Popover>
  );
}

/** Docs' "New doc", with templates one click away. */
function NewDocButton({ onNewDoc }: { onNewDoc: (template: string) => void }) {
  return (
    <span className="flex items-center">
      <motion.button whileTap={{ scale: 0.94 }} onClick={() => onNewDoc("blank")} title="New doc (Ctrl+N)" aria-label="New doc" className="flex h-7 items-center gap-1 rounded-l-full bg-ink pr-2 pl-2.5 text-[11.5px] font-semibold text-black hover:bg-white">
        <Plus size={13} strokeWidth={2.6} /> New doc
      </motion.button>
      <Menu
        trigger={(open) => (
          <button onClick={open} aria-label="New doc from a template" title="From a template" className="grid h-7 w-6 place-items-center rounded-r-full border-l border-black/20 bg-ink text-black hover:bg-white">
            <ChevronRight size={12} className="rotate-90" />
          </button>
        )}
        items={[{ header: "Start from a template" }, ...DOC_TEMPLATES.map((t) => ({ label: t.label, icon: <InlineIcon name={t.icon} />, onSelect: () => onNewDoc(t.id) }))]}
      />
    </span>
  );
}

function SearchHotkey({ onOpen }: { onOpen: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        onOpen();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onOpen]);
  return null;
}

function CollectionPicker() {
  const { collections: all, collection, setCollection, addCollection, removeCollection, items } = useStash();
  const ws = useWorkspaces((s) => s.current);
  const collections = all.filter((c) => collectionInWorkspace(c, ws));
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const current = collections.find((c) => c.id === collection);
  if (naming) {
    return (
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => setNaming(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && name.trim()) {
            setCollection(addCollection(name.trim()));
            setName("");
            setNaming(false);
          }
          if (e.key === "Escape") {
            e.stopPropagation();
            setNaming(false);
          }
        }}
        placeholder="Subfolder name"
        className="h-7 w-32 rounded-full bg-white/8 px-2.5 text-[12px] outline-none"
      />
    );
  }
  return (
    <Menu
      trigger={(open) => (
        <button
          onClick={open}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/6 px-2.5 text-[12px] font-medium text-ink-2 hover:bg-white/10"
          style={current ? { color: current.color, background: `color-mix(in oklab, ${current.color} 16%, transparent)` } : undefined}
        >
          {current ? <><InlineIcon name={current.icon} size={12} /> {current.name}</> : <><FolderTree size={12} /> Subfolders</>}
        </button>
      )}
      items={[
        { label: "Whole folder", icon: <Archive size={13} />, onSelect: () => setCollection(null) },
        "sep",
        ...collections.map((c) => ({
          label: (
            <span className="flex w-full justify-between gap-4">
              <span className="flex items-center gap-2"><InlineIcon name={c.icon} color={c.color} /> {c.name}</span>
              <span className="text-ink-4">{items.filter((i) => i.collectionId === c.id).length}</span>
            </span>
          ),
          onSelect: () => setCollection(c.id),
        })),
        "sep",
        { label: "New subfolder", icon: <FolderPlus size={13} />, onSelect: () => setNaming(true) },
        current && { label: `Delete “${current.name}”`, icon: <Trash2 size={13} />, danger: true, onSelect: () => removeCollection(current.id) },
      ]}
    />
  );
}

/** Saved: the things you chose to keep. */
/** Built-in filters, plus smart ones: `site:<host>` for sites you save often, `today`. */
type SavedFilter = "all" | "pinned" | "image" | "link" | "file" | "today" | `site:${string}`;
const SAVED_FILTERS: { id: SavedFilter; label: string; icon: React.ReactNode }[] = [
  { id: "all", label: "All", icon: null },
  { id: "pinned", label: "Pinned", icon: <Pin size={11} /> },
  { id: "image", label: "Images", icon: <ImageIcon size={11} /> },
  { id: "link", label: "Links", icon: <Link2 size={11} /> },
  { id: "file", label: "Files", icon: <File size={11} /> },
];
const savedMatch = (f: SavedFilter, i: StashItem) =>
  f === "all" ? true : f === "pinned" ? i.pinned : f === "image" ? isImage(i) : f === "today" ? i.updatedAt >= new Date().setHours(0, 0, 0, 0) : f.startsWith("site:") ? i.kind === "link" && hostOf(i.link.url) === f.slice(5) : i.kind === f && !isImage(i);

/** Which items each part of Library shows. Copied things you pinned or filed count as saved. */
const inMode = (mode: StashMode, i: StashItem) =>
  mode === "docs" ? i.kind === "note" : mode === "clipboard" ? i.kind === "clip" : i.kind === "file" || i.kind === "link" || (i.kind === "clip" && (i.pinned || !!i.collectionId || !!i.workspaceId));

/** All folders › Work › Docs — every part is clickable. */
function Breadcrumb() {
  const { workspaces, current, setCurrent } = useWorkspaces();
  const { collection, setCollection, collections } = useStash();
  const ws = workspaces.find((w) => w.id === current) ?? null;
  const sub = collections.find((c) => c.id === collection) ?? null;
  const crumb = (label: React.ReactNode, onClick: (() => void) | null, key: string) => (
    <motion.button
      key={key}
      layout="position"
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      disabled={!onClick}
      onClick={onClick ?? undefined}
      className={cx(
        "flex h-7 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-[12.5px] transition-colors",
        onClick ? "text-ink-3 hover:bg-white/6 hover:text-ink" : "font-semibold text-ink",
      )}
    >
      {label}
    </motion.button>
  );
  const sep = (k: string) => <ChevronRight key={k} size={12} className="shrink-0 text-ink-4" />;
  return (
    <div className="flex max-w-[45%] min-w-0 shrink-0 items-center gap-0.5">
      {crumb(
        <>
          <Folders size={14} /> {ws ? "" : "All folders"}
        </>,
        ws ? () => (setCurrent(ALL), setCollection(null)) : null,
        "all",
      )}
      {ws && sep("s1")}
      {ws &&
        crumb(
          <>
            <WorkspaceDot ws={ws} size={16} /> <span className="truncate">{ws.name}</span>
          </>,
          sub ? () => setCollection(null) : null,
          "ws",
        )}
      {sub && sep("s2")}
      {sub &&
        crumb(
          <>
            <InlineIcon name={sub.icon} color={sub.color} size={12} /> <span className="truncate">{sub.name}</span>
          </>,
          null,
          "sub",
        )}
    </div>
  );
}

// ───────────────────────── Clipboard: a list on the left, the selected clip in full on the right

const KIND_LABEL: Record<ClipType, string> = { text: "Text", url: "Link", email: "Email", color: "Colour", code: "Code", number: "Number", path: "Path", phone: "Phone", json: "JSON", image: "Image" };


const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

/** One copied thing as a quiet row: a preview that fits its kind, the text, where it came from. */
function ClipRow2({ item }: { item: ClipItem }) {
  const { clip } = item;
  const { togglePin, remove, restore } = useStash();
  const [copied, setCopied] = useState(false);
  const text = clip.text.trim();
  const doCopy = async () => {
    const ok = clip.image ? await copyImage(item) : await copy(clip.text, item.id);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1000);
    }
  };
  const drag = clip.image ? fileDragProps(clip.image.path) : clip.type === "url" ? fileDragProps(linkFile(text)) : fileDragProps({ text: clip.text });
  const Icon = CLIP_ICON[clip.type];
  const preview = clip.image ? (
    <ClipThumb path={clip.image.path} className="h-9 w-9 shrink-0 rounded-[10px] object-cover ring-1 ring-white/10" />
  ) : clip.type === "color" ? (
    <span className="h-9 w-9 shrink-0 rounded-[10px] ring-1 ring-white/15" style={{ background: text }} />
  ) : clip.type === "url" ? (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-white/[0.06] ring-1 ring-white/[0.06]">
      <img src={`https://www.google.com/s2/favicons?sz=64&domain=${hostOf(text)}`} className="h-4 w-4 rounded-[3px]" />
    </span>
  ) : (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-white/[0.05] text-ink-3 ring-1 ring-white/[0.06]">
      <Icon size={15} strokeWidth={1.8} />
    </span>
  );
  const title = clip.image ? `Image · ${clip.image.w}×${clip.image.h}` : clip.type === "url" ? hostOf(text) + text.replace(/^https?:\/\/[^/]+/, "").slice(0, 60) : clip.type === "color" ? text.toUpperCase() : text.replace(/\s+/g, " ").slice(0, 140);
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, x: 16, transition: { duration: 0.14 } }}
      onClick={doCopy}
      title="Click to copy · drag it anywhere"
      className="clickable group flex items-center gap-3 rounded-[14px] px-2 py-1.5 transition-colors hover:bg-white/[0.05] active:bg-white/[0.08]"
    >
      <div {...drag} className="flex min-w-0 flex-1 items-center gap-3">
        {preview}
        <div className="min-w-0 flex-1">
          <div className={cx("truncate text-[12.5px] text-ink", (clip.type === "code" || clip.type === "json") && "font-mono text-[11.5px]")}>{title}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-ink-3">
            {clip.sourceIcon && <img src={convertFileSrc(clip.sourceIcon)} onError={(e) => (e.currentTarget.style.display = "none")} draggable={false} className="h-3 w-3 rounded-[3px]" />}
            {clip.source && <span className="truncate">{clip.source}</span>}
            {clip.source && <span className="text-ink-4">·</span>}
            <span>{KIND_LABEL[clip.type]}</span>
          </div>
        </div>
      </div>
      <span className="relative flex shrink-0 items-center">
        <span className={cx("text-[10.5px] text-ink-4 transition-opacity group-hover:opacity-0", copied && "opacity-0")}>
          {item.pinned ? <Pin size={11} className="text-ink-3" /> : ago(item.updatedAt)}
        </span>
        <AnimatePresence>
          {copied && (
            <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="absolute right-0 flex items-center gap-1 text-[10.5px] font-semibold text-good">
              <Check size={12} strokeWidth={3} /> Copied
            </motion.span>
          )}
        </AnimatePresence>
        {!copied && (
          <span className="absolute right-0 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => togglePin(item.id)} title={item.pinned ? "Unpin" : "Pin (keeps it in Saved)"} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
              {item.pinned ? <PinOff size={12} /> : <Pin size={12} />}
            </button>
            <button
              onClick={() => {
                const gone = remove(item.id);
                if (gone) toast("Deleted from history", { label: "Undo", run: () => restore(gone) });
              }}
              title="Delete"
              className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-bad"
            >
              <Trash2 size={12} />
            </button>
          </span>
        )}
      </span>
    </motion.div>
  );
}

/**
 * Smart filters: built from what's actually in your history. Kinds that exist, the apps you
 * copy from most (with their icons), today vs older, and pinned. Nothing shows that would be empty.
 */
type SmartFilter = { id: string; label: string; icon?: React.ReactNode; n: number; test: (c: ClipItem) => boolean };
function smartFilters(clips: ClipItem[]): SmartFilter[] {
  const out: SmartFilter[] = [{ id: "all", label: "All", n: clips.length, test: () => true }];
  for (const k of CLIP_KINDS.filter((k) => k.id !== "all")) {
    const n = clips.filter((c) => k.match(c.clip.type)).length;
    if (n) out.push({ id: `k:${k.id}`, label: k.label, icon: k.icon, n, test: (c) => k.match(c.clip.type) });
  }
  const bySource = new Map<string, { n: number; icon?: string }>();
  clips.forEach((c) => c.clip.source && bySource.set(c.clip.source, { n: (bySource.get(c.clip.source)?.n ?? 0) + 1, icon: c.clip.sourceIcon }));
  [...bySource.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 4)
    .forEach(([name, v]) =>
      out.push({ id: `s:${name}`, label: name, icon: v.icon ? <img src={convertFileSrc(v.icon)} onError={(e) => (e.currentTarget.style.display = "none")} className="h-3 w-3 rounded-[3px]" /> : undefined, n: v.n, test: (c) => c.clip.source === name }),
    );
  const today = new Date().setHours(0, 0, 0, 0);
  const t = clips.filter((c) => c.updatedAt >= today).length;
  if (t) out.push({ id: "today", label: "Today", n: t, test: (c) => c.updatedAt >= today });
  const p = clips.filter((c) => c.pinned).length;
  if (p) out.push({ id: "pinned", label: "Pinned", icon: <Pin size={10} />, n: p, test: (c) => c.pinned });
  return out;
}

// ───────────────────────── Clipboard cards: one anatomy (header · content · footer) for every kind

const linkMetaCache = new Map<string, Promise<LinkMeta>>();
function useLinkMeta(url: string | null) {
  const on = useSettings((s) => s.linkPreviews);
  const [meta, setMeta] = useState<LinkMeta | null>(null);
  useEffect(() => {
    if (!url || !on) return;
    let alive = true;
    if (!linkMetaCache.has(url)) linkMetaCache.set(url, api.linkMeta(url).catch(() => ({ url })));
    void linkMetaCache.get(url)!.then((m) => alive && setMeta(m));
    return () => {
      alive = false;
    };
  }, [url, on]);
  return meta;
}

function useCopyClip(item: ClipItem) {
  const [copied, setCopied] = useState(false);
  const run = useCallback(async () => {
    const ok = item.clip.image ? await copyImage(item) : await copy(item.clip.text, item.id);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1100);
    }
  }, [item]);
  return [copied, run] as const;
}

function CardActions({ item, onCopy, copied, onPreview }: { item: ClipItem; onCopy: () => void; copied: boolean; onPreview: () => void }) {
  const { togglePin, remove, restore, addNote } = useStash();
  const btn = "grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[9px] text-ink-3 transition-colors hover:bg-white/[0.08] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40";
  return (
    <span className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <button onClick={onCopy} className={btn} title={copied ? "Copied" : "Copy"} aria-label="Copy">
        {copied ? <Check size={14} strokeWidth={2.6} className="text-good" /> : <Copy size={14} />}
      </button>
      <Menu
        trigger={(open) => (
          <button onClick={open} className={btn} title="More" aria-label="More actions">
            <MoreHorizontal size={15} />
          </button>
        )}
        items={[
          { label: "Preview", icon: <Search size={13} />, onSelect: onPreview },
          { label: item.pinned ? "Unpin" : "Pin (keeps it in Saved)", icon: item.pinned ? <PinOff size={13} /> : <Pin size={13} />, onSelect: () => togglePin(item.id) },
          !item.clip.image && { label: "Save as doc", icon: <DocIcon size={13} />, onSelect: () => (addNote(item.clip.text), toast("Saved as doc")) },
          "sep",
          {
            label: "Delete",
            icon: <Trash2 size={13} />,
            danger: true,
            onSelect: () => {
              const gone = remove(item.id);
              if (gone) toast("Deleted from history", { label: "Undo", run: () => restore(gone) });
            },
          },
        ]}
      />
    </span>
  );
}

/** Header: what it is and when, with Copy and More on the right. */
function CardHeader({ item, copied, onCopy, onPreview }: { item: ClipItem; copied: boolean; onCopy: () => void; onPreview: () => void }) {
  const Icon = CLIP_ICON[item.clip.type];
  return (
    <div className="-mr-1.5 flex h-[28px] shrink-0 items-center gap-1.5">
      <Icon size={13} strokeWidth={1.8} className="shrink-0 text-ink-3" />
      <span className="truncate text-[11.5px] font-medium text-ink-2">{KIND_LABEL[item.clip.type]}</span>
      <span className="shrink-0 text-[11px] text-ink-4">{ago(item.updatedAt)}</span>
      {item.pinned && <Pin size={11} className="shrink-0 text-ink-3" />}
      <span className="ml-auto" />
      <CardActions item={item} copied={copied} onCopy={onCopy} onPreview={onPreview} />
    </div>
  );
}

/** Footer: where it came from (hidden when we don't know). */
function CardFooter({ item, extra }: { item: ClipItem; extra?: React.ReactNode }) {
  const { source, sourceIcon } = item.clip;
  if (!source && !extra) return null;
  return (
    <div className="mt-auto flex min-w-0 items-center gap-1.5 text-[11px] text-ink-3">
      {sourceIcon && <img src={convertFileSrc(sourceIcon)} onError={(e) => (e.currentTarget.style.display = "none")} draggable={false} className="h-3.5 w-3.5 shrink-0 object-contain" />}
      {source && <span className="truncate">{source}</span>}
      {extra && (
        <span className="ml-auto shrink-0 truncate text-ink-4">{extra}</span>
      )}
    </div>
  );
}

function TextContent({ item }: { item: ClipItem }) {
  const code = item.clip.type === "code" || item.clip.type === "json";
  if (item.clip.type === "color")
    return (
      <div className="flex items-center gap-3">
        <span className="h-11 w-11 shrink-0 rounded-[12px] ring-1 ring-white/15" style={{ background: item.clip.text.trim() }} />
        <span className="font-mono text-[14px] font-semibold text-ink">{item.clip.text.trim().toUpperCase()}</span>
      </div>
    );
  return (
    <p className={cx("line-clamp-3 text-[12px] leading-[1.4] break-words whitespace-pre-line text-ink [overflow-wrap:anywhere]", code && "font-mono text-[11.5px] leading-[1.5] text-[#cfe9c0]")}>
      {item.clip.text.slice(0, 600)}
    </p>
  );
}

function LinkContent({ item }: { item: ClipItem }) {
  const url = item.clip.text.trim();
  const meta = useLinkMeta(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  const host = hostOf(url);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[11px] bg-white/[0.06] ring-1 ring-white/[0.08]">
        <img src={meta?.favicon || `https://www.google.com/s2/favicons?sz=64&domain=${host}`} onError={(e) => (e.currentTarget.style.display = "none")} className="h-6 w-6 rounded-[5px]" />
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 text-[12.5px] leading-snug font-semibold text-ink">{meta?.title || host}</span>
        <span className="block truncate text-[12px] text-ink-3">{host.replace(/^www\./, "")}</span>
      </span>
    </div>
  );
}

function ImageContent({ item }: { item: ClipItem }) {
  const img = item.clip.image!;
  const [ok, setOk] = useState(true);
  return (
    <div className="h-full w-full overflow-hidden rounded-[9px] bg-white/[0.04] ring-1 ring-white/[0.06]">
      {ok ? (
        <ClipThumb path={img.path} onFail={() => setOk(false)} className="h-full w-full object-cover" />
      ) : (
        <div className="grid h-full place-items-center text-ink-4">
          <ImageIcon size={18} />
        </div>
      )}
    </div>
  );
}

function ClipCard({ item, selected, onSelect, onPreview, index }: { item: ClipItem; selected: boolean; onSelect: () => void; onPreview: () => void; index: number }) {
  const [copied, doCopy] = useCopyClip(item);
  const text = item.clip.text.trim();
  const drag = item.clip.image ? fileDragProps(item.clip.image.path) : item.clip.type === "url" ? fileDragProps(linkFile(text)) : fileDragProps({ text: item.clip.text });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const extra = item.clip.image ? `${item.clip.image.w}×${item.clip.image.h} · PNG` : item.clip.type === "url" ? undefined : `${text.length.toLocaleString()} chars`;
  return (
    <motion.div
      ref={ref}
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.18, delay: Math.min(index, 9) * 0.025 } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      role="button"
      tabIndex={0}
      aria-label={`${KIND_LABEL[item.clip.type]}: ${item.clip.image ? "image" : text.slice(0, 60)}. Press Enter to copy.`}
      onClick={() => {
        onSelect();
        void doCopy();
      }}
      onFocus={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          void doCopy();
        }
      }}
      title="Click to copy · drag it anywhere"
      className={cx(
        "group relative flex h-[128px] min-w-0 cursor-pointer flex-col gap-1 rounded-[14px] px-3.5 pt-2 pb-2.5 outline-none transition-[background,box-shadow] duration-150",
        selected ? "bg-white/[0.075] shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.28)]" : "bg-white/[0.035] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] hover:bg-white/[0.055] hover:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]",
        "focus-visible:shadow-[inset_0_0_0_2px_rgb(255_255_255/0.5)]",
      )}
    >
      <CardHeader item={item} copied={copied} onCopy={() => void doCopy()} onPreview={onPreview} />
      <div {...drag} className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
        <div className={cx("min-h-0 min-w-0 overflow-hidden", item.clip.image && "flex-1")}>{item.clip.image ? <ImageContent item={item} /> : item.clip.type === "url" ? <LinkContent item={item} /> : <TextContent item={item} />}</div>
        <CardFooter item={item} extra={extra} />
      </div>
      <AnimatePresence>
        {copied && (
          <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-black shadow">
            <Check size={11} strokeWidth={3} /> Copied
          </motion.span>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** A clip in full, over the board (Esc or Back closes). */
function ClipPreviewSheet({ item, onClose }: { item: ClipItem; onClose: () => void }) {
  const [copied, doCopy] = useCopyClip(item);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && (e.stopImmediatePropagation(), onClose());
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={spring} className="absolute inset-0 z-20 flex flex-col gap-3 rounded-[14px] bg-island p-1">
      <div className="flex items-center gap-2">
        <button onClick={onClose} className="flex h-8 items-center gap-1 rounded-full pr-3 pl-2 text-[12px] font-medium text-ink-3 hover:bg-white/8 hover:text-ink">
          <ChevronRight size={14} className="rotate-180" /> Back
        </button>
        <span className="text-[12px] text-ink-3">
          {KIND_LABEL[item.clip.type]} · {timeAgo(item.updatedAt)}
          {item.clip.source ? ` · ${item.clip.source}` : ""}
        </span>
        <motion.button whileTap={{ scale: 0.95 }} onClick={() => void doCopy()} className="ml-auto flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12px] font-semibold text-black hover:bg-white">
          {copied ? <Check size={13} strokeWidth={3} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
        </motion.button>
      </div>
      <div className="scroll min-h-0 flex-1 rounded-[14px] bg-white/[0.035] p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
        {item.clip.image ? (
          <img src={convertFileSrc(item.clip.image.path)} className="mx-auto max-h-full max-w-full rounded-[10px] object-contain" />
        ) : (
          <pre className={cx("text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-ink", item.clip.type === "code" || item.clip.type === "json" ? "font-mono text-[12.5px]" : "font-sans")}>{item.clip.text}</pre>
        )}
      </div>
    </motion.div>
  );
}

type ClipView = "grid" | "list";
type ClipSort = "newest" | "oldest";

function ClipboardBoard({ items, onClear }: { items: StashItem[]; onClear: () => void }) {
  const clips = useMemo(() => items.filter((i): i is ClipItem => i.kind === "clip"), [items]);
  const filters = useMemo(() => smartFilters(clips), [clips]);
  const [fid, setFid] = useState("all");
  // "See all" on the Clothesline opens straight to the pictures.
  const route = useIsland((s) => s.route);
  const routeNonce = useIsland((s) => s.routeNonce);
  useEffect(() => {
    if (route === "images") setFid("k:image");
  }, [route, routeNonce]);
  const [view, setView] = useState<ClipView>(() => (localStorage.getItem("island:clip-view") as ClipView) || "grid");
  const [sort, setSort] = useState<ClipSort>("newest");
  const [sel, setSel] = useState<string | null>(null);
  const [preview, setPreview] = useState<ClipItem | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const f = filters.find((x) => x.id === fid) ?? filters[0];
  const list = useMemo(() => {
    const l = clips.filter(f.test);
    return sort === "oldest" ? [...l].reverse() : l;
  }, [clips, f, sort]);
  useEffect(() => {
    try {
      localStorage.setItem("island:clip-view", view);
    } catch {}
  }, [view]);
  // Arrow keys move the selection (3 across in the grid), Enter copies, Space previews.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (preview || (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
      const i = Math.max(0, list.findIndex((c) => c.id === sel));
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: view === "grid" ? 3 : 1, ArrowUp: view === "grid" ? -3 : -1 }[e.key];
      if (step !== undefined) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const next = list[Math.max(0, Math.min(list.length - 1, sel ? i + step : 0))];
        if (next) setSel(next.id);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [list, sel, view, preview]);
  if (!clips.length) return null;
  const seg = "grid h-7 w-7 place-items-center rounded-[8px] text-ink-3 transition-colors hover:text-ink";
  return (
    <div className="relative flex h-full flex-col gap-3">
      {/* filters · sort · view */}
      <div className="flex items-center gap-2">
        <HScroll className="min-w-0 flex-1" watch={fid}>
          {filters.map((x) => (
            <Chip key={x.id} active={fid === x.id} onClick={() => setFid(x.id)} layoutGroup="clip-smart">
              {x.icon}
              {x.label}
              <span className="tabular text-[10px] text-ink-3">{x.n}</span>
            </Chip>
          ))}
        </HScroll>
        <button onClick={() => setSort(sort === "newest" ? "oldest" : "newest")} className="flex h-7 shrink-0 items-center gap-1 rounded-[9px] px-2 text-[12px] text-ink-3 hover:bg-white/[0.06] hover:text-ink" title="Change the order">
          {sort === "newest" ? "Newest" : "Oldest"}
          <ChevronRight size={12} className={sort === "newest" ? "rotate-90" : "-rotate-90"} />
        </button>
        <span className="flex shrink-0 items-center rounded-[10px] bg-white/[0.05] p-0.5">
          <button onClick={() => setView("grid")} className={cx(seg, view === "grid" && "bg-white/[0.1] text-ink")} title="Cards" aria-label="Card view" aria-pressed={view === "grid"}>
            <LayoutGrid size={13} />
          </button>
          <button onClick={() => setView("list")} className={cx(seg, view === "list" && "bg-white/[0.1] text-ink")} title="List" aria-label="List view" aria-pressed={view === "list"}>
            <List size={14} />
          </button>
        </span>
      </div>
      {/* the grid (or list) scrolls; everything above stays put */}
      <div className="scroll fade-y -mx-1 min-h-0 flex-1 px-1 pt-0.5 pb-2">
        {list.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-ink-3">Nothing here for this filter.</div>
        ) : view === "grid" ? (
          <div className="grid grid-cols-3 gap-4">
            <AnimatePresence initial={false} mode="popLayout">
              {list.slice(0, 90).map((c, i) => (
                <ClipCard key={c.id} item={c} index={i} selected={sel === c.id} onSelect={() => setSel(c.id)} onPreview={() => setPreview(c)} />
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <div className="space-y-px">
            <AnimatePresence initial={false}>
              {list.slice(0, 120).map((c) => (
                <ClipRow2 key={c.id} item={c} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
      <div className="flex items-center">
        <span className="text-[11px] text-ink-4">Click to copy · drag into any app · arrows to move, Enter to copy</span>
        {confirmClear ? (
          <span className="ml-auto flex items-center gap-1 text-[11px]">
            <span className="text-ink-3">Clear all? Pinned stay.</span>
            <button onClick={() => (onClear(), setConfirmClear(false))} className="rounded-full bg-bad/15 px-2.5 py-0.5 font-semibold text-bad hover:bg-bad/25">
              Clear
            </button>
            <button onClick={() => setConfirmClear(false)} className="rounded-full px-2 py-0.5 text-ink-3 hover:bg-white/8">
              Cancel
            </button>
          </span>
        ) : (
          <button onClick={() => setConfirmClear(true)} className="ml-auto rounded-full px-2.5 py-0.5 text-[11px] text-ink-4 hover:bg-bad/10 hover:text-bad">
            Clear history
          </button>
        )}
      </div>
      <AnimatePresence>{preview && <ClipPreviewSheet item={preview} onClose={() => setPreview(null)} />}</AnimatePresence>
    </div>
  );
}

// ───────────────────────── Saved: images as a grid, everything else as clean rows

function SectionHead({ label, n, onAll }: { label: string; n: number; onAll?: () => void }) {
  return (
    <div className="flex items-baseline gap-1.5 px-2 pb-1">
      <span className="text-[11.5px] font-semibold text-ink-2">{label}</span>
      <span className="tabular text-[11px] text-ink-4">{n}</span>
      {onAll && (
        <button onClick={onAll} className="ml-auto rounded-full px-2 py-0.5 text-[10.5px] text-ink-3 hover:bg-white/6 hover:text-ink">
          See all
        </button>
      )}
    </div>
  );
}

function SavedBoard({ items, onOpenDoc, onSeeAll }: { items: StashItem[]; onOpenDoc: (id: string) => void; onSeeAll: (f: SavedFilter) => void }) {
  const pinned = items.filter((i) => i.pinned);
  const images = items.filter((i) => !i.pinned && isImage(i));
  const links = items.filter((i) => !i.pinned && i.kind === "link");
  const files = items.filter((i) => !i.pinned && i.kind === "file" && !isImage(i));
  const list = (arr: StashItem[], max: number) => (
    <div className="space-y-px">
      {arr.slice(0, max).map((i) => (
        <StashItemView key={i.id} item={i} onOpenDoc={onOpenDoc} />
      ))}
    </div>
  );
  return (
    <div className="space-y-4">
      {pinned.length > 0 && (
        <section>
          <SectionHead label="Pinned" n={pinned.length} onAll={pinned.length > 4 ? () => onSeeAll("pinned") : undefined} />
          {list(pinned, 4)}
        </section>
      )}
      {images.length > 0 && (
        <section>
          <SectionHead label="Images" n={images.length} onAll={images.length > 5 ? () => onSeeAll("image") : undefined} />
          <ImageGrid items={images} max={5} />
        </section>
      )}
      {links.length > 0 && (
        <section>
          <SectionHead label="Links" n={links.length} onAll={links.length > 5 ? () => onSeeAll("link") : undefined} />
          {list(links, 5)}
        </section>
      )}
      {files.length > 0 && (
        <section>
          <SectionHead label="Files" n={files.length} onAll={files.length > 5 ? () => onSeeAll("file") : undefined} />
          {list(files, 5)}
        </section>
      )}
    </div>
  );
}

function StashView({ mode }: { mode: StashMode }) {
  const { items: allItems, collection, setCollection, collections, clearClips, refreshFiles, addNote } = useStash();
  const [filter, setFilter] = useState<SavedFilter>("all");
  const ws = useWorkspaces((s) => s.current);
  // Smart filters from what you've saved: sites you keep links from, and today's additions.
  const smartSaved = useMemo(() => {
    if (mode !== "saved") return [];
    const saved = allItems.filter((i) => inMode("saved", i) && stashInWorkspace(i, ws));
    const hosts = new Map<string, number>();
    saved.forEach((i) => i.kind === "link" && hosts.set(hostOf(i.link.url), (hosts.get(hostOf(i.link.url)) ?? 0) + 1));
    const out: { id: SavedFilter; label: string; n: number; icon?: React.ReactNode }[] = [...hosts.entries()]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([h, n]) => ({ id: `site:${h}` as SavedFilter, label: h.replace(/^www\./, ""), n, icon: <img src={`https://www.google.com/s2/favicons?sz=32&domain=${h}`} className="h-3 w-3 rounded-[3px]" /> }));
    const today = saved.filter((i) => i.updatedAt >= new Date().setHours(0, 0, 0, 0)).length;
    if (today && today < saved.length) out.push({ id: "today", label: "Today", n: today });
    return out;
  }, [allItems, ws, mode]);
  const curWs = useCurrentWorkspace();
  const items = useMemo(() => allItems.filter((i) => inMode(mode, i) && (mode === "clipboard" || stashInWorkspace(i, ws))), [allItems, ws, mode]);
  const [editing, setEditing] = useState<string | null>(null);
  const route = useIsland((s) => s.route);
  const dragging = useIsland((s) => s.dragging);
  const dragKind = useIsland((s) => s.dragKind);
  const dragCount = useIsland((s) => s.dragCount);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const clipKind: ClipKind = "all"; // the clipboard board does its own (smart) filtering

  useEffect(() => {
    if (route === "files") setFilter("file");
    if (route === "links") setFilter("link");
    if (route === "all") setFilter("all");
  }, [route]);
  useEffect(() => void refreshFiles(), [refreshFiles]);
  useEffect(() => {
    const c = collections.find((x) => x.id === collection);
    if (c && !collectionInWorkspace(c, ws)) setCollection(null);
  }, [ws, collection, collections, setCollection]);

  const newDoc = useCallback(
    (templateId: string, title?: string) => {
      const t = DOC_TEMPLATES.find((x) => x.id === templateId) ?? DOC_TEMPLATES[0];
      const d = addNote(t.body(), title ?? t.title);
      useStash.getState().update(d.id, { note: { ...d.note, icon: t.icon } } as Partial<NoteItem>);
      play("pop");
      setEditing(d.id);
    },
    [addNote],
  );
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        newDoc("blank");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [newDoc]);
  // Opened as "new" (the quick bar's Note button): start a blank doc straight away.
  const docRoute = useIsland((s) => s.route);
  const docNonce = useIsland((s) => s.routeNonce);
  useEffect(() => {
    if (mode === "docs" && docRoute === "new") newDoc("blank");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docRoute, docNonce]);
  const closeDoc = useCallback(() => setEditing(null), []);

  const counts = useMemo(() => {
    const scoped = collection ? items.filter((i) => i.collectionId === collection) : items;
    const c: Record<string, number> = { all: scoped.length, pinned: scoped.filter((i) => i.pinned).length };
    scoped.forEach((i) => {
      c[i.kind] = (c[i.kind] ?? 0) + 1;
      if (isImage(i)) c.image = (c.image ?? 0) + 1;
      if ((i.kind === "file" || i.kind === "link") && !isImage(i)) c[`saved:${i.kind}`] = (c[`saved:${i.kind}`] ?? 0) + 1;
      if (i.kind === "clip") CLIP_KINDS.forEach((k) => k.id !== "all" && k.match(i.clip.type) && (c[`clip:${k.id}`] = (c[`clip:${k.id}`] ?? 0) + 1));
    });
    return c;
  }, [items, collection]);

  const visible = useMemo(() => {
    const kind = CLIP_KINDS.find((k) => k.id === clipKind) ?? CLIP_KINDS[0];
    let list = items.filter(
      (i) =>
        (mode === "clipboard" || !collection || i.collectionId === collection) &&
        (mode !== "saved" || savedMatch(filter, i)) &&
        (mode !== "clipboard" || (i.kind === "clip" && kind.match(i.clip.type))),
    );
    if (query.trim()) {
      return list
        .map((i) => ({ i, s: fuzzyScore(itemSearchText(i), query) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.i);
    }
    return list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [items, filter, collection, query, clipKind, mode]);

  const shown = visible.slice(0, limit);

  if (editing) {
    return (
      <motion.div key="editor" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={spring} className="h-full">
        <DocEditor id={editing} onBack={closeDoc} />
      </motion.div>
    );
  }

  return (
    <motion.div key="list" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={spring} className="relative flex h-full flex-col gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {mode !== "clipboard" && (ws !== ALL || mode === "docs") && (
          <>
            <Breadcrumb />
            <div className="h-4 w-px shrink-0 bg-white/10" />
          </>
        )}
        <HScroll className="flex-1" watch={mode === "clipboard" ? clipKind : filter}>
          {mode === "saved" &&
            SAVED_FILTERS.map((f) => {
              const n = f.id === "all" ? counts.all : f.id === "link" || f.id === "file" ? counts[`saved:${f.id}`] : counts[f.id];
              if (f.id !== "all" && f.id !== filter && !n) return null;
              return (
                <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)} layoutGroup="stash-filter">
                  {f.icon}
                  {f.label}
                  {!!n && <span className="tabular text-[10px] text-ink-3">{n}</span>}
                </Chip>
              );
            })}
          {mode === "saved" &&
            smartSaved.map((f) => (
              <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)} layoutGroup="stash-filter">
                {f.icon}
                {f.label}
                <span className="tabular text-[10px] text-ink-3">{f.n}</span>
              </Chip>
            ))}
          {mode === "clipboard" && (
            <span className="px-1 text-[12px] font-semibold text-ink-2">
              Clipboard <span className="font-normal text-ink-4">· {counts.clip ?? 0} items</span>
            </span>
          )}
          {mode === "docs" && (
            <span className="flex items-center gap-1.5 px-1 text-[11px] text-ink-3">
              <DocIcon size={12} /> {counts.note ?? 0} doc{counts.note === 1 ? "" : "s"}
            </span>
          )}
        </HScroll>
        <span className="flex shrink-0 items-center gap-1">
          <SearchToggle key={mode} query={query} setQuery={setQuery} placeholder={mode === "clipboard" ? "Search clipboard" : mode === "docs" ? "Search docs" : "Search saved"} />
          {mode !== "clipboard" && ws !== ALL && <CollectionPicker />}
          {mode === "saved" && <AddButton />}
          {mode === "docs" && <NewDocButton onNewDoc={newDoc} />}
        </span>
      </div>

      {mode === "clipboard" && shown.length > 0 ? (
        <div className="min-h-0 flex-1">
          <ClipboardBoard
            items={shown}
            onClear={() => {
              const before = useStash.getState().items;
              clearClips(true);
              toast("Cleared clipboard history (kept pinned & sorted)", { label: "Undo", run: () => useStash.setState({ items: before }) });
            }}
          />
        </div>
      ) : (
      <div className="scroll fade-y -mx-1 min-h-0 flex-1 px-1 py-1">
        {shown.length === 0 ? (
          query ? (
            <Empty icon={<Search size={20} />} title="No matches" hint={`Nothing saved matches “${query}”.`} />
          ) : mode === "clipboard" ? (
            <Empty icon={<ClipboardList size={20} />} title="Clipboard history is empty" hint="Copy anything (text, links, screenshots) and it shows up here. Ctrl+Alt+V jumps here from any app." />
          ) : filter === "file" ? (
            <Empty icon={<FolderOpen size={20} />} title="Drop files here" hint="Drag files onto the island to keep them handy. Only the location is stored — never a copy." />
          ) : mode === "docs" ? (
            <Empty icon={<DocIcon size={20} />} title={curWs ? `No docs in ${curWs.name} yet` : "No docs yet"} hint="Write project docs, meeting notes, READMEs — with checklists and formatting. Press Ctrl+N.">
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {DOC_TEMPLATES.slice(1, 4).map((t) => (
                  <motion.button key={t.id} whileHover={{ y: -2 }} whileTap={{ scale: 0.94 }} onClick={() => newDoc(t.id)} className="rounded-full bg-white/7 px-2.5 py-1 text-[11.5px] text-ink-2 hover:bg-white/12">
                    <span className="flex items-center gap-1.5">
                      <InlineIcon name={t.icon} size={12} />
                      {t.label}
                    </span>
                  </motion.button>
                ))}
              </div>
            </Empty>
          ) : (
            <Empty
              icon={curWs ? <InlineIcon name={curWs.icon} color={curWs.color} size={20} /> : <Archive size={20} />}
              title={curWs ? `${curWs.name} is empty` : "Your stash is empty"}
              hint="Drop files, paste links or attach a folder. Pinned clipboard items show up here too."
            />
          )
        ) : (
          <div className="space-y-0.5">
            {mode === "saved" && filter === "all" && !query ? (
              <SavedBoard items={visible} onOpenDoc={setEditing} onSeeAll={setFilter} />

            ) : !query && ((mode === "saved" && filter === "image")) ? (
              <ImageGrid items={shown} />
            ) : (
              <AnimatePresence initial={false} mode="popLayout">
                {shown.map((i) => (
                  <StashItemView key={i.id} item={i} onOpenDoc={setEditing} />
                ))}
              </AnimatePresence>
            )}
            {(mode !== "saved" || filter !== "all" || query) && visible.length > limit && (
              <button onClick={() => setLimit(limit + 60)} className="mx-auto mt-1 block rounded-full px-3 py-1 text-[11.5px] text-ink-3 hover:bg-white/6 hover:text-ink-2">
                Show {Math.min(60, visible.length - limit)} more
              </button>
            )}
          </div>
        )}
      </div>

      )}
      <AnimatePresence>
        {dragging && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={spring}
            className="absolute inset-0 z-20 grid place-items-center rounded-3xl border-2 border-dashed border-[var(--accent)]/70 bg-island/92 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-2 text-center">
              <motion.div
                key={dragKind}
                initial={{ scale: 0.4, rotate: -20 }}
                animate={{ scale: 1, rotate: 0, y: [0, -8, 0] }}
                transition={{ scale: { type: "spring", stiffness: 500, damping: 14 }, y: { duration: 1, repeat: Infinity, ease: "easeInOut" } }}
                className="text-[34px]"
              >
                {dragKind === "files" ? <FileDown size={34} strokeWidth={1.6} /> : dragKind === "link" ? <Link2 size={34} strokeWidth={1.6} /> : <DocIcon size={34} strokeWidth={1.6} />}
              </motion.div>
              <div className="text-[14px] font-semibold">
                {dragKind === "files" ? `Drop ${dragCount > 1 ? `${dragCount} files` : "file"} to Library` : dragKind === "link" ? "Drop to save link" : "Drop text to save as a doc"}
              </div>
              <div className="text-[11.5px] text-ink-3">
                {curWs ? `Into ${curWs.name}` : "Into Personal"}
                {collection ? " · this subfolder" : ""}
                {dragKind === "files" ? " · files stay where they are" : ""}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export const stashModule: IslandModule = {
  id: "stash",
  title: "Saved",
  icon: Archive,
  size: { w: 640, h: 440 },
  View: () => <StashView mode="saved" />,
  description: "Files, links and images you keep — organised into folders and subfolders.",
};

export const docsModule: IslandModule = {
  id: "docs",
  title: "Docs",
  icon: DocIcon,
  size: { w: 640, h: 440 },
  View: () => <StashView mode="docs" />,
  description: "Markdown docs and notes with checklists, templates and a preview.",
};

export const clipboardModule: IslandModule = {
  id: "clipboard",
  title: "Clipboard",
  icon: ClipboardList,
  size: { w: 640, h: 440 },
  View: () => <StashView mode="clipboard" />,
  description: "Everything you copy — text, links, code, colours and screenshots — searchable.",
};

export { copy as copyToClipboard };
