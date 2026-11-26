/**
 * Discover: a songs app in the notch.
 *
 *   Home      search, Continue listening, songs you started from, Liked songs
 *   Library   Liked songs and your playlists
 *   Playlist  play it in order or shuffled; rename, reorder, remove, delete
 *   Player    the song (YouTube's player as the cover), progress, controls, the queue, and
 *             Autoplay's picks with why each one is there
 *
 * A mini player keeps the song in reach everywhere else, and the closed notch shows what's on.
 * Songs come from YouTube Music (search and its song radios) and play in YouTube's own player.
 */
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, Ban, BookmarkPlus, Download, Globe2, MicVocal, ChevronDown, ChevronLeft, Heart, Home as HomeIcon, Library as LibraryIcon, ListPlus, Loader2, MoreHorizontal, Pause, Pencil, Play, Plus, Search, Shuffle, SkipBack, SkipForward, Sparkle, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../../lib/util";
import type { Track } from "../../music/types";
import {
  clearQueue,
  clearSearch,
  endSession,
  goBack,
  loadCharts,
  openRemote,
  saveRemote,
  setChartCountry,
  setPanel,
  moveInPlaylist,
  next,
  notThis,
  openPlaylist,
  openScreen,
  playerTime,
  playFromQueue,
  playList,
  playNow,
  previous,
  removeFromPlaylist,
  removeFromQueue,
  resumeLast,
  searchMusic,
  seek,
  setAutoplay,
  SOURCE_NAME,
  startFrom,
  toggleLike,
  togglePlay,
  useMusic,
  type PlayContext,
} from "../../state/music";
import { Equalizer, Marquee, spring } from "../../ui/primitives";
import type { IslandModule } from "../types";
import { Art, Dialogs, SharpImg, LikeButton, Mosaic, MoreButton, Row, SectionTitle, SongSheet, Switch, iconBtn, len, openDialog, who } from "./parts";
import { Menu } from "../../ui/primitives";
import { PlayerSlot } from "./PlayerHost";
import { toast } from "../../state/toast";
import { LyricsView } from "./LyricsView";
import { Companion } from "./Companion";
import { ImportDialog, openImport } from "./ImportDialog";

/** Position and length, refreshed while it plays. */
function useTime() {
  const status = useMusic((s) => s.status);
  const key = useMusic((s) => s.current?.key);
  const [t, setT] = useState(playerTime());
  useEffect(() => {
    setT(playerTime());
    const id = setInterval(() => setT(playerTime()), status === "playing" ? 400 : 1500);
    return () => clearInterval(id);
  }, [status, key]);
  return t;
}

const songs = (n: number) => `${n} song${n === 1 ? "" : "s"}`;

const isPlaying = (t: Track) => useMusic.getState().current?.key === t.key && !!useMusic.getState().session;

// ─── Top bar: search + Home / Library ────────────────────────────────────

