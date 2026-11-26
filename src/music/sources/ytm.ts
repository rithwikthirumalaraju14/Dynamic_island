/**
 * YouTube Music as a source: search (songs only) and the radio queue it builds for a song
 * (the same "RDAMVM<id>" mix its own app plays next). Parsing only; the request goes through the
 * transport it's given.
 */
import type { Artist, MusicSource, RadioPage, RemoteList, Track, Transport } from "../types";

const CONTEXT = { client: { clientName: "WEB_REMIX", clientVersion: "1.20251015.01.00", hl: "en" } };
/** Search filter: songs (not videos, albums or playlists). */
const SONGS = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";

type Run = { text: string; navigationEndpoint?: { browseEndpoint?: { browseId?: string; browseEndpointContextSupportedConfigs?: { browseEndpointContextMusicConfig?: { pageType?: string } } } } };

const text = (x: { runs?: Run[] } | undefined) => (x?.runs ?? []).map((r) => r.text).join("");
const pageType = (r: Run) => r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;

export function seconds(s: string | undefined): number {
  if (!s || !/^\d+(:\d+)+$/.test(s.trim())) return 0;
  return s
    .trim()
    .split(":")
    .reduce((t, p) => t * 60 + Number(p), 0);
}

/** "Sid Sriram & Chaitan Bharadwaj • Album • 2020" as runs → artists, album, year, length. */
function byline(runs: Run[]) {
  const groups: Run[][] = [[]];
  for (const r of runs) {
    if (r.text === " • ") groups.push([]);
    else groups[groups.length - 1].push(r);
  }
  const artists: Artist[] = [];
  let album: string | undefined;
  let year: number | undefined;
  let duration = 0;
  groups.forEach((g, i) => {
    const joined = g.map((r) => r.text).join("").trim();
    const linkedArtists = g.filter((r) => pageType(r) === "MUSIC_PAGE_TYPE_ARTIST" || pageType(r) === "MUSIC_PAGE_TYPE_USER_CHANNEL");
    if (g.some((r) => pageType(r) === "MUSIC_PAGE_TYPE_ALBUM")) album = joined;
    else if (/^\d{4}$/.test(joined)) year = Number(joined);
    else if (/^\d+(:\d+)+$/.test(joined)) duration = seconds(joined);
    else if (linkedArtists.length) linkedArtists.forEach((r) => artists.push({ name: r.text, id: r.navigationEndpoint?.browseEndpoint?.browseId }));
    else if (i === 0 && joined && !/^(song|video)$/i.test(joined))
      // Artists without links ("Chinmayi", "Sid Sriram - Topic").
      joined
        .replace(/\s+-\s+Topic$/i, "")
        .split(/\s*(?:,|&)\s*/)
        .filter(Boolean)
        .forEach((name) => artists.push({ name }));
  });
  return { artists, album, year, duration };
}

/**
 * The cover at full size. YouTube Music hands out 60–120px thumbnails; their address says the
 * size ("…=w120-h120-l90-rj"), so asking for 544px is just a different ending. Video stills
 * (i.ytimg.com) have a fixed set of sizes; the high-quality one is used.
 */
export function sharpArt(url: string | undefined, big = true): string | undefined {
  if (!url) return url;
  const px = big ? 544 : 226;
  if (/googleusercontent\.com|ggpht\.com/.test(url)) return url.replace(/=w\d+-h\d+[^/]*$/, `=w${px}-h${px}-l90-rj`).replace(/=s\d+[^/]*$/, `=s${px}`);
  // Video stills: hq720 (big) or mqdefault (small) are widescreen with no black bars (hqdefault
  // has them baked in), so they crop to a clean square.
  if (/i\.ytimg\.com\/vi\//.test(url)) return url.replace(/\/(default|mqdefault|sddefault|hq\d+|\w+default)\.(jpg|webp)(\?.*)?$/, big ? "/hq720.jpg" : "/mqdefault.jpg");
  return url;
}

const lastThumb = (t: any): string | undefined => {
  const list = t?.thumbnails ?? t?.musicThumbnailRenderer?.thumbnail?.thumbnails;
  // Kept as YouTube gave it: the big version is asked for when shown (with this as the fallback).
  return list?.length ? list[list.length - 1].url : undefined;
};

function fromPanel(v: any): Track | null {
  if (!v?.videoId) return null;
  const b = byline(v.longBylineText?.runs ?? []);
  return {
    key: `ytm:${v.videoId}`,
    id: v.videoId,
    source: "ytm",
    title: text(v.title),
    ...b,
    duration: seconds(text(v.lengthText)) || b.duration,
    art: lastThumb(v.thumbnail),
  };
}

function fromSearch(it: any): Track | null {
  // Search rows carry the id in playlistItemData; some list rows (album-style charts) only in
  // their play button or title link.
  const id =
    it?.playlistItemData?.videoId ??
    it?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ??
    it?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId;
  if (!id) return null;
  const col = (i: number) => it.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const b = byline(col(1)?.runs ?? []);
  return { key: `ytm:${id}`, id, source: "ytm", title: text(col(0)), ...b, art: lastThumb(it.thumbnail) };
}


/** Every value under `key` anywhere in a response (YouTube's layouts move things around). */
function findAll(o: any, key: string, out: any[] = []): any[] {
  if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      if (k === key) out.push(v);
      findAll(v, key, out);
    }
  }
  return out;
}

