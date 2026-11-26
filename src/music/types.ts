/**
 * Music: the shapes every part shares. A source (YouTube Music today) turns its own data into
 * these; the engine only ever sees these, so another source can plug in without touching it.
 */

export interface Artist {
  name: string;
  /** The source's id for the artist, when it has one (more reliable than the name). */
  id?: string;
}

export interface Track {
  /** Unique across sources: `<source>:<its id>`. */
  key: string;
  /** The source's own id (for YouTube Music, the video id). */
  id: string;
  source: string;
  title: string;
  artists: Artist[];
  album?: string;
  year?: number;
  /** Seconds; 0 when unknown. */
  duration: number;
  art?: string;
}

/** A page of a radio queue, and how to get the next page. */
export interface RadioPage {
  tracks: Track[];
  cursor?: string;
}

/** A list the source keeps (a chart, a public playlist). */
export interface RemoteList {
  id: string;
  title: string;
  subtitle?: string;
  art?: string;
}

/** Where music comes from. Everything the engine needs is here; the rest is optional. */
export interface MusicSource {
  id: string;
  name: string;
  search(query: string): Promise<Track[]>;
  /** Songs like `seed`, in the source's own order (best first), page by page. */
  radio(seed: Track, cursor?: string): Promise<RadioPage>;
  /** Chart lists for a country (two-letter code). */
  charts?(country: string): Promise<RemoteList[]>;
  /** A list's songs (up to `max`). */
  list?(id: string, max?: number): Promise<{ title: string; tracks: Track[] }>;
  /** The list id in a link someone pasted (a playlist URL), or null if it isn't one. */
  listIdFromLink?(link: string): string | null;
}

/** How a source reaches its API (the app goes through Rust; tests use fetch). */
export type Transport = (endpoint: string, body: Record<string, unknown>) => Promise<any>;
