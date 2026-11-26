/**
 * Discover: a songs app in the notch. Search, play, playlists, a queue, Liked songs, and an
 * Autoplay that keeps going with songs close to what you played. This store wires the pieces
 * together; nothing about ranking lives here:
 *
 *   src/music/sources/ytm.ts   where songs and radios come from (YouTube Music)
 *   src/music/engine/          what plays next, and why
 *   src/music/taste.ts         what you like, kept across restarts
 *   src/music/player.ts        YouTube's embedded player (plays the song)
 *
 * What plays next: the queue first (a playlist you started, songs you added), then, with
 * Autoplay on, the engine's picks. What a song's end means: played to the end (or past half) →
 * "finished", more like it; moved on before half → "skipped", less like it; couldn't play →
 * nothing learned, next one.
 */
import { create } from "zustand";
import { api } from "../lib/bridge";
import { persist } from "../lib/persist";
import { faceReact } from "./face";
import { showActivity } from "./activities";
import { useLive } from "./live";
import { RadioSession, type Outcome, type Pick, type SessionSnapshot } from "../music/engine/session";
import { youTubeMusic } from "../music/sources/ytm";
import { affinity, emptyTaste, fade, heardAgo, isBlocked, learn, type Taste } from "../music/taste";
import type { PlayerStatus, YouTubePlayer } from "../music/player";
import type { MusicSource, RemoteList, Track } from "../music/types";

const source: MusicSource = youTubeMusic(async (endpoint, body) => JSON.parse(await api.musicApi(endpoint, body)));
export const SOURCE_NAME = source.name;

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  created: number;
}

/** A song waiting its turn, and where it came from ("Road trip", "Added by you"). */
export interface Queued {
  track: Track;
  from: string;
}

/** What you're playing from, for "Playing from …". */
export interface PlayContext {
  kind: "song" | "playlist" | "liked";
  title: string;
  id?: string;
}

export type Screen = "home" | "library" | "playlist" | "player";

interface MusicState {
  // Search
  query: string;
  results: Track[];
  searching: boolean;
  // Where you are in Discover
  screen: Screen;
  /** Screens to go back to (newest last). Home and Library start it afresh. */
  nav: Screen[];
  /** The playlist open on the playlist screen ("liked" for Liked songs). */
  openList: string | null;
  /** The song the "add to…" sheet is for. */
  sheetFor: Track | null;
  /** The player's right side: what's next, or the words. */
  panel: "next" | "lyrics";
  // Charts and lists the source keeps
  chartCountry: string;
  /** You picked the country (else it follows your time zone). */
  chartPicked: boolean;
  charts: RemoteList[];
  chartsFor: string;
  /** A chart or public playlist open on the playlist screen (its id is `yt:<id>` there). */
  remote: { id: string; title: string; art?: string; tracks: Track[]; loading: boolean; error: string | null } | null;
  error: string | null;
  // What's playing
  session: RadioSession | null;
  context: PlayContext | null;
  current: Track | null;
  queue: Queued[];
  /** The engine's picks for after the queue (shown only with Autoplay on). */
  upNext: Pick[];
  history: { track: Track; outcome: Outcome }[];
  /** The queue ran out with Autoplay off. */
  ended: boolean;
  loading: boolean;
  /** YouTube is playing an ad before (or in) the song. */
  ad: boolean;
  // Playback
  status: PlayerStatus;
  /** Last known position (s), saved so a restart resumes where you were. */
  lastPos: number;
  volume: number;
  // Kept across restarts
  autoplay: boolean;
  taste: Taste;
  liked: Track[];
  playlists: Playlist[];
  /** Songs you started from, newest first. */
  recent: Track[];
  last: SessionSnapshot | null;
}

