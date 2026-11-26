/**
 * Your taste, kept across sessions and restarts: how much you like each artist (finishing and
 * liking songs push it up, skipping pushes it down, and it fades slowly so old moods don't rule
 * forever), the songs you liked, and the ones you said "not this" to.
 * Plain data and pure functions, so it can be saved as JSON and tested on its own.
 */
import type { Track } from "./types";
import { artistKeys, songKey } from "./engine/features";

export interface Taste {
  /** Artist key → affinity, roughly −3…+3. */
  artists: Record<string, number>;
  /** Song keys you never want suggested again. */
  blocked: string[];
  /** When the affinities were last faded (ms). */
  fadedAt: number;
  /** Songs you heard lately (song key, when), newest last: they wait a while before coming back. */
  heard?: [string, number][];
}

export const emptyTaste = (): Taste => ({ artists: {}, blocked: [], fadedAt: Date.now() });

const STEP = { finished: 0.35, liked: 1, skipped: -0.5, blocked: -0.8 } as const;
export type TasteEvent = keyof typeof STEP;

const clamp = (n: number) => Math.max(-3, Math.min(3, n));

/** Records what you did with a song. Returns a new Taste (the old one isn't changed). */
export function learn(taste: Taste, t: Track, what: TasteEvent): Taste {
  const artists = { ...taste.artists };
  // The first artist carries the song; featured artists get half.
  artistKeys(t).forEach((a, i) => (artists[a] = clamp((artists[a] ?? 0) + STEP[what] * (i === 0 ? 1 : 0.5))));
  const blocked = what === "blocked" ? [...new Set([...taste.blocked, songKey(t)])].slice(-500) : taste.blocked;
  // Played (to the end or not): heard. Kept for a day, at most 300.
  const k = songKey(t);
  const now = Date.now();
  const heard = what === "finished" || what === "skipped" ? [...(taste.heard ?? []).filter(([s, at]) => s !== k && now - at < 86_400_000), [k, now] as [string, number]].slice(-300) : taste.heard;
  return { ...taste, artists, blocked, heard };
}

/** Fades every affinity a little per week, and forgets the ones that faded to nothing. */
export function fade(taste: Taste, now = Date.now()): Taste {
  const weeks = (now - taste.fadedAt) / (7 * 86_400_000);
  if (weeks < 1) return taste;
  const k = Math.pow(0.85, weeks);
  const artists: Record<string, number> = {};
  for (const [a, v] of Object.entries(taste.artists)) if (Math.abs(v * k) > 0.05) artists[a] = v * k;
  return { ...taste, artists, fadedAt: now };
}

/** How much your history says you'd want this song (about −1…+1). */
export function affinity(taste: Taste, t: Track): number {
  const ks = artistKeys(t);
  if (!ks.length) return 0;
  const best = Math.max(...ks.map((a) => taste.artists[a] ?? 0));
  const worst = Math.min(...ks.map((a) => taste.artists[a] ?? 0));
  return (worst < -0.4 ? worst : best) / 3;
}

export const isBlocked = (taste: Taste, t: Track) => taste.blocked.includes(songKey(t));

/** Hours since you last heard this song (Infinity if not lately). */
export function heardAgo(taste: Taste, t: Track): number {
  const k = songKey(t);
  const hit = (taste.heard ?? []).find(([s]) => s === k);
  return hit ? (Date.now() - hit[1]) / 3_600_000 : Infinity;
}
