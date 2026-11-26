/**
 * What the engine knows about a track beyond its fields: the same song under different titles,
 * versions you didn't ask for (cover, remix, slowed…), and things that aren't really songs.
 * Pure functions, no state.
 */
import type { Track } from "../types";

/** Versions of a song. A queue only gets one if the song you picked was one too. */
const VARIANTS: [string, RegExp][] = [
  ["cover", /\bcover(ed)?\b/i],
  ["remix", /\b(remix|rmx|edit|bootleg|vip mix)\b/i],
  ["lofi", /\blo-?\s?fi\b/i],
  ["slowed", /\b(slowed|reverb|sped\s?up|nightcore|8d|daycore)\b/i],
  ["karaoke", /\b(karaoke|instrumental|minus one|backing track)\b/i],
  ["live", /\b(live|unplugged|concert)\b/i],
  ["acoustic", /\bacoustic\b/i],
  // "Flute Version", "Piano Cover", "Violin": the tune, not the song.
  ["instrument", /\b(flute|violin|piano|guitar|veena|sitar|saxophone|sax|cello|harmonium)\b|\b\w+ version\b/i],
  ["mashup", /\b(mashup|medley|jukebox|non[-\s]?stop)\b/i],
  ["reprise", /\b(reprise|sad version|female version|male version)\b/i],
];

/** Not songs at all. */
const JUNK = /\b(teaser|promo|trailer|ringtone|status|bgm|theme|interview|reaction|making of|glimpse|full album|audio jukebox)\b/i;

export function variants(t: Track): Set<string> {
  const s = new Set<string>();
  for (const [tag, re] of VARIANTS) if (re.test(t.title)) s.add(tag);
  return s;
}

/** Too short or long for a song, or labelled as something else. */
export function isJunk(t: Track): boolean {
  if (JUNK.test(t.title)) return true;
  // Under two minutes is a clip or a teaser far more often than a song.
  if (t.duration && (t.duration < 120 || t.duration > 12 * 60)) return true;
  return false;
}

/** "Samajavaragamana (From \"Ala Vaikunthapurramuloo\") [Lyrical]" → "samajavaragamana". */
export function baseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*[([{].*?[)\]}]/g, " ")
    .replace(/\s+-\s+.*$/, " ")
    .replace(/\b(from|feat\.?|ft\.?)\b.*$/, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export const artistKey = (name: string) => name.toLowerCase().replace(/\s+-\s+topic$/, "").replace(/[^\p{L}\p{N}]+/gu, "");

/** The first artist, as a key (who a track is "by" for spreading artists out). */
export const leadArtist = (t: Track) => (t.artists[0] ? artistKey(t.artists[0].name) : "");

export const artistKeys = (t: Track) => t.artists.map((a) => artistKey(a.name)).filter(Boolean);

/** One key per song, whoever uploaded it: the same song twice in a queue is a repeat. */
export const songKey = (t: Track) => `${baseTitle(t.title)}|${leadArtist(t)}`;
