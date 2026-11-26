import { AnimatePresence, motion } from "motion/react";
import { Music2, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type MediaState } from "../../lib/bridge";
import { formatDuration } from "../../lib/util";
import { changeVolume, livePosition, useLive } from "../../state/live";
import { useSettings } from "../../state/settings";
import { Empty, Equalizer, IconButton, Marquee, Slider, bouncy } from "../../ui/primitives";
import type { IslandModule } from "../types";
import { mediaAction, ownMedia, useMusic } from "../../state/music";
import { sharpArt } from "../../music/sources/ytm";

export function appName(appId: string) {
  // Discover's own player runs in this app's web view, which Windows reports as Edge's.
  if (ownMedia(appId)) return "Discover";
  const id = appId.toLowerCase();
  if (id.includes("spotify")) return "Spotify";
  if (id.includes("chrome")) return "Chrome";
  if (id.includes("msedge") || id.includes("edge")) return "Edge";
  if (id.includes("firefox")) return "Firefox";
  if (id.includes("zunemusic") || id.includes("media player")) return "Media Player";
  if (id.includes("applemusic") || id.includes("apple")) return "Apple Music";
  if (id.includes("vlc")) return "VLC";
  if (id.includes("brave")) return "Brave";
  if (id.includes("opera")) return "Opera";
  if (id.includes("youtube")) return "YouTube Music";
  if (id.includes("tidal")) return "TIDAL";
  if (id.includes("deezer")) return "Deezer";
  const tail = appId.split(/[\\/!]/).pop() ?? appId;
  return tail.replace(/\.exe$/i, "") || "Media";
}

export function useMediaProgress(m: MediaState | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!m?.playing) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [m?.playing, m?.sampledAt]);
  if (!m) return { pos: 0, pct: 0 };
  const pos = livePosition(m, now);
  return { pos, pct: m.durationMs ? pos / m.durationMs : 0 };
}

/** The video id in a YouTube address ("youtube.com/watch?v=…", "youtu.be/…", shorts, music). */
function youtubeId(url?: string | null) {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m?.[1] ?? null;
}

const sharpCache = new Map<string, Promise<string | null>>();
/** Tries YouTube's full-size thumbnails; a missing one comes back as a tiny placeholder, so check the size. */
function loadSharp(id: string) {
  if (!sharpCache.has(id)) {
    const tryOne = (name: string) =>
      new Promise<string | null>((resolve) => {
        const url = `https://i.ytimg.com/vi/${id}/${name}.jpg`;
        const img = new Image();
        img.onload = () => resolve(img.naturalWidth >= 600 ? url : null);
        img.onerror = () => resolve(null);
        img.src = url;
      });
    sharpCache.set(id, tryOne("maxresdefault").then((u) => u ?? tryOne("sddefault")));
  }
  return sharpCache.get(id)!;
}

/**
 * Browsers hand Windows a tiny thumbnail (about 150px), which looks soft at this size. For a
 * YouTube tab we fetch the video's full-size thumbnail instead (only with link previews on,
 * since it's a network request); otherwise the app's own artwork.
 */
export function useSharpArtwork(m: MediaState | null) {
  const allowed = useSettings((s) => s.linkPreviews);
  const id = allowed ? youtubeId(m?.sourceUrl) : null;
  const [sharp, setSharp] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void loadSharp(id).then((url) => alive && setSharp({ id, url }));
    return () => {
      alive = false;
    };
  }, [id]);
  // Discover's own song: its full-size cover (what Windows gets from the player is tiny).
  const own = useMusic((s) => (ownMedia(m?.appId) ? sharpArt(s.current?.art) : null));
  return own || (id && sharp?.id === id && sharp.url) || m?.artwork || null;
}

