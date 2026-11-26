/**
 * The up-next engine. One session starts from the song you picked and keeps it as its anchor:
 *
 *  - Candidates come from the source's radio for the anchor and for songs you listened to all
 *    the way through (weaker). Never from a song autoplay chose that you then skipped, so the
 *    queue can't drift one random step at a time.
 *  - A song several of those radios agree on ranks higher. Same artists as the anchor, a
 *    similar year, and no versions you didn't ask for (cover, remix, slowed…) rank higher too.
 *  - Teasers, clips, hour-long mixes and the same song uploaded twice never make it in.
 *  - Skips push an artist (and the radio that brought it) down; "not this" removes a song.
 *  - No more than two in a row by the same artist.
 *
 * Framework-free and source-agnostic: give it any MusicSource.
 */
import type { MusicSource, Track } from "../types";
import { artistKey, artistKeys, baseTitle, isJunk, songKey, variants } from "./features";

export interface Tuning {
  /** Weight of a song you finished as an extra seed (the anchor is 1). */
  finishedSeed: number;
  /** At most this many extra seeds; the weakest goes first. */
  maxSeeds: number;
  /** Bonus per extra radio that also has the candidate. */
  agree: number;
  sameArtist: number;
  likedArtist: number;
  /** Penalty at 25+ years apart (scaled below that). */
  yearGap: number;
  /** Penalty per version tag the anchor doesn't have. */
  variant: number;
  /** Penalty per skip of one of the candidate's artists. */
  skipArtist: number;
  /** What a skip does to the seed whose radio brought the song. */
  skipSeedDecay: number;
  /** Keep at least this many fresh candidates in the pool. */
  lowWater: number;
  /** Penalty for a song no radio of the anchor itself suggested (two steps away). */
  offAnchor: number;
  /** Weight of your long-term taste (affinity is about −1…+1). A nudge: the song you started from leads. */
  taste: number;
  /** Penalty for a song you heard in the last few hours (fading to nothing by `recentHours`). */
  recent: number;
  recentHours: number;
}

export const DEFAULT_TUNING: Tuning = {
  finishedSeed: 0.45,
  maxSeeds: 4,
  agree: 0.35,
  sameArtist: 0.15,
  likedArtist: 0.12,
  yearGap: 0.3,
  variant: 0.8,
  skipArtist: 0.7,
  skipSeedDecay: 0.6,
  lowWater: 15,
  offAnchor: 0.2,
  taste: 0.25,
  recent: 0.9,
  recentHours: 3,
};

export interface Seed {
  track: Track;
  weight: number;
  why: "picked" | "finished";
  cursor?: string;
  pages: number;
  exhausted: boolean;
}

interface Candidate {
  track: Track;
  /** Seed key → the candidate's best position in that seed's radio. */
  hits: Map<string, number>;
}

export interface Pick {
  track: Track;
  score: number;
  /** Why it's here, in a few words ("More from Sid Sriram"). */
  reason: string;
}

/**
 * finished: played to the end (or most of it). skipped: you moved on early.
 * unavailable: it couldn't play (its owner blocks embedding, say): no lesson either way.
 */
/** moved: you went on while an ad played (not a verdict on the song): nothing is learned. */
export type Outcome = "finished" | "skipped" | "unavailable" | "moved";

/** What a session needs to pick up again after a restart (the pool is fetched again). */
export interface SessionSnapshot {
  anchor: Track;
  current: Track;
  history: { track: Track; outcome: Outcome }[];
  seeds: { track: Track; weight: number; why: Seed["why"] }[];
  blocked: string[];
  artistSkips: [string, number][];
}

/** Your long-term taste, as the engine sees it (see ../taste.ts). */
export interface TasteView {
  affinity(t: Track): number;
  blocked(t: Track): boolean;
  /** Hours since you last heard it (Infinity: not lately). */
  heardAgo?(t: Track): number;
}

