/**
 * Lyrics from LRCLIB (lrclib.net), a free, open lyrics database: time-synced where it has them,
 * plain otherwise. It allows calls from any page, so no bridge is needed. Looked up by title,
 * artist and length (the length tells versions apart), then by a search if that misses.
 */
import { baseTitle } from "./engine/features";
import type { Track } from "./types";

export interface LyricLine {
  /** Seconds. */
  at: number;
  text: string;
}

export interface Lyrics {
  synced: LyricLine[] | null;
  plain: string | null;
  /** Where they came from, for the credit line. */
  source: "LRCLIB";
}

const API = "https://lrclib.net/api";

/** "[01:02.34] words" lines → timed lines (several stamps on one line count for each). */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const words = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const s of stamps) out.push({ at: Number(s[1]) * 60 + Number(s[2]), text: words });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The line playing at `pos` seconds (−1 before the first). */
export function lineAt(lines: LyricLine[], pos: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].at <= pos + 0.15) (best = mid), (lo = mid + 1);
    else hi = mid - 1;
  }
  return best;
}

interface Row {
  trackName: string;
  artistName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

const toLyrics = (r: Row): Lyrics | null =>
  r.instrumental ? { synced: [], plain: null, source: "LRCLIB" } : r.syncedLyrics || r.plainLyrics ? { synced: r.syncedLyrics ? parseLrc(r.syncedLyrics) : null, plain: r.plainLyrics, source: "LRCLIB" } : null;

async function getJson<T>(url: string): Promise<T | null> {
  // Plain GET, no custom headers: a custom one would need a CORS pre-check.
  const r = await fetch(url);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Lyrics service answered ${r.status}`);
  return (await r.json()) as T;
}

const cache = new Map<string, Lyrics | null>();

/** The song's lyrics, or null when there are none. Remembered for the session. */
export async function findLyrics(t: Track): Promise<Lyrics | null> {
  if (cache.has(t.key)) return cache.get(t.key)!;
  const title = baseTitle(t.title) || t.title;
  const artist = t.artists[0]?.name.replace(/\s+-\s+Topic$/i, "") ?? "";
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  let found: Lyrics | null = null;
  // 1 · exact, with the length
  if (t.duration) found = await getJson<Row>(`${API}/get?${q}&duration=${t.duration}`).then((r) => (r ? toLyrics(r) : null));
  // 2 · a search: the closest length, synced first
  if (!found) {
    const rows = (await getJson<Row[]>(`${API}/search?${q}`)) ?? (await getJson<Row[]>(`${API}/search?q=${encodeURIComponent(`${title} ${artist}`)}`)) ?? [];
    const ok = rows.filter((r) => !t.duration || Math.abs(r.duration - t.duration) <= 6);
    const best = ok.sort((a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics) || Math.abs(a.duration - t.duration) - Math.abs(b.duration - t.duration))[0];
    found = best ? toLyrics(best) : null;
  }
  cache.set(t.key, found);
  return found;
}