export function Artwork({ src, size, radius = 12, playing }: { src: string | null; size: number; radius?: number; playing?: boolean }) {
  return (
    <motion.div
      animate={{ scale: playing === false ? 0.92 : 1 }}
      transition={bouncy}
      className="relative shrink-0 overflow-hidden bg-white/8"
      style={{ width: size, height: size, borderRadius: radius }}
    >
      <AnimatePresence mode="popLayout">
        {src ? (
          <motion.img
            key={src.slice(-64)}
            src={src}
            draggable={false}
            initial={{ opacity: 0, scale: 1.1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <motion.div key="ph" className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[var(--accent)]/50 to-white/5 text-white/80">
            <Music2 size={size * 0.42} />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 ring-1 ring-white/10 ring-inset" style={{ borderRadius: radius }} />
    </motion.div>
  );
}

function Seek({ m }: { m: MediaState }) {
  const { pos, pct } = useMediaProgress(m);
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? pct;
  return (
    <div>
      {m.canSeek ? (
        <div
          onPointerUp={() => {
            if (scrub !== null) void mediaAction("seek", scrub * m.durationMs);
            setTimeout(() => setScrub(null), 300);
          }}
        >
          <Slider value={shown} onChange={setScrub} color="rgb(255 255 255 / 0.92)" label="Seek" />
        </div>
      ) : (
        <div className="flex h-5 items-center">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
            <div className="h-full rounded-full bg-white/90 transition-[width] duration-300" style={{ width: `${shown * 100}%` }} />
          </div>
        </div>
      )}
      <div className="tabular mt-0.5 flex justify-between text-[10.5px] text-ink-3">
        <span>{formatDuration(scrub !== null ? scrub * m.durationMs : pos)}</span>
        <span>{m.durationMs ? `-${formatDuration(m.durationMs - pos)}` : "--:--"}</span>
      </div>
    </div>
  );
}

function VolumeRow() {
  const vol = useLive((s) => s.volume);
  const Icon = vol.muted || vol.level === 0 ? VolumeX : vol.level < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-2">
      <IconButton
        label={vol.muted ? "Unmute" : "Mute"}
        size="sm"
        onClick={() => {
          const muted = !vol.muted;
          useLive.setState({ volume: { ...vol, muted } });
          void api.setMute(muted);
        }}
      >
        <Icon size={15} />
      </IconButton>
      <Slider className="w-full" value={vol.muted ? 0 : vol.level} onChange={changeVolume} color="rgb(255 255 255 / 0.6)" label="Volume" />
      <span className="tabular w-7 text-right text-[10.5px] text-ink-3">{Math.round((vol.muted ? 0 : vol.level) * 100)}</span>
    </div>
  );
}

export function Transport({ m, size = "md" }: { m: MediaState; size?: "sm" | "md" }) {
  const big = size === "md";
  return (
    <div className="flex items-center justify-center gap-1">
      <IconButton label="Previous" size={big ? "lg" : "sm"} disabled={!(m.canPrev || ownMedia(m.appId))} onClick={() => void mediaAction("prev")}>
        <SkipBack size={big ? 20 : 14} fill="currentColor" />
      </IconButton>
      <IconButton label={m.playing ? "Pause" : "Play"} size={big ? "lg" : "sm"} tone="solid" className={big ? "!h-12 !w-12" : ""} onClick={() => void mediaAction("toggle")}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={String(m.playing)} initial={{ scale: 0.4, opacity: 0, rotate: -40 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }} transition={bouncy}>
            {m.playing ? <Pause size={big ? 22 : 14} fill="currentColor" /> : <Play size={big ? 22 : 14} fill="currentColor" className="translate-x-[1px]" />}
          </motion.span>
        </AnimatePresence>
      </IconButton>
      <IconButton label="Next" size={big ? "lg" : "sm"} disabled={!(m.canNext || ownMedia(m.appId))} onClick={() => void mediaAction("next")}>
        <SkipForward size={big ? 20 : 14} fill="currentColor" />
      </IconButton>
    </div>
  );
}

/** Previous · play/pause · next, with the big white play button in the middle. */
function BigTransport({ m }: { m: MediaState }) {
  const side = "grid h-11 w-11 place-items-center rounded-full text-ink-2 transition-colors hover:bg-white/[0.08] hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex items-center justify-center gap-5">
      <motion.button whileTap={{ scale: 0.88 }} title="Previous" disabled={!(m.canPrev || ownMedia(m.appId))} onClick={() => void mediaAction("prev")} className={side}>
        <SkipBack size={21} fill="currentColor" />
      </motion.button>
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.92 }}
        title={m.playing ? "Pause" : "Play"}
        onClick={() => void mediaAction("toggle")}
        className="grid h-14 w-14 place-items-center rounded-full bg-ink text-black shadow-[0_10px_30px_-8px_rgb(0_0_0/0.8)] transition-colors hover:bg-white"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={String(m.playing)} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={bouncy}>
            {m.playing ? <Pause size={23} fill="currentColor" /> : <Play size={23} fill="currentColor" className="translate-x-[2px]" />}
          </motion.span>
        </AnimatePresence>
      </motion.button>
      <motion.button whileTap={{ scale: 0.88 }} title="Next" disabled={!(m.canNext || ownMedia(m.appId))} onClick={() => void mediaAction("next")} className={side}>
        <SkipForward size={21} fill="currentColor" />
      </motion.button>
    </div>
  );
}