export class RadioSession {
  readonly anchor: Track;
  current: Track;
  history: { track: Track; outcome: Outcome }[] = [];
  seeds: Seed[];
  private pool = new Map<string, Candidate>();
  private seen = new Map<string, number>();
  private blocked = new Set<string>();
  private artistSkips = new Map<string, number>();
  private likedArtists = new Set<string>();
  private anchorTags: Set<string>;
  private anchorArtists: Set<string>;
  private fetching: Promise<void> | null = null;
  /** Bumped on every change, so a UI can tell when to re-read. */
  version = 0;

  constructor(
    private source: MusicSource,
    anchor: Track,
    private tune: Tuning = DEFAULT_TUNING,
    private taste?: TasteView,
  ) {
    this.anchor = anchor;
    this.current = anchor;
    this.seeds = [{ track: anchor, weight: 1, why: "picked", pages: 0, exhausted: false }];
    this.anchorTags = variants(anchor);
    this.anchorArtists = new Set(artistKeys(anchor));
    artistKeys(anchor).forEach((a) => this.likedArtists.add(a));
  }

  snapshot(): SessionSnapshot {
    return {
      anchor: this.anchor,
      current: this.current,
      history: this.history.slice(-60),
      seeds: this.seeds.map((s) => ({ track: s.track, weight: s.weight, why: s.why })),
      blocked: [...this.blocked],
      artistSkips: [...this.artistSkips],
    };
  }

  static restore(source: MusicSource, s: SessionSnapshot, tune: Tuning = DEFAULT_TUNING, taste?: TasteView): RadioSession {
    const r = new RadioSession(source, s.anchor, tune, taste);
    r.current = s.current;
    r.history = s.history;
    r.seeds = s.seeds.map((x) => ({ ...x, pages: 0, exhausted: false }));
    s.blocked.forEach((b) => r.blocked.add(b));
    s.artistSkips.forEach(([a, n]) => r.artistSkips.set(a, n));
    s.history.filter((h) => h.outcome === "finished").forEach((h) => artistKeys(h.track).forEach((a) => r.likedArtists.add(a)));
    return r;
  }

  /** Back to the song before (it comes off the history; nothing is learned or unlearned). */
  back(): Track | null {
    const prev = this.history.pop();
    if (!prev) return null;
    this.current = prev.track;
    this.version++;
    return prev.track;
  }

  // ─── Candidates ───────────────────────────────────────────────────────

  /** Songs already played (or playing), by every key a repeat could hide behind. */
  private played() {
    // An upload that couldn't play doesn't count: another upload of the same song may.
    const all = [this.current, ...this.history.filter((h) => h.outcome !== "unavailable").map((h) => h.track)];
    return {
      keys: new Set(all.map((t) => t.key)),
      songs: new Set(all.map(songKey)),
      titles: all.map((t) => [baseTitle(t.title), t.duration] as const),
    };
  }

  private usable(t: Track, p = this.played()): boolean {
    if (p.keys.has(t.key) || p.songs.has(songKey(t)) || this.blocked.has(t.key) || this.blocked.has(songKey(t))) return false;
    if (isJunk(t) || this.taste?.blocked(t)) return false;
    // Same title and length as something played: another upload of it.
    const bt = baseTitle(t.title);
    return !p.titles.some(([title, d]) => title === bt && (!d || !t.duration || Math.abs(d - t.duration) <= 4));
  }

  private freshCount() {
    const p = this.played();
    let n = 0;
    for (const c of this.pool.values()) if (this.usable(c.track, p)) n++;
    return n;
  }

  /** The seed to ask next: strong and not yet asked much. */
  private nextSeed(): Seed | undefined {
    // The anchor's radio wears out slower: it stays the main supply.
    const want = (s: Seed) => s.weight / (1 + s.pages * (s.why === "picked" ? 0.5 : 1));
    return this.seeds.filter((s) => !s.exhausted).sort((a, b) => want(b) - want(a))[0];
  }