/** A song row in a list (playlist, chart, album): like a search row, with the length in its own column. */
function fromListRow(it: any): Track | null {
  const t = fromSearch(it);
  if (!t) return null;
  const fixed = text(it.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
  return { ...t, duration: seconds(fixed) || t.duration };
}

/** A tile (a chart, a playlist) → a list to open. Only playlists (browse ids starting VL). */
function fromTile(it: any): RemoteList | null {
  const browseId: string | undefined = it?.navigationEndpoint?.browseEndpoint?.browseId;
  if (!browseId?.startsWith("VL")) return null;
  return { id: browseId.slice(2), title: text(it.title), subtitle: text(it.subtitle), art: lastThumb(it.thumbnailRenderer) };
}

const COUNTRY = /^[A-Z]{2}$/;

export function youTubeMusic(transport: Transport): MusicSource {
  const call = (endpoint: string, body: Record<string, unknown>) => transport(endpoint, { context: CONTEXT, ...body });
  return {
    id: "ytm",
    name: "YouTube Music",
    async search(query) {
      const r = await call("search", { query, params: SONGS });
      const sections = r?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
      const shelf = sections.find((c: any) => c.musicShelfRenderer)?.musicShelfRenderer;
      return (shelf?.contents ?? []).map((c: any) => fromSearch(c.musicResponsiveListItemRenderer)).filter(Boolean) as Track[];
    },
    async radio(seed, cursor): Promise<RadioPage> {
      const r = cursor
        ? await call("next", { continuation: cursor, isAudioOnly: true, enablePersistentPlaylistPanel: true })
        : await call("next", { videoId: seed.id, playlistId: `RDAMVM${seed.id}`, isAudioOnly: true, enablePersistentPlaylistPanel: true, tunerSettingValue: "AUTOMIX_SETTING_NORMAL" });
      const panel = cursor
        ? r?.continuationContents?.playlistPanelContinuation
        : r?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer;
      const tracks = (panel?.contents ?? []).map((c: any) => fromPanel(c.playlistPanelVideoRenderer)).filter(Boolean) as Track[];
      const next = panel?.continuations?.[0]?.nextRadioContinuationData?.continuation ?? panel?.continuations?.[0]?.nextContinuationData?.continuation;
      return { tracks, cursor: next };
    },
    async charts(country) {
      const r = await call("browse", { browseId: "FEmusic_charts", formData: { selectedValues: [COUNTRY.test(country) ? country : "ZZ"] } });
      const seen = new Set<string>();
      return findAll(r, "musicTwoRowItemRenderer")
        .map(fromTile)
        // Songs, not TV clips: the live-performance charts are talk-show sets.
        .filter((l): l is RemoteList => !!l && !/live performance/i.test(l.title) && !seen.has(l.id) && !!seen.add(l.id));
    },
    async list(id, max = 300) {
      let r = await call("browse", { browseId: id.startsWith("VL") ? id : `VL${id}` });
      const header = findAll(r, "musicResponsiveHeaderRenderer")[0] ?? findAll(r, "musicDetailHeaderRenderer")[0];
      const title = text(header?.title) || "Playlist";
      const tracks: Track[] = [];
      const keys = new Set<string>();
      for (let page = 0; page < 10 && tracks.length < max; page++) {
        for (const row of findAll(r, "musicResponsiveListItemRenderer")) {
          const t = fromListRow(row);
          if (t && !keys.has(t.key)) (keys.add(t.key), tracks.push(t));
        }
        const token = findAll(r, "continuationCommand")[0]?.token ?? findAll(r, "nextContinuationData")[0]?.continuation;
        if (!token) break;
        r = await call("browse", { continuation: token });
      }
      return { title, tracks: tracks.slice(0, max) };
    },
    listIdFromLink(link) {
      const m = link.match(/[?&]list=([\w-]+)/) ?? link.trim().match(/^((?:PL|OLAK5uy_|RD|VL|LM)[\w-]{8,})$/);
      return m ? m[1].replace(/^VL/, "") : null;
    },
  };
}