function MediaView() {
  const m = useLive((s) => s.media);
  const sharp = useSharpArtwork(m);
  const { npBackdrop, npSeek, npVolume, npBars } = useSettings();
  const art = sharp;
  if (!m) {
    return (
      <Empty icon={<Music2 size={20} />} title="Nothing playing" hint="Play something in Spotify, your browser, or any app that shows in the Windows media flyout.">
        <VolumeRowWrap />
      </Empty>
    );
  }
  return (
    <div className="relative isolate h-full overflow-hidden rounded-[22px] [contain:paint]" style={{ boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.05)" }}>
      {/* the artwork, blurred, as the backdrop: every track sets its own mood */}
      {/* no cover art: a soft glow in the accent colour instead */}
      {!art && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-700"
          style={{ background: "radial-gradient(70% 90% at 20% 40%, color-mix(in oklab, var(--accent) calc(40% * var(--glow, 1)), transparent), transparent)", opacity: m.playing ? 0.8 : 0.4 }}
        />
      )}
      <AnimatePresence>
        {art && npBackdrop && (
          <motion.img
            key={art.slice(-64)}
            src={art}
            draggable={false}
            initial={{ opacity: 0 }}
            animate={{ opacity: m.playing ? 0.55 : 0.3 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
            className="pointer-events-none absolute -inset-[30%] h-[160%] w-[160%] max-w-none object-cover blur-[60px] saturate-150"
          />
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(105deg, rgb(8 8 10 / 0.35) 0%, rgb(8 8 10 / 0.72) 55%, rgb(8 8 10 / 0.86) 100%)" }} />

      <div className="relative flex h-full items-center gap-7 px-7">
        <motion.div animate={{ scale: m.playing ? 1 : 0.94 }} transition={bouncy} className="shrink-0 rounded-[22px] shadow-[0_24px_50px_-14px_rgb(0_0_0/0.9)]">
          <Artwork src={art} size={196} radius={22} />
        </motion.div>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.09] py-1 pr-2.5 pl-2 text-[11px] font-semibold text-ink-2 ring-1 ring-white/[0.08] backdrop-blur-md">
              {npBars && <Equalizer playing={m.playing} bars={3} height={10} />}
              {appName(m.appId)}
            </span>
            <h2 className="mt-2.5 line-clamp-2 font-display text-[21px] leading-[1.2] font-semibold tracking-tight text-ink" title={m.title || undefined}>
              {m.title || "Unknown title"}
            </h2>
            {(m.artist || m.album) && <div className="mt-1 truncate text-[13px] text-ink-2">{[m.artist, m.album].filter(Boolean).join(" · ")}</div>}
          </div>
          {npSeek && <Seek m={m} />}
          <BigTransport m={m} />
          {npVolume && (
            <div className="mx-auto w-full max-w-[260px]">
              <VolumeRow />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function VolumeRowWrap() {
  return (
    <div className="mt-3 w-56">
      <VolumeRow />
    </div>
  );
}

function useMediaActivity() {
  const m = useLive((s) => s.media);
  // Settings → Now playing: what the closed island shows.
  const { npInPill, npPillTitle, npBars, npWhenPaused } = useSettings();
  // Discover's own player shows up as system media too; it has its own card.
  const own = ownMedia(m?.appId);
  if (!m || own || (!m.playing && !m.title) || !npInPill || (!m.playing && !npWhenPaused)) return null;
  return {
    priority: m.playing ? 40 : 10,
    width: npPillTitle ? (m.playing ? 290 : 250) : 170,
    opens: "media",
    left: <Artwork src={m.artwork} size={22} radius={7} playing={m.playing} />,
    center: npPillTitle ? <MiniTitle m={m} /> : undefined,
    right: npBars ? <Equalizer playing={m.playing} bars={4} height={13} /> : undefined,
  };
}

function MiniTitle({ m }: { m: MediaState }) {
  return <Marquee text={m.title} className="max-w-[170px] text-[12px] font-medium text-ink-2" />;
}

export const mediaModule: IslandModule = {
  id: "media",
  title: "Now Playing",
  icon: Music2,
  size: { w: 640, h: 246 },
  View: MediaView,
  useActivity: useMediaActivity,
  description: "Track info, artwork, seek & transport for any app in the Windows media flyout.",
};