function TopBar() {
  const query = useMusic((s) => s.query);
  const searching = useMusic((s) => s.searching);
  const screen = useMusic((s) => s.screen);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tab = (id: "home" | "library", label: string, Icon: typeof HomeIcon) => {
    const on = screen === id || (id === "library" && screen === "playlist");
    return (
      <button onClick={() => (clearSearch(), openScreen(id))} className={cx("relative flex h-8 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-semibold transition-colors", on ? "text-ink" : "text-ink-3 hover:text-ink-2")}>
        {on && <motion.span layoutId="discover-tab" transition={spring} className="absolute inset-0 rounded-full bg-white/10" />}
        <Icon size={13} className="relative" />
        <span className="relative">{label}</span>
      </button>
    );
  };
  return (
    <div className="flex shrink-0 items-center gap-2">
      <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-white/[0.07] px-3.5 ring-1 ring-white/[0.06] focus-within:bg-white/[0.09] focus-within:ring-white/20">
        {searching ? <Loader2 size={14} className="animate-spin text-ink-3" /> : <Search size={14} className="text-ink-3" />}
        <input
          value={query}
          onChange={(e) => {
            const q = e.target.value;
            useMusic.setState({ query: q });
            clearTimeout(timer.current);
            timer.current = setTimeout(() => void searchMusic(q), 400);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (clearTimeout(timer.current), void searchMusic(query));
            if (e.key === "Escape" && query) (e.stopPropagation(), clearSearch());
          }}
          placeholder="Songs, artists, films"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-4"
        />
        {query && (
          <button onClick={clearSearch} aria-label="Clear" className="text-ink-4 hover:text-ink-2">
            <X size={13} />
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center rounded-full bg-white/[0.04] p-0.5 ring-1 ring-white/[0.05]">
        {tab("home", "Home", HomeIcon)}
        {tab("library", "Library", LibraryIcon)}
      </div>
    </div>
  );
}

function Results() {
  const { results, searching, error, query } = useMusic();
  if (error) return <div className="px-2 py-8 text-center text-[11.5px] text-bad">{error}</div>;
  if (!results.length) return <div className="px-2 py-8 text-center text-[11.5px] text-ink-3">{searching ? "Searching…" : query.trim() ? "No songs found." : ""}</div>;
  return (
    <div className="space-y-0.5">
      {results.map((t, i) => (
        <motion.div key={t.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.025 }}>
          <Row
            t={t}
            onClick={() => (startFrom(t), clearSearch())}
            actions={
              <>
                <LikeButton t={t} size={13} />
                <MoreButton t={t} />
              </>
            }
          />
        </motion.div>
      ))}
      <div className="px-2 pt-2 text-center text-[10px] text-ink-4">From {SOURCE_NAME}</div>
    </div>
  );
}

// ─── Home ────────────────────────────────────────────────────────────────

function ContinueCard() {
  const { last, session, current, status, context } = useMusic();
  const t = current ?? last?.current ?? null;
  if (!t || session) return null;
  const from = context?.title ?? last?.anchor.title;
  return (
    <motion.button whileTap={{ scale: 0.985 }} onClick={() => void resumeLast(true)} className="group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl p-2.5 text-left ring-1 ring-white/[0.08]">
      {/* The cover, blurred, as the card's colour. */}
      {t.art && <SharpImg src={t.art} className="absolute inset-0 h-full w-full scale-150 object-cover opacity-40 blur-2xl" />}
      <div className="absolute inset-0 bg-gradient-to-r from-black/25 to-black/60" />
      <Art t={t} size={58} radius={12} className="relative" />
      <div className="relative min-w-0 flex-1">
        <div className="text-[10.5px] font-semibold tracking-wide text-white/60 uppercase">Continue listening</div>
        <div className="truncate text-[14px] font-semibold text-white">{t.title}</div>
        <div className="truncate text-[11px] text-white/70">
          {who(t)}
          {from ? ` · from ${from}` : ""}
        </div>
      </div>
      <span className="relative grid h-10 w-10 place-items-center rounded-full bg-white text-black shadow-lg transition-transform group-hover:scale-105">
        {status === "playing" ? <Equalizer playing color="#000" bars={3} height={13} /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
      </span>
    </motion.button>
  );
}

function Picks() {
  const recent = useMusic((s) => s.recent);
  if (!recent.length) return null;
  return (
    <div>
      <SectionTitle>Start again from</SectionTitle>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {recent.map((t) => (
          <motion.button key={t.key} whileTap={{ scale: 0.95 }} onClick={() => startFrom(t)} className="group w-[92px] shrink-0 text-left">
            <div className="relative">
              <Art t={t} size={92} radius={14} />
              <span className="absolute right-1.5 bottom-1.5 grid h-7 w-7 translate-y-1 place-items-center rounded-full bg-white text-black opacity-0 shadow-lg transition-all group-hover:translate-y-0 group-hover:opacity-100">
                <Play size={12} fill="currentColor" className="ml-0.5" />
              </span>
            </div>
            <div className="mt-1 truncate text-[11.5px] font-medium text-ink">{t.title}</div>
            <div className="truncate text-[10.5px] text-ink-3">{who(t)}</div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}

/** Liked songs and your playlists as covers to tap (play straight from the cover). */
function ListShortcuts() {
  const { liked, playlists, context, session } = useMusic();
  if (!liked.length && !playlists.length) return null;
  const items = [...(liked.length ? [{ id: "liked", name: "Liked songs", tracks: liked }] : []), ...playlists.slice(0, 8)];
  return (
    <div>
      <SectionTitle right={<button onClick={() => openScreen("library")} className="text-[10.5px] font-semibold text-ink-3 hover:text-ink">See all</button>}>Your music</SectionTitle>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {items.map((p) => {
          const ctx: PlayContext = { kind: p.id === "liked" ? "liked" : "playlist", title: p.name, id: p.id };
          const on = !!session && context?.id === p.id;
          return (
            <motion.div key={p.id} whileHover={{ y: -2 }} transition={spring} className="group w-[104px] shrink-0">
              <button onClick={() => openPlaylist(p.id)} className="relative block text-left">
                <span className="block overflow-hidden rounded-[16px] shadow-[0_10px_24px_-12px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
                  {p.id === "liked" ? <LikedCover size={104} /> : <Mosaic tracks={p.tracks} size={104} radius={0} />}
                </span>
                {/* Play straight from the cover. */}
                <span
                  role="button"
                  aria-label={`Play ${p.name}`}
                  onClick={(e) => (e.stopPropagation(), p.tracks.length && playList(p.tracks, ctx))}
                  className={cx(
                    "absolute right-1.5 bottom-1.5 grid h-8 w-8 place-items-center rounded-full bg-[var(--accent)] text-black shadow-lg transition-all",
                    on ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100",
                  )}
                >
                  {on ? <Equalizer playing color="#000" bars={3} height={11} /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
                </span>
              </button>
              <div className="mt-1.5 truncate text-[11.5px] font-semibold text-ink">{p.name}</div>
              <div className="truncate text-[10px] text-ink-4">{p.id === "liked" ? "Your likes" : "Playlist"} · {songs(p.tracks.length)}</div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function Welcome() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 pt-2 pb-1 text-center">
      <motion.div initial={{ scale: 0.6, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 16 }} className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)]">
        <Sparkle size={20} />
      </motion.div>
      <div className="text-[14px] font-semibold text-ink">Start from a song you love</div>
      <div className="max-w-[340px] text-[11.5px] leading-relaxed text-ink-3">
        Search above and press play. With Autoplay on, what comes next stays close to it: same mood and language, no covers or clips, and it learns from what you skip and like.
      </div>
      <div className="text-[10px] text-ink-4">Songs from {SOURCE_NAME}</div>
    </div>
  );
}

const COUNTRIES: [string, string][] = [
  ["IN", "India"],
  ["US", "United States"],
  ["GB", "United Kingdom"],
  ["CA", "Canada"],
  ["AU", "Australia"],
  ["AE", "UAE"],
  ["SG", "Singapore"],
  ["DE", "Germany"],
  ["FR", "France"],
  ["BR", "Brazil"],
  ["JP", "Japan"],
  ["KR", "South Korea"],
  ["ZZ", "Global"],
];

/** Charts for your country (YouTube Music's), as covers to open. */
function Charts() {
  const { charts, chartCountry } = useMusic();
  useEffect(() => void loadCharts(), [chartCountry]);
  const here = COUNTRIES.find(([c]) => c === chartCountry)?.[1] ?? chartCountry;
  return (
    <div>
      <SectionTitle
        right={
          <Menu
            trigger={(open) => (
              <button onClick={open} className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-ink-3 hover:bg-white/8 hover:text-ink">
                <Globe2 size={11} /> {here}
              </button>
            )}
            items={COUNTRIES.map(([c, n]) => ({ label: n, onSelect: () => setChartCountry(c), hint: c === chartCountry ? "✓" : undefined }))}
          />
        }
      >
        Charts
      </SectionTitle>
      {!charts.length ? (
        <div className="flex gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[92px] w-[92px] animate-pulse rounded-[14px] bg-white/[0.05]" />
          ))}
        </div>
      ) : (
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {charts.map((l) => (
            <motion.button key={l.id} whileTap={{ scale: 0.95 }} onClick={() => void openRemote(l)} className="group w-[92px] shrink-0 text-left">
              {l.art ? <SharpImg src={l.art} className="h-[92px] w-[92px] rounded-[14px] object-cover ring-1 ring-white/10" /> : <div className="h-[92px] w-[92px] rounded-[14px] bg-white/8" />}
              <div className="mt-1 line-clamp-2 text-[11px] leading-tight font-medium text-ink">{l.title}</div>
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
}

function Home() {
  const { recent, liked, last, session, playlists } = useMusic();
  const fresh = !recent.length && !liked.length && !last && !session && !playlists.length;
  return (
    <div className="space-y-4 pb-1">
      {fresh && <Welcome />}
      <ContinueCard />
      <ListShortcuts />
      <Picks />
      <Charts />
    </div>
  );
}

// ─── Library ─────────────────────────────────────────────────────────────

function LikedCover({ size, radius = 0 }: { size: number; radius?: number }) {
  return (
    <div className="grid shrink-0 place-items-center bg-gradient-to-br from-[#7b5cff] via-[#c45ad8] to-[#ff7a9a] text-white" style={{ width: size, height: size, borderRadius: radius }}>
      <Heart size={size * 0.38} fill="currentColor" />
    </div>
  );
}

function Library() {
  const { liked, playlists } = useMusic();
  const tile = "group relative flex flex-col gap-1.5 text-left";
  return (
    <div className="pb-1">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <span className="text-[13px] font-semibold text-ink">Your library</span>
        <div className="flex items-center gap-1.5">
          <button onClick={() => openImport(true)} title="From a YouTube Music link, or a pasted song list (Spotify, Apple Music…)" className="flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold text-ink-2 hover:bg-white/8 hover:text-ink">
            <Download size={13} /> Import
          </button>
          <button onClick={() => openDialog({ kind: "create" })} className="flex h-7 items-center gap-1.5 rounded-full bg-white/8 px-3 text-[11px] font-semibold text-ink hover:bg-white/14">
            <Plus size={13} /> New playlist
          </button>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-3">
        <motion.button whileTap={{ scale: 0.96 }} onClick={() => openPlaylist("liked")} className={tile}>
          <LikedCover size={118} radius={14} />
          <div>
            <div className="truncate text-[12px] font-semibold text-ink">Liked songs</div>
            <div className="text-[10.5px] text-ink-4">{songs(liked.length)}</div>
          </div>
        </motion.button>
        {playlists.map((p) => (
          <div key={p.id} className={tile}>
            <motion.button whileTap={{ scale: 0.96 }} onClick={() => openPlaylist(p.id)} className="flex flex-col gap-1.5 text-left">
              <Mosaic tracks={p.tracks} size={118} radius={14} />
              <div className="w-[118px] min-w-0">
                <div className="truncate pr-6 text-[12px] font-semibold text-ink">{p.name}</div>
                <div className="text-[10.5px] text-ink-4">{songs(p.tracks.length)}</div>
              </div>
            </motion.button>
            <div className="absolute top-[124px] right-0">
              <Menu
                trigger={(open) => (
                  <button onClick={open} aria-label={`More for ${p.name}`} title="Play, rename or delete" className={cx(iconBtn, "h-6 w-6 text-ink-3")}>
                    <MoreHorizontal size={14} />
                  </button>
                )}
                items={[
                  { label: "Play", icon: <Play size={13} />, onSelect: () => playList(p.tracks, { kind: "playlist", title: p.name, id: p.id }) },
                  { label: "Shuffle", icon: <Shuffle size={13} />, onSelect: () => playList(p.tracks, { kind: "playlist", title: p.name, id: p.id }, 0, true) },
                  { label: "Rename", icon: <Pencil size={13} />, onSelect: () => openDialog({ kind: "rename", id: p.id, name: p.name }) },
                  "sep",
                  { label: "Delete", icon: <Trash2 size={13} />, danger: true, onSelect: () => openDialog({ kind: "delete", id: p.id, name: p.name, count: p.tracks.length }) },
                ]}
              />
            </div>
          </div>
        ))}
        <motion.button whileTap={{ scale: 0.96 }} onClick={() => openDialog({ kind: "create" })} className={tile}>
          <div className="grid h-[118px] w-[118px] place-items-center rounded-[14px] border border-dashed border-white/15 text-ink-3 transition-colors group-hover:border-white/30 group-hover:text-ink">
            <Plus size={22} />
          </div>
          <div className="text-[12px] font-semibold text-ink-2">New playlist</div>
        </motion.button>
      </div>
    </div>
  );
}

// ─── A playlist ──────────────────────────────────────────────────────────

/** A chart or public playlist: play it, shuffle it, or keep a copy. */
function RemoteScreen() {
  const { remote, context, session } = useMusic();
  if (!remote) return <Library />;
  const ctx: PlayContext = { kind: "playlist", title: remote.title, id: `yt:${remote.id}` };
  const playingThis = !!session && context?.id === ctx.id;
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 items-center gap-3">
        <button onClick={goBack} aria-label="Back" title="Back" className={cx(iconBtn, "h-8 w-8 self-start")}>
          <ChevronLeft size={16} />
        </button>
        {remote.art ? <SharpImg src={remote.art} className="h-[72px] w-[72px] rounded-[14px] object-cover ring-1 ring-white/10" /> : <Mosaic tracks={remote.tracks} size={72} radius={14} />}
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase">{SOURCE_NAME}</div>
          <div className="truncate font-display text-[18px] font-semibold text-ink">{remote.title}</div>
          <div className="text-[11px] text-ink-3">{remote.loading ? "Loading…" : songs(remote.tracks.length)}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            disabled={!remote.tracks.length}
            onClick={() => {
              const id = saveRemote();
              if (id) toast(`Saved ${remote.title} to your library`, { label: "Open", run: () => openPlaylist(id) }, "good");
            }}
            aria-label="Save to your library"
            title="Keep a copy in your library"
            className={cx(iconBtn, "h-9 w-9")}
          >
            <BookmarkPlus size={15} />
          </button>
          <button disabled={!remote.tracks.length} onClick={() => playList(remote.tracks, ctx, 0, true)} aria-label="Shuffle" title="Shuffle" className={cx(iconBtn, "h-9 w-9 bg-white/8")}>
            <Shuffle size={14} />
          </button>
          <motion.button whileTap={{ scale: 0.92 }} disabled={!remote.tracks.length} onClick={() => playList(remote.tracks, ctx)} aria-label="Play" className="grid h-11 w-11 place-items-center rounded-full bg-[var(--accent)] text-black shadow-lg disabled:opacity-40">
            {playingThis ? <Equalizer playing color="#000" bars={3} height={13} /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
          </motion.button>
        </div>
      </div>
      <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2 [scrollbar-width:thin]">
        {remote.loading ? (
          <div className="grid h-24 place-items-center">
            <Loader2 size={16} className="animate-spin text-ink-4" />
          </div>
        ) : remote.error ? (
          <div className="px-2 py-8 text-center text-[11.5px] text-bad">{remote.error}</div>
        ) : (
          remote.tracks.map((t, i) => (
            <Row
              key={t.key}
              t={t}
              playing={isPlaying(t)}
              lead={<span className="w-5 shrink-0 text-right text-[10.5px] text-ink-4 tabular-nums">{i + 1}</span>}
              onClick={() => playList(remote.tracks, ctx, i)}
              actions={
                <>
                  <LikeButton t={t} size={13} />
                  <MoreButton t={t} />
                </>
              }
            />
          ))
        )}
      </div>
    </div>
  );
}

function PlaylistScreen() {
  const remote = useMusic((s) => !!s.openList?.startsWith("yt:"));
  if (remote) return <RemoteScreen />;
  return <OwnPlaylistScreen />;
}

function OwnPlaylistScreen() {
  const { openList, liked, playlists, context, session } = useMusic();
  const pl = openList === "liked" ? { id: "liked", name: "Liked songs", tracks: liked, created: 0 } : playlists.find((p) => p.id === openList);
  if (!pl) return <Library />;
  const isLiked = pl.id === "liked";
  const ctx: PlayContext = { kind: isLiked ? "liked" : "playlist", title: pl.name, id: pl.id };
  const playingThis = !!session && context?.id === pl.id;
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 items-center gap-3">
        <button onClick={goBack} aria-label="Back" title="Back" className={cx(iconBtn, "h-8 w-8 self-start")}>
          <ChevronLeft size={16} />
        </button>
        {isLiked ? <LikedCover size={72} radius={14} /> : <Mosaic tracks={pl.tracks} size={72} radius={14} />}
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase">Playlist</div>
          <div className="flex items-center gap-1.5">
            <div className="truncate font-display text-[18px] font-semibold text-ink">{pl.name}</div>
            {!isLiked && (
              <button onClick={() => openDialog({ kind: "rename", id: pl.id, name: pl.name })} aria-label="Rename" title="Rename" className="text-ink-4 hover:text-ink-2">
                <Pencil size={12} />
              </button>
            )}
          </div>
          <div className="text-[11px] text-ink-3">{songs(pl.tracks.length)}{pl.tracks.length ? ` · ${len(pl.tracks.reduce((a, t) => a + t.duration, 0)).replace(/^(\d+):(\d+)$/, (_, m) => `${Math.round(Number(m))} min`)}` : ""}</div>
        </div>
        <div className="flex items-center gap-1.5">
          {!isLiked && (
            <button
              onClick={() => openDialog({ kind: "delete", id: pl.id, name: pl.name, count: pl.tracks.length })}
              aria-label="Delete playlist"
              title="Delete playlist"
              className={cx(iconBtn, "h-9 w-9 text-ink-3 hover:text-bad")}
            >
              <Trash2 size={14} />
            </button>
          )}
          <button disabled={!pl.tracks.length} onClick={() => playList(pl.tracks, ctx, 0, true)} aria-label="Shuffle" title="Shuffle" className={cx(iconBtn, "h-9 w-9 bg-white/8")}>
            <Shuffle size={14} />
          </button>
          <motion.button whileTap={{ scale: 0.92 }} disabled={!pl.tracks.length} onClick={() => playList(pl.tracks, ctx)} aria-label="Play" className="grid h-11 w-11 place-items-center rounded-full bg-[var(--accent)] text-black shadow-lg disabled:opacity-40">
            {playingThis ? <Equalizer playing color="#000" bars={3} height={13} /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
          </motion.button>
        </div>
      </div>
      <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2 [scrollbar-width:thin]">
        {!pl.tracks.length ? (
          <div className="px-2 py-8 text-center text-[11.5px] text-ink-3">{isLiked ? "Tap ♥ on any song to keep it here." : "Add songs with … on any song, from search, the player or Up next."}</div>
        ) : (
          pl.tracks.map((t, i) => (
            <Row
              key={t.key}
              t={t}
              playing={isPlaying(t)}
              lead={<span className="w-4 shrink-0 text-right text-[10.5px] text-ink-4 tabular-nums">{i + 1}</span>}
              onClick={() => playList(pl.tracks, ctx, i)}
              actions={
                <>
                  {!isLiked && (
                    <>
                      <button disabled={i === 0} onClick={(e) => (e.stopPropagation(), moveInPlaylist(pl.id, i, i - 1))} aria-label="Move up" className={cx(iconBtn, "h-7 w-7")}>
                        <ArrowUp size={12} />
                      </button>
                      <button disabled={i === pl.tracks.length - 1} onClick={(e) => (e.stopPropagation(), moveInPlaylist(pl.id, i, i + 1))} aria-label="Move down" className={cx(iconBtn, "h-7 w-7")}>
                        <ArrowDown size={12} />
                      </button>
                    </>
                  )}
                  <LikeButton t={t} size={13} />
                  {!isLiked && (
                    <button onClick={(e) => (e.stopPropagation(), removeFromPlaylist(pl.id, t.key))} aria-label="Remove from playlist" title="Remove from this playlist" className={cx(iconBtn, "h-8 w-8")}>
                      <X size={13} />
                    </button>
                  )}
                  <MoreButton t={t} />
                </>
              }
            />
          ))
        )}
      </div>
    </div>
  );
}

// ─── Mini player ─────────────────────────────────────────────────────────

function MiniSub({ t }: { t: Track }) {
  const ad = useMusic((s) => s.ad);
  return ad ? (
    <div className="flex items-center gap-1.5 text-[10.5px] text-ink-3">
      <AdBadge /> Starts after the ad
    </div>
  ) : (
    <div className="truncate text-[10.5px] text-ink-3">{who(t)}</div>
  );
}

function MiniPlayer() {
  const { current, status, session } = useMusic();
  const { pos, dur } = useTime();
  if (!session || !current) return null;
  return (
    <motion.div
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 20, opacity: 0 }}
      transition={spring}
      onClick={() => openScreen("player")}
      className="relative flex shrink-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-2xl bg-[#1a1a20] p-1.5 pr-2 ring-1 ring-white/[0.08] hover:bg-[#1f1f26]"
    >
      <Art t={current} size={38} radius={10} />
      <div className="min-w-0 flex-1">
        <Marquee text={current.title} className="text-[12px] font-semibold text-ink" />
        <MiniSub t={current} />
      </div>
      <LikeButton t={current} size={14} />
      <button onClick={(e) => (e.stopPropagation(), togglePlay())} aria-label={status === "playing" ? "Pause" : "Play"} className={cx(iconBtn, "h-8 w-8 text-ink")}>
        {status === "loading" ? <Loader2 size={15} className="animate-spin" /> : status === "playing" ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <button onClick={(e) => (e.stopPropagation(), void next())} aria-label="Next" className={cx(iconBtn, "h-8 w-8 text-ink")}>
        <SkipForward size={15} fill="currentColor" />
      </button>
      <div className="absolute right-3 bottom-0 left-3 h-[2px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-white/80" style={{ width: `${dur ? (pos / dur) * 100 : 0}%` }} />
      </div>
    </motion.div>
  );
}

// ─── Player ──────────────────────────────────────────────────────────────

/** The little "Ad" tag. */
function AdBadge() {
  return <span className="rounded-[5px] bg-[#f6c343] px-1 py-[1px] text-[9.5px] leading-none font-bold tracking-wide text-black">AD</span>;
}

function Progress() {
  const ad = useMusic((s) => s.ad);
  if (ad)
    return (
      <div className="mt-1 flex h-[30px] items-center gap-2 text-[11px] text-ink-3">
        <AdBadge /> Your song starts after this ad
      </div>
    );
  return <SongProgress />;
}

function SongProgress() {
  const { pos, dur } = useTime();
  const [drag, setDrag] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const at = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.left) / r.width));
  };
  const pct = drag ?? (dur ? pos / dur : 0);
  return (
    <div className="mt-1">
      <div
        ref={bar}
        onPointerDown={(e) => {
          if (!dur) return;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          setDrag(at(e.clientX));
        }}
        onPointerMove={(e) => drag !== null && setDrag(at(e.clientX))}
        onPointerUp={(e) => {
          if (drag === null) return;
          seek(at(e.clientX) * dur);
          setDrag(null);
        }}
        className="group relative flex h-4 cursor-pointer items-center"
      >
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/12">
          <div className="h-full rounded-full bg-white" style={{ width: `${pct * 100}%` }} />
        </div>
        <div className={cx("absolute h-3 w-3 -translate-x-1/2 rounded-full bg-white shadow transition-opacity group-hover:opacity-100", drag !== null ? "opacity-100" : "opacity-0")} style={{ left: `${pct * 100}%` }} />
      </div>
      <div className="flex justify-between text-[10px] text-ink-4 tabular-nums">
        <span>{len(drag !== null ? drag * dur : pos)}</span>
        <span>{len(dur)}</span>
      </div>
    </div>
  );
}

function Controls() {
  const { status, loading, ended } = useMusic();
  const playing = status === "playing";
  return (
    <div className="flex items-center justify-center gap-3">
      <motion.button whileTap={{ scale: 0.88 }} onClick={previous} aria-label="Previous" className={cx(iconBtn, "h-9 w-9 text-ink")}>
        <SkipBack size={18} fill="currentColor" />
      </motion.button>
      <motion.button whileTap={{ scale: 0.9 }} whileHover={{ scale: 1.05 }} onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} className="grid h-11 w-11 place-items-center rounded-full bg-white text-black shadow-[0_6px_20px_-6px_rgba(255,255,255,0.4)]">
        {status === "loading" && !ended ? <Loader2 size={18} className="animate-spin" /> : playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </motion.button>
      <motion.button whileTap={{ scale: 0.88 }} onClick={() => void next()} disabled={loading || ended} aria-label="Next" title="Next (before half way counts as a skip)" className={cx(iconBtn, "h-9 w-9 text-ink")}>
        <SkipForward size={18} fill="currentColor" />
      </motion.button>
    </div>
  );
}

/** "Up next | Lyrics": what the player's right side shows. */
function PanelTabs() {
  const panel = useMusic((s) => s.panel);
  const tab = (id: "next" | "lyrics", label: string) => (
    <button onClick={() => setPanel(id)} className={cx("relative h-7 rounded-full px-2.5 text-[12px] font-semibold transition-colors", panel === id ? "text-ink" : "text-ink-3 hover:text-ink-2")}>
      {panel === id && <motion.span layoutId="player-panel" transition={spring} className="absolute inset-0 rounded-full bg-white/10" />}
      <span className="relative flex items-center gap-1">
        {id === "lyrics" && <MicVocal size={12} />}
        {label}
      </span>
    </button>
  );
  return (
    <div className="-ml-1 flex items-center">
      {tab("next", "Up next")}
      {tab("lyrics", "Lyrics")}
    </div>
  );
}

function LyricsPanel() {
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="mb-1 flex items-center px-2">
        <PanelTabs />
      </div>
      <LyricsView />
    </div>
  );
}

function UpNext() {
  const { upNext, loading, error, queue, autoplay, ended, context } = useMusic();
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="mb-1 flex items-center justify-between gap-2 px-2">
        <PanelTabs />
        <button onClick={() => openDialog({ kind: "save" })} title="Save what you played, what's on and what's queued as a playlist" className="mr-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-ink-4 hover:bg-white/8 hover:text-ink-2">
          <ListPlus size={12} /> Save
        </button>
        <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-ink-2" title="When the queue runs out, keep playing songs close to what you played">
          Autoplay
          <Switch on={autoplay} onChange={setAutoplay} label="Autoplay" />
        </label>
      </div>
      {error && <div className="px-2 pb-1 text-[11px] text-bad">{error}</div>}
      <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2 [scrollbar-width:thin]">
        {ended && (
          <div className="mx-2 mb-2 rounded-xl bg-white/[0.05] px-3 py-2.5 text-[11.5px] text-ink-2">
            That's the end of {context?.title ?? "the queue"}. <button onClick={() => setAutoplay(true)} className="font-semibold text-[var(--accent-ink)] hover:underline">Keep going with Autoplay</button>
          </div>
        )}
        {queue.length > 0 && (
          <>
            <div className="flex items-center justify-between px-2 pt-0.5 pb-1">
              <span className="text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase">Next in queue</span>
              <button onClick={clearQueue} className="text-[10.5px] text-ink-4 hover:text-ink-2">
                Clear
              </button>
            </div>
            {queue.map((q, i) => (
              <Row
                key={q.track.key}
                t={q.track}
                onClick={() => void playFromQueue(i)}
                sub={
                  <>
                    <span className="text-ink-2">{q.from}</span> · {who(q.track)}
                  </>
                }
                actions={
                  <>
                    <LikeButton t={q.track} size={13} />
                    <button onClick={(e) => (e.stopPropagation(), removeFromQueue(i))} aria-label="Remove from queue" className={cx(iconBtn, "h-8 w-8")}>
                      <X size={13} />
                    </button>
                  </>
                }
              />
            ))}
          </>
        )}
        {autoplay && (
          <>
            <div className="flex items-center gap-1.5 px-2 pt-2 pb-1">
              <span className="text-[10.5px] font-semibold tracking-wide text-ink-4 uppercase">{queue.length ? "Then, Autoplay" : "Autoplay"} · similar songs</span>
              {loading && <Loader2 size={11} className="animate-spin text-ink-4" />}
            </div>
            <AnimatePresence initial={false}>
              {upNext.map((p) => (
                <motion.div key={p.track.key} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }}>
                  <Row
                    t={p.track}
                    onClick={() => void playNow(p.track)}
                    sub={
                      <>
                        <span className="text-[var(--accent-ink)]">{p.reason}</span> · {who(p.track)}
                      </>
                    }
                    actions={
                      <>
                        <LikeButton t={p.track} size={13} />
                        <button onClick={(e) => (e.stopPropagation(), notThis(p.track))} aria-label="Not this" title="Not this: never suggest it again" className={cx(iconBtn, "h-8 w-8")}>
                          <Ban size={13} />
                        </button>
                        <MoreButton t={p.track} />
                      </>
                    }
                  />
                </motion.div>
              ))}
            </AnimatePresence>
            {!upNext.length && !loading && <div className="px-2 py-4 text-center text-[11px] text-ink-4">Finding songs like this…</div>}
          </>
        )}
        {!autoplay && !queue.length && !ended && <div className="px-2 py-6 text-center text-[11px] text-ink-4">Nothing queued. Turn on Autoplay to keep going with similar songs.</div>}
      </div>
    </div>
  );
}

function PlayerScreen() {
  const { current, session, context, panel } = useMusic();
  if (!current || !session) return null;
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex h-7 shrink-0 items-center gap-1">
        <button onClick={goBack} aria-label="Back" title="Back" className={cx(iconBtn, "h-7 w-7")}>
          <ChevronDown size={16} />
        </button>
        <button
          onClick={() => context?.id && openPlaylist(context.id)}
          className={cx("flex min-w-0 flex-1 items-center justify-center gap-1.5 text-[10.5px] text-ink-3", context?.id && "hover:text-ink-2")}
        >
          <Companion size={22} />
          <span className="truncate">
            Playing from <span className="font-semibold text-ink-2">{context?.title ?? session.anchor.title}</span>
          </span>
        </button>
        <button onClick={endSession} title="Stop and clear what's playing" className="rounded-full px-2 py-1 text-[10.5px] font-medium text-ink-4 hover:bg-white/8 hover:text-ink-2">
          End
        </button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[184px_minmax(0,1fr)] gap-4">
        <div className="flex min-h-0 flex-col">
          <div className="relative mx-auto">
            {/* The cover underneath while the player loads; the player sits on top. */}
            <Art t={current} size={136} radius={16} className="absolute inset-0" />
            <PlayerSlot size={136} className="relative rounded-2xl" />
          </div>
          <div className="mt-2 flex items-center gap-0.5">
            <div className="min-w-0 flex-1">
              <Marquee text={current.title} className="text-[13.5px] font-semibold text-ink" />
              <div className="truncate text-[11px] text-ink-3">{who(current)}</div>
            </div>
            <LikeButton t={current} />
            <MoreButton t={current} />
          </div>
          <Progress />
          <Controls />
        </div>
        {panel === "lyrics" ? <LyricsPanel /> : <UpNext />}
      </div>
    </div>
  );
}

// ─── The view ────────────────────────────────────────────────────────────

function DiscoverView() {
  const screen = useMusic((s) => s.screen);
  const has = useMusic((s) => !!s.session);
  const searching = useMusic((s) => !!s.query.trim());
  const show = screen === "player" && has ? "player" : screen === "player" ? "home" : screen;
  const page = searching && show !== "player" ? "search" : show;
  // The mouse's back button and Alt+← go back, like in a browser. And, when you aren't typing:
  // Space plays / pauses, Shift+← → previous / next song, L likes it, Y shows the lyrics.
  useEffect(() => {
    const mouse = (e: PointerEvent) => e.button === 3 && (e.preventDefault(), goBack());
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName));
    const key = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "ArrowLeft") return void (e.preventDefault(), goBack());
      if (e.ctrlKey || e.altKey || e.metaKey || typing(e.target)) return;
      const m = useMusic.getState();
      const act = (f: () => void) => {
        e.preventDefault();
        e.stopPropagation();
        f();
      };
      if (e.key === " " && (m.session || m.last)) return act(togglePlay);
      if (e.shiftKey && e.key === "ArrowRight" && m.session) return act(() => void next());
      if (e.shiftKey && e.key === "ArrowLeft" && m.session) return act(previous);
      if (!e.shiftKey && (e.key === "l" || e.key === "L") && m.current && m.session) return act(() => toggleLike(m.current!));
      if (!e.shiftKey && (e.key === "y" || e.key === "Y") && m.session) return act(() => (openScreen("player"), setPanel(m.panel === "lyrics" ? "next" : "lyrics")));
    };
    window.addEventListener("pointerup", mouse);
    // Capture: before the island's own keys (plain arrows still switch tabs).
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerup", mouse);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  return (
    <div className="relative h-full overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        {show === "player" ? (
          <motion.div key="player" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={{ type: "spring", stiffness: 420, damping: 36 }} className="absolute inset-0">
            <PlayerScreen />
          </motion.div>
        ) : (
          <motion.div key="browse" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ type: "spring", stiffness: 420, damping: 36 }} className="absolute inset-0 flex flex-col gap-3">
            {page !== "playlist" && <TopBar />}
            <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2 [scrollbar-width:thin]">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div key={page} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.18 }} className="h-full">
                  {page === "search" ? <Results /> : page === "library" ? <Library /> : page === "playlist" ? <PlaylistScreen /> : <Home />}
                </motion.div>
              </AnimatePresence>
            </div>
            <AnimatePresence>{has && <MiniPlayer />}</AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
      <SongSheet />
      <Dialogs />
      <ImportDialog />
    </div>
  );
}

/** On the closed notch: what's on, from Discover. */
function useDiscoverActivity() {
  const current = useMusic((s) => s.current);
  const status = useMusic((s) => s.status);
  const has = useMusic((s) => !!s.session);
  const ad = useMusic((s) => s.ad);
  if (!has || !current || (status !== "playing" && status !== "loading")) return null;
  return {
    priority: 45,
    width: 290,
    opens: "discover",
    left: <Art t={current} size={22} radius={7} />,
    center: ad ? (
      <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
        <AdBadge /> {current.title} next
      </span>
    ) : (
      <Marquee text={current.title} className="max-w-[170px] text-[12px] font-medium text-ink-2" />
    ),
    right: <Equalizer playing={status === "playing"} bars={4} height={13} />,
  };
}

export const discoverModule: IslandModule = {
  id: "discover",
  title: "Discover",
  icon: Sparkle,
  size: { w: 640, h: 440 },
  View: DiscoverView,
  useActivity: useDiscoverActivity,
  description: "A songs app: search and play, playlists, Liked songs, and Autoplay that stays close to what you played and learns your taste.",
};