export const useMusic = create<MusicState>(() => ({
  query: "",
  results: [],
  searching: false,
  screen: "home",
  nav: [],
  openList: null,
  sheetFor: null,
  panel: "next",
  chartCountry: defaultCountry(),
  chartPicked: false,
  charts: [],
  chartsFor: "",
  remote: null,
  error: null,
  session: null,
  context: null,
  current: null,
  queue: [],
  upNext: [],
  history: [],
  ended: false,
  loading: false,
  ad: false,
  status: "idle",
  lastPos: 0,
  volume: 80,
  autoplay: true,
  taste: emptyTaste(),
  liked: [],
  playlists: [],
  recent: [],
  last: null,
}));

/** The country for charts: from Windows' region ("en-IN" → IN), else the US. */
function defaultCountry() {
  // The time zone says where you are; the language often doesn't (Windows in India is en-US).
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  const ZONES: [RegExp, string][] = [
    [/^Asia\/(Kolkata|Calcutta)$/, "IN"],
    [/^Europe\/London$/, "GB"],
    [/^Asia\/Dubai$/, "AE"],
    [/^Asia\/Singapore$/, "SG"],
    [/^Asia\/Tokyo$/, "JP"],
    [/^Asia\/Seoul$/, "KR"],
    [/^Europe\/Berlin$/, "DE"],
    [/^Europe\/Paris$/, "FR"],
    [/^America\/Sao_Paulo$/, "BR"],
    [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax)$/, "CA"],
    [/^Australia\//, "AU"],
    [/^America\//, "US"],
  ];
  const z = ZONES.find(([re]) => re.test(tz));
  if (z) return z[1];
  const m = (navigator.language || "").match(/-([A-Z]{2})$/i);
  return m ? m[1].toUpperCase() : "US";
}

export const hydrateMusic = () =>
  persist(useMusic, {
    key: "music",
    version: 1,
    pick: (s) => ({
      taste: s.taste,
      liked: s.liked,
      playlists: s.playlists,
      recent: s.recent,
      last: s.last,
      lastPos: s.lastPos,
      volume: s.volume,
      autoplay: s.autoplay,
      queue: s.queue,
      context: s.context,
      chartPick: s.chartPicked ? s.chartCountry : null,
      panel: s.panel,
    }),
    // chartCountry: an old automatic guess; only a picked one (chartPick) is kept.
    apply: ({ chartPick, chartCountry: _guess, ...d }: any) => ({ ...d, ...(chartPick ? { chartCountry: chartPick, chartPicked: true } : {}), taste: fade(d.taste ?? emptyTaste()), autoplay: d.autoplay ?? true, playlists: d.playlists ?? [], queue: d.queue ?? [], context: d.context ?? null }),
  });

const tasteView = {
  affinity: (t: Track) => affinity(useMusic.getState().taste, t),
  blocked: (t: Track) => isBlocked(useMusic.getState().taste, t),
  heardAgo: (t: Track) => heardAgo(useMusic.getState().taste, t),
};

const friendly = (e: unknown) => {
  const s = String(e);
  return /reach|network|dns|timed out|connection/i.test(s) ? "Couldn't reach YouTube Music. Check your connection." : s.replace(/^Error:\s*/, "");
};

// ─── The player ──────────────────────────────────────────────────────────

let player: YouTubePlayer | null = null;
/** Called by PlayerHost once its element exists. */
export function attachPlayer(p: YouTubePlayer) {
  player = p;
  p.setVolume(useMusic.getState().volume);
  // The keyboard's media keys (and Windows' media flyout) drive Discover like any player.
  try {
    navigator.mediaSession.setActionHandler("nexttrack", () => void next());
    navigator.mediaSession.setActionHandler("previoustrack", () => previous());
  } catch {}
}

/**
 * The system media buttons (Now playing, the quick bar, shortcuts). When what's playing is
 * Discover's own player they drive Discover, so Next and Previous work there too.
 */
export function mediaAction(action: "toggle" | "play" | "pause" | "next" | "prev" | "seek", value?: number) {
  const m = useMusic.getState();
  // Nothing else is playing and Discover has something to pick up: Play resumes it.
  if ((action === "toggle" || action === "play") && !useLive.getState().media && (m.session || m.last) && m.status !== "playing") return Promise.resolve(togglePlay());
  if (m.session && (m.status === "playing" || m.status === "paused" || m.status === "loading")) {
    if (action === "next") return next();
    if (action === "prev") return Promise.resolve(previous());
    if (action === "toggle") return Promise.resolve(togglePlay());
    if (action === "play") return Promise.resolve(player?.play());
    if (action === "pause") return Promise.resolve(player?.pause());
    if (action === "seek" && value !== undefined) return Promise.resolve(player?.seek(value / 1000));
  }
  return api.media(action, value);
}

/** Whether the system media Windows reports is Discover's own player (this app's web view). */
export function ownMedia(appId?: string | null) {
  return !!appId && /msedgewebview2|my-island|my island/i.test(appId) && !!useMusic.getState().session;
}

/** Songs in a row that couldn't play: past a few, stop instead of spinning through the queue. */
let unplayable = 0;

/** When the music stopped moving (paused, stopped), for closing an idle player. */
let quietSince = Date.now();

export function onPlayerStatus(s: PlayerStatus) {
  useMusic.setState({ status: s });
  if (s === "playing") unplayable = 0;
  if (s === "playing" || s === "loading") quietSince = Infinity;
  else if (quietSince === Infinity) {
    quietSince = Date.now();
    // Remember the spot, so a player closed while idle picks up right here.
    if (s === "paused") useMusic.setState({ lastPos: Math.floor(playerTime().pos) });
  }
  // An ad ending isn't the song ending.
  if (s === "ended" && !useMusic.getState().ended && !useMusic.getState().ad) void step("finished");
}

export function onPlayerError(_code: number) {
  if (++unplayable >= 5) {
    unplayable = 0;
    player?.stop();
    return useMusic.setState({ error: "Several songs in a row couldn't play here. Try another song." });
  }
  void step("unavailable");
}

// ─── Search ──────────────────────────────────────────────────────────────

let searchId = 0;
export async function searchMusic(q: string) {
  const query = q.trim();
  useMusic.setState({ query: q });
  if (!query) return useMusic.setState({ results: [] });
  const id = ++searchId;
  useMusic.setState({ searching: true, error: null });
  try {
    const results = await source.search(query);
    if (id === searchId) useMusic.setState({ results });
  } catch (e) {
    if (id === searchId) useMusic.setState({ error: friendly(e), results: [] });
  } finally {
    if (id === searchId) useMusic.setState({ searching: false });
  }
}

export const clearSearch = () => useMusic.setState({ query: "", results: [] });

// ─── Starting things ─────────────────────────────────────────────────────

function sync(s: RadioSession) {
  if (useMusic.getState().session !== s) return;
  const queued = new Set(useMusic.getState().queue.map((q) => q.track.key));
  useMusic.setState({ current: s.current, upNext: s.upNext(15 + queued.size).filter((p) => !queued.has(p.track.key)).slice(0, 15), history: [...s.history], last: s.snapshot() });
}

/** Fetch the engine's picks if they'll be needed (Autoplay on), quietly. */
async function warm(s: RadioSession) {
  if (!useMusic.getState().autoplay) return;
  try {
    await s.fill();
    sync(s);
  } catch (e) {
    useMusic.setState({ error: friendly(e) });
  } finally {
    if (useMusic.getState().session === s) useMusic.setState({ loading: false });
  }
}

function begin(first: Track, queue: Queued[], context: PlayContext) {
  const s = new RadioSession(source, first, undefined, tasteView);
  useMusic.setState({ session: s, context, current: first, queue, upNext: [], history: [], ended: false, loading: useMusic.getState().autoplay, error: null, lastPos: 0, last: s.snapshot() });
  go("player");
  unplayable = 0;
  void player?.load(first.id);
  void warm(s);
  faceReact("happy", 1300, "excited");
}

/** Plays a song, and (with Autoplay on) songs like it after it. */
export function startFrom(t: Track) {
  const recent = [t, ...useMusic.getState().recent.filter((r) => r.key !== t.key)].slice(0, 12);
  useMusic.setState({ recent });
  begin(t, [], { kind: "song", title: t.title });
}

/** Plays a list (a playlist, Liked songs) from `index`, in order or shuffled; Autoplay carries on after it. */
export function playList(tracks: Track[], context: PlayContext, index = 0, shuffle = false) {
  if (!tracks.length) return;
  let order = tracks.slice(index);
  if (shuffle) {
    order = [...tracks];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  const [first, ...rest] = order;
  begin(first, rest.map((track) => ({ track, from: context.title })), context);
}

/** Picks the last session up again after a restart. */
export async function resumeLast(play = true) {
  const { last, lastPos, session } = useMusic.getState();
  if (session) {
    if (play) player?.play();
    return go("player");
  }
  if (!last) return;
  const s = RadioSession.restore(source, last, undefined, tasteView);
  useMusic.setState({ session: s, current: s.current, history: [...s.history], ended: false, loading: useMusic.getState().autoplay, error: null });
  go("player");
  void player?.load(s.current.id, play, Math.max(0, lastPos - 2));
  void warm(s);
}

// ─── Moving on ───────────────────────────────────────────────────────────

async function step(outcome: Outcome, to?: Track) {
  const st = useMusic.getState();
  const s = st.session;
  if (!s) return;
  // Stopped at the end of the queue: just play what was asked for.
  if (st.ended) {
    if (!to) return;
    s.current = to;
    useMusic.setState({ ended: false, current: to, lastPos: 0 });
    void player?.load(to.id);
    return sync(s);
  }
  const t = s.current;
  if (outcome === "finished" || outcome === "skipped") useMusic.setState({ taste: learn(st.taste, t, outcome) });
  if (outcome === "skipped") faceReact("wink", 900);
  // The queue goes first: the song asked for, else the next one waiting.
  let queue = st.queue;
  if (to) {
    const k = to.key;
    queue = queue.filter((q) => q.track.key !== k);
  }
  else if (queue.length) [to, queue] = [queue[0].track, queue.slice(1)];
  useMusic.setState({ queue, loading: true, lastPos: 0 });
  try {
    const next = await s.advance(outcome, to, st.autoplay);
    if (useMusic.getState().session !== s) return;
    sync(s);
    if (next) void player?.load(next.id);
    else {
      // Nothing queued and Autoplay off: stop here (the last song stays on screen).
      player?.stop();
      useMusic.setState({ ended: true, status: "ended", current: t });
    }
    setTimeout(() => sync(s), 2000);
  } catch (e) {
    useMusic.setState({ error: friendly(e) });
  } finally {
    useMusic.setState({ loading: false });
  }
}

/** How far into the current song (0…1). */
function progress() {
  const t = player?.time();
  return t && t.dur ? t.pos / t.dur : 0;
}
// During an ad, moving on says nothing about the song.
const verdict = (): Outcome => (useMusic.getState().ad ? "moved" : progress() >= 0.5 ? "finished" : "skipped");

/** Next: past half counts as heard, before that as a skip. */
export const next = () => step(verdict());

/** Back: to the start of this song, or (in the first seconds) to the one before. */
export function previous() {
  const s = useMusic.getState().session;
  if (!s) return;
  if ((player?.time().pos ?? 0) > 4) return player?.seek(0);
  const cur = s.current;
  const prev = s.back();
  if (!prev) return player?.seek(0);
  // The song you went back from comes next again.
  useMusic.setState({ queue: [{ track: cur, from: useMusic.getState().context?.title ?? "Up next" }, ...useMusic.getState().queue], ended: false });
  sync(s);
  void player?.load(prev.id);
}

/** Jump to a song in Autoplay's list. What's playing counts by how much of it you heard. */
export const playNow = (t: Track) => step(verdict(), t);

/** Jump to a song in the queue: the ones before it are skipped over (not counted as skips). */
export function playFromQueue(i: number) {
  const q = useMusic.getState().queue;
  if (!q[i]) return;
  useMusic.setState({ queue: q.slice(i) });
  return step(verdict(), q[i].track);
}

export function togglePlay() {
  const { status, session, last, ended, current } = useMusic.getState();
  if (!session && last) return void resumeLast(true);
  if (ended && current) {
    useMusic.setState({ ended: false });
    return void player?.load(current.id);
  }
  // The player was closed while idle (to free memory): a new one, where you were.
  if (session && current && player && !player.loaded) return void player.load(current.id, true, Math.max(0, useMusic.getState().lastPos - 1));
  if (status === "playing") player?.pause();
  else player?.play();
}

export const seek = (sec: number) => player?.seek(sec);
export function setVolume(v: number) {
  player?.setVolume(v);
  useMusic.setState({ volume: Math.round(v) });
}
export const playerTime = () => player?.time() ?? { pos: 0, dur: 0 };

/** Autoplay: when the queue runs out, keep going with songs close to what you played. */
export function setAutoplay(on: boolean) {
  useMusic.setState({ autoplay: on });
  const { session, ended } = useMusic.getState();
  if (on && session) {
    void warm(session);
    // Stopped at the end: carry straight on.
    if (ended) {
      useMusic.setState({ ended: false });
      void (async () => {
        await session.fill();
        const n = session.upNext(1)[0]?.track;
        if (n) void step("finished", n);
      })();
    }
  }
}

// ─── Queue ───────────────────────────────────────────────────────────────

/** Right after the current song. Nothing playing: plays it now. */
export function playNext(t: Track) {
  if (!useMusic.getState().session) return startFrom(t);
  useMusic.setState({ queue: [{ track: t, from: "Added by you" }, ...useMusic.getState().queue.filter((q) => q.track.key !== t.key)] });
  const s = useMusic.getState().session;
  if (s) sync(s);
}

/** At the end of the queue. Nothing playing: plays it now. */
export function addToQueue(t: Track) {
  if (!useMusic.getState().session) return startFrom(t);
  useMusic.setState({ queue: [...useMusic.getState().queue.filter((q) => q.track.key !== t.key), { track: t, from: "Added by you" }] });
  const s = useMusic.getState().session;
  if (s) sync(s);
}

export function removeFromQueue(i: number) {
  useMusic.setState({ queue: useMusic.getState().queue.filter((_, k) => k !== i) });
  const s = useMusic.getState().session;
  if (s) sync(s);
}

export const clearQueue = () => useMusic.setState({ queue: [] });

// ─── Likes and "not this" ────────────────────────────────────────────────

/** Never this song again (in any session), and a little less of its artist. */
export function notThis(t: Track) {
  const s = useMusic.getState().session;
  useMusic.setState({ taste: learn(useMusic.getState().taste, t, "blocked") });
  faceReact("think", 1100, "curious");
  if (!s) return;
  s.notThis(t);
  sync(s);
  setTimeout(() => sync(s), 1500);
}

export const isLiked = (t: Track | null, liked = useMusic.getState().liked) => !!t && liked.some((l) => l.key === t.key);

/** Heart: a strong "more like this", and it goes in Liked songs. */
export function toggleLike(t: Track) {
  const { liked, taste } = useMusic.getState();
  if (isLiked(t, liked)) return useMusic.setState({ liked: liked.filter((l) => l.key !== t.key) });
  useMusic.setState({ liked: [t, ...liked].slice(0, 1000), taste: learn(taste, t, "liked") });
  faceReact("love", 1500, "love");
}

// ─── Playlists ───────────────────────────────────────────────────────────

const newId = () => `pl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const setLists = (f: (p: Playlist[]) => Playlist[]) => useMusic.setState({ playlists: f(useMusic.getState().playlists) });

/** A new playlist (with a first song, if given). Returns its id. */
export function createPlaylist(name: string, first?: Track): string {
  const id = newId();
  const n = name.trim() || `Playlist ${useMusic.getState().playlists.length + 1}`;
  setLists((p) => [{ id, name: n, tracks: first ? [first] : [], created: Date.now() }, ...p]);
  faceReact("happy", 1300, "proud");
  return id;
}

export const renamePlaylist = (id: string, name: string) => name.trim() && setLists((p) => p.map((l) => (l.id === id ? { ...l, name: name.trim() } : l)));

/** Deletes a playlist; returns a function that brings it back. */
export function deletePlaylist(id: string): () => void {
  const before = useMusic.getState().playlists;
  setLists((p) => p.filter((l) => l.id !== id));
  // Not back to a page that's gone.
  const { screen, openList, nav } = useMusic.getState();
  if (screen === "playlist" && openList === id) useMusic.setState({ screen: "library", nav: nav.filter((s) => s !== "playlist") });
  return () => useMusic.setState({ playlists: before });
}

/** What you've played this time, what's on, and what's queued, as a new playlist. Returns its id. */
export function saveAsPlaylist(name: string): string | null {
  const { history, current, queue } = useMusic.getState();
  const seen = new Set<string>();
  const tracks = [...history.filter((h) => h.outcome !== "unavailable").map((h) => h.track), ...(current ? [current] : []), ...queue.map((q) => q.track)].filter((t) => !seen.has(t.key) && seen.add(t.key));
  if (!tracks.length) return null;
  const id = createPlaylist(name);
  setLists((p) => p.map((l) => (l.id === id ? { ...l, tracks } : l)));
  return id;
}

/** Adds a song (once: a song already there stays where it is). Returns false if it was there. */
export function addToPlaylist(id: string, t: Track): boolean {
  const l = useMusic.getState().playlists.find((x) => x.id === id);
  if (!l || l.tracks.some((x) => x.key === t.key)) return false;
  setLists((p) => p.map((x) => (x.id === id ? { ...x, tracks: [...x.tracks, t] } : x)));
  return true;
}

export const removeFromPlaylist = (id: string, key: string) => setLists((p) => p.map((l) => (l.id === id ? { ...l, tracks: l.tracks.filter((t) => t.key !== key) } : l)));

export function moveInPlaylist(id: string, from: number, to: number) {
  setLists((p) =>
    p.map((l) => {
      if (l.id !== id) return l;
      const t = [...l.tracks];
      const [x] = t.splice(from, 1);
      t.splice(Math.max(0, Math.min(t.length, to)), 0, x);
      return { ...l, tracks: t };
    }),
  );
}

// ─── Screens ─────────────────────────────────────────────────────────────

export function endSession() {
  // Closed, not just stopped: YouTube's player process goes away until the next song.
  player?.destroy();
  useMusic.setState({ session: null, context: null, current: null, queue: [], upNext: [], history: [], ended: false, last: null, lastPos: 0 });
  if (useMusic.getState().screen === "player") goBack();
}

/** Goes to a screen, remembering where you were (Back returns there). */
function go(screen: Screen, extra: Partial<MusicState> = {}) {
  const s = useMusic.getState();
  if (s.screen === screen && !Object.keys(extra).length) return;
  useMusic.setState({ nav: s.screen === screen ? s.nav : [...s.nav, s.screen].slice(-20), screen, ...extra });
}

/** Home and Library are the top: they start the way back afresh. Others remember the way back. */
export const openScreen = (screen: Screen) => (screen === "home" || screen === "library" ? useMusic.setState({ screen, nav: [] }) : go(screen));
export const openPlaylist = (id: string) => go("playlist", { openList: id });

/** Back to the screen before (Home if there's none). */
export function goBack() {
  const { nav } = useMusic.getState();
  useMusic.setState({ screen: nav[nav.length - 1] ?? "home", nav: nav.slice(0, -1) });
}
export const openSheet = (t: Track | null) => useMusic.setState({ sheetFor: t });

/**
 * Whether what the player shows is an ad rather than `t`: another video than the one asked for,
 * or a clip much shorter than the song (YouTube's player has no ad flag for embeds). Careful on
 * purpose: when unsure, it's the song.
 */
export function looksLikeAd(t: Track | null, shown: { id: string | null; dur: number }): boolean {
  if (!t) return false;
  if (shown.id && shown.id !== t.id) return true;
  return t.duration >= 90 && shown.dur > 0 && shown.dur <= 180 && shown.dur < t.duration - 15;
}

/** Checks for an ad every second while something plays. */
function watchAds() {
  const id = setInterval(() => {
    const { status, current, ad } = useMusic.getState();
    const now = status === "playing" || status === "loading" ? looksLikeAd(current, player?.showing() ?? { id: null, dur: 0 }) : false;
    if (now !== ad) useMusic.setState({ ad: now });
  }, 1000);
  return () => clearInterval(id);
}

/** Saves the position now and then, so a restart resumes close to where you were. */
/** Closes YouTube's player if it isn't playing (its memory goes back); Play makes a new one. */
export function releasePlayer() {
  const { status } = useMusic.getState();
  if (player?.loaded && status !== "playing" && status !== "loading") player.destroy();
}

/** Paused (or stopped) this long: YouTube's player is closed to give its memory back. */
const IDLE_CLOSE_MS = 10 * 60_000;

export function startMusicFeeds() {
  const id = setInterval(() => {
    const { status } = useMusic.getState();
    if (status === "playing") useMusic.setState({ lastPos: Math.floor(playerTime().pos) });
    else if (Date.now() - quietSince > IDLE_CLOSE_MS) releasePlayer();
  }, 5000);
  const stopAds = watchAds();
  return () => (clearInterval(id), stopAds());
}

// ─── Charts, public playlists, importing ─────────────────────────────────

/** Loads the charts for the chosen country (once per country per run). */
/** When the charts were last fetched: YouTube refreshes the daily ones every day, so they're re-read after a few hours. */
let chartsAt = 0;
const CHARTS_FRESH_MS = 3 * 3_600_000;

export async function loadCharts(force = false) {
  const { chartCountry, chartsFor } = useMusic.getState();
  if (!source.charts || (!force && chartsFor === chartCountry && Date.now() - chartsAt < CHARTS_FRESH_MS)) return;
  useMusic.setState({ chartsFor: chartCountry });
  chartsAt = Date.now();
  try {
    const charts = await source.charts(chartCountry);
    if (useMusic.getState().chartCountry === chartCountry) useMusic.setState({ charts });
  } catch {
    useMusic.setState({ chartsFor: "" });
  }
}

export function setChartCountry(c: string) {
  useMusic.setState({ chartCountry: c, chartPicked: true, charts: [] });
  void loadCharts(true);
}

/** Opens a chart or public playlist on the playlist screen. */
export async function openRemote(l: { id: string; title: string; art?: string }) {
  useMusic.setState({ remote: { ...l, tracks: [], loading: true, error: null } });
  go("playlist", { openList: `yt:${l.id}` });
  if (!source.list) return;
  try {
    const { title, tracks } = await source.list(l.id);
    const r = useMusic.getState().remote;
    if (r?.id === l.id) useMusic.setState({ remote: { ...r, title: l.title || title, tracks, loading: false } });
  } catch (e) {
    const r = useMusic.getState().remote;
    if (r?.id === l.id) useMusic.setState({ remote: { ...r, loading: false, error: friendly(e) } });
  }
}

/** Keeps a copy of the open chart or public playlist in your library. Returns its id. */
export function saveRemote(): string | null {
  const r = useMusic.getState().remote;
  if (!r?.tracks.length) return null;
  const id = createPlaylist(r.title);
  setLists((p) => p.map((l) => (l.id === id ? { ...l, tracks: r.tracks } : l)));
  return id;
}

/** Whether a pasted link is a playlist this source can read. */
export const listIdFromLink = (link: string) => source.listIdFromLink?.(link) ?? null;

/** A YouTube / YouTube Music playlist link → a playlist of yours. Returns its id and size. */
export async function importLink(link: string, name?: string): Promise<{ id: string; count: number }> {
  const listId = listIdFromLink(link);
  if (!listId || !source.list) throw new Error("That isn't a YouTube or YouTube Music playlist link.");
  const { title, tracks } = await source.list(listId, 1000);
  if (!tracks.length) throw new Error("That playlist is empty, or it's private.");
  const id = createPlaylist(name?.trim() || title);
  setLists((p) => p.map((l) => (l.id === id ? { ...l, tracks } : l)));
  return { id, count: tracks.length };
}

/**
 * A pasted song list ("Artist - Title" or "Title by Artist", one per line, as copied from any
 * app) → a playlist, each line matched to the best search result. `progress(done, total)`.
 */
export async function importSongList(text: string, name: string, progress: (done: number, total: number) => void): Promise<{ id: string; found: number; missed: string[] }> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)]\s*|[-*•]\s*)/, "").trim())
    .filter((l) => l && !/^https?:\/\//i.test(l))
    .slice(0, 300);
  if (!lines.length) throw new Error("Paste at least one song.");
  const found: (Track | null)[] = new Array(lines.length).fill(null);
  let done = 0;
  // A few at a time: quick, without hammering the source.
  const work = lines.map((line, i) => async () => {
    const q = line.replace(/\s+by\s+/i, " ").replace(/\s+[–—-]\s+/, " ");
    try {
      found[i] = (await source.search(q))[0] ?? null;
    } catch {}
    progress(++done, lines.length);
  });
  const lanes = Array.from({ length: 4 }, async () => {
    while (work.length) await work.shift()!();
  });
  await Promise.all(lanes);
  const seen = new Set<string>();
  const tracks = found.filter((t): t is Track => !!t && !seen.has(t.key) && !!seen.add(t.key));
  if (!tracks.length) throw new Error("None of those songs were found.");
  const id = createPlaylist(name.trim() || "Imported");
  setLists((p) => p.map((l) => (l.id === id ? { ...l, tracks } : l)));
  return { id, found: tracks.length, missed: lines.filter((_, i) => !found[i]) };
}

export function setPanel(panel: "next" | "lyrics") {
  useMusic.setState({ panel });
  if (panel === "lyrics") faceReact("vibe", 1600, "dance");
}

/**
 * The like shortcut (Ctrl+Alt+Shift+H), from any app: hearts the song Discover is playing and
 * says so on the closed notch. Pressed again, it takes the like back.
 */
export function likeWhatsPlaying() {
  const { current, session } = useMusic.getState();
  if (!session || !current) {
    showActivity({ id: "music-like", priority: 80, ttl: 2400, width: 300, center: <span className="text-[11.5px] text-ink-2">Play something in Discover to like it</span> });
    return;
  }
  const was = isLiked(current);
  toggleLike(current);
  showActivity({
    id: "music-like",
    priority: 80,
    ttl: 2200,
    width: 300,
    left: <span className="text-[13px] text-pink">{was ? "♡" : "♥"}</span>,
    center: <span className="truncate text-[11.5px] text-ink-2">{was ? "Removed from Liked songs" : `Liked · ${current.title}`}</span>,
  });
}