  private async fetchFrom(seed: Seed) {
    const page = await this.source.radio(seed.track, seed.cursor);
    const k = seed.track.key;
    let pos = this.seen.get(k) ?? 0;
    for (const t of page.tracks) {
      if (t.key === seed.track.key) continue;
      const c = this.pool.get(t.key) ?? { track: t, hits: new Map() };
      if (!c.hits.has(k)) c.hits.set(k, pos);
      this.pool.set(t.key, c);
      pos++;
    }
    this.seen.set(k, pos);
    seed.pages++;
    seed.cursor = page.cursor;
    seed.exhausted = !page.cursor || page.tracks.length === 0;
  }

  /** Asks the radios for more until there's enough to choose from (a few requests at most). */
  fill(): Promise<void> {
    if (this.fetching) return this.fetching;
    this.fetching = (async () => {
      try {
        for (let i = 0; i < 4 && this.freshCount() < this.tune.lowWater; i++) {
          const s = this.nextSeed();
          if (!s) break;
          await this.fetchFrom(s);
        }
        // A new seed (a song you finished) gets its first page soon, so it can start agreeing.
        const unasked = this.seeds.find((s) => s.pages === 0 && !s.exhausted);
        if (unasked) await this.fetchFrom(unasked);
      } finally {
        this.fetching = null;
        this.version++;
      }
    })();
    return this.fetching;
  }

  // ─── Ranking ──────────────────────────────────────────────────────────

  private weightOf(seedKey: string) {
    return this.seeds.find((s) => s.track.key === seedKey)?.weight ?? 0;
  }

  private score(c: Candidate): { score: number; reason: string } {
    const t = c.track;
    const T = this.tune;
    let score = 0;
    let best: [string, number] = ["", -1];
    for (const [k, pos] of c.hits) {
      const part = this.weightOf(k) * (1 - Math.min(pos, 80) / 100);
      score += part;
      if (part > best[1]) best = [k, part];
    }
    const agreeing = [...c.hits.keys()].filter((k) => this.weightOf(k) > 0).length;
    score += T.agree * Math.max(0, agreeing - 1);

    const artists = artistKeys(t);
    const shared = artists.find((a) => this.anchorArtists.has(a));
    const skipped = artists.some((a) => this.artistSkips.has(a));
    if (shared && !skipped) score += T.sameArtist;
    else if (artists.some((a) => this.likedArtists.has(a))) score += T.likedArtist;

    if (this.anchor.year && t.year) score -= (T.yearGap * Math.min(Math.abs(this.anchor.year - t.year), 25)) / 25;
    for (const tag of variants(t)) if (!this.anchorTags.has(tag)) score -= T.variant;
    for (const a of artists) score -= T.skipArtist * (this.artistSkips.get(a) ?? 0);
    if (!c.hits.has(this.anchor.key) && !shared) score -= T.offAnchor;
    // What you've liked and skipped before, in earlier sessions too.
    if (this.taste) {
      // Only nudge: a liked artist breaks ties, it doesn't pull a song out of the mood you started.
      score += T.taste * this.taste.affinity(t);
      // Heard it a little while ago (in an earlier session too): let it rest.
      const ago = this.taste.heardAgo?.(t) ?? Infinity;
      if (ago < T.recentHours) score -= T.recent * (1 - ago / T.recentHours);
    }

    const seedTitle = (k: string) => this.seeds.find((s) => s.track.key === k)?.track.title ?? "";
    const reason = shared
      ? `More from ${t.artists.find((a) => this.anchorArtists.has(artistKey(a.name)))?.name ?? t.artists[0]?.name}`
      : agreeing >= 2
        ? `Like ${[...c.hits.keys()].map(seedTitle).filter(Boolean).slice(0, 2).join(" and ")}`
        : `Like ${seedTitle(best[0])}`;
    return { score, reason };
  }

  /** The next `n` songs, best first, with no more than two in a row by one artist. */
  upNext(n = 10): Pick[] {
    const p = this.played();
    const ranked = [...this.pool.values()]
      .filter((c) => this.usable(c.track, p))
      .map((c) => ({ track: c.track, ...this.score(c) }))
      .sort((a, b) => b.score - a.score);
    const out: Pick[] = [];
    // Any artist on the song counts ("Thaman S, Sid Sriram" is a Sid Sriram song too).
    const recent = [...this.history.slice(-1).map((h) => artistKeys(h.track)), artistKeys(this.current)];
    const songs = new Set<string>();
    const perArtist = new Map<string, number>();
    const deferred: Pick[] = [];
    for (const pick of ranked) {
      if (out.length >= n) break;
      const as = artistKeys(pick.track);
      const lastTwo = [...recent, ...out.map((o) => artistKeys(o.track))].slice(-2);
      const sk = songKey(pick.track);
      if (songs.has(sk)) continue;
      // A third in a row by one artist, or a fourth in the list: later, if there's room.
      if ((lastTwo.length === 2 && as.some((a) => lastTwo.every((l) => l.includes(a)))) || as.some((a) => (perArtist.get(a) ?? 0) >= 3)) {
        deferred.push(pick);
        continue;
      }
      songs.add(sk);
      as.forEach((a) => perArtist.set(a, (perArtist.get(a) ?? 0) + 1));
      out.push(pick);
    }
    // Only a narrow pool left: better a repeat artist than an empty queue.
    for (const d of deferred) if (out.length < n && !songs.has(songKey(d.track))) (songs.add(songKey(d.track)), out.push(d));
    return out;
  }

  // ─── Listening ────────────────────────────────────────────────────────

  /**
   * The current song ended (`finished`) or you skipped it. Moves on to `to` (a song you chose) or
   * the best next one (unless `pick` is false), learns from what happened, and tops the pool up.
   */
  async advance(outcome: Outcome, to?: Track, pick = true): Promise<Track | null> {
    const t = this.current;
    this.history.push({ track: t, outcome });
    const from = this.pool.get(t.key);
    if (outcome === "finished") {
      artistKeys(t).forEach((a) => this.likedArtists.add(a));
      // Only songs the anchor's own radio suggested (or ones you chose) become seeds: seeds of
      // seeds is how a queue wanders off, one hop at a time.
      const close = !from || from.hits.has(this.anchor.key);
      if (close && t.key !== this.anchor.key && !this.seeds.some((s) => s.track.key === t.key)) {
        this.seeds.push({ track: t, weight: this.tune.finishedSeed, why: "finished", pages: 0, exhausted: false });
        const extra = this.seeds.filter((s) => s.why === "finished").sort((a, b) => a.weight - b.weight);
        if (extra.length > this.tune.maxSeeds) this.seeds = this.seeds.filter((s) => s !== extra[0]);
      }
    } else if (outcome === "moved") {
      // Nothing to learn.
    } else if (outcome === "unavailable") {
      // Not your verdict, just can't play here: drop this upload, learn nothing.
      this.blocked.add(t.key);
    } else {
      for (const a of artistKeys(t)) this.artistSkips.set(a, (this.artistSkips.get(a) ?? 0) + 1);
      // The radio that suggested it was wrong this time (the anchor stays as it is).
      if (from)
        for (const k of from.hits.keys()) {
          const s = this.seeds.find((x) => x.track.key === k && x.why === "finished");
          if (s) s.weight *= this.tune.skipSeedDecay;
        }
    }
    // pick = false (autoplay off, nothing queued): learn from it, but don't choose a next song.
    if (!to && !pick) return (this.version++, null);
    if (this.freshCount() < this.tune.lowWater) await this.fill();
    const next = to ?? this.upNext(1)[0]?.track ?? null;
    if (next) this.current = next;
    this.version++;
    if (this.freshCount() < this.tune.lowWater) void this.fill();
    return next;
  }

  /** Never this song in this session (and a little less of its artist). */
  notThis(t: Track) {
    this.blocked.add(t.key);
    this.blocked.add(songKey(t));
    for (const a of artistKeys(t)) this.artistSkips.set(a, (this.artistSkips.get(a) ?? 0) + 0.5);
    this.version++;
    if (this.freshCount() < this.tune.lowWater) void this.fill();
  }
}
