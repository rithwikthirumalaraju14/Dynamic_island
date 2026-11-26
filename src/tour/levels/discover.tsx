/** The Discover lesson: the songs app in the notch, and how its Up next thinks. */
import { Sparkle } from "lucide-react";
import { openScreen, setPanel, useMusic } from "../../state/music";
import type { Level } from "../types";
import { B, CONTENT, css, K } from "../ui";

const SEARCH = css('input[placeholder="Songs, artists, films"]');

export const DISCOVER_LEVEL: Level = {
  id: "discover",
  title: "Discover",
  blurb: "Search and play songs, playlists, lyrics, charts, and an Up next that stays on topic",
  group: "Tabs",
  icon: Sparkle,
  steps: [
    {
      tab: "discover",
      setup: () => openScreen("home"),
      target: CONTENT,
      place: "inside",
      title: "A songs app in the notch",
      body: (
        <>
          Music → <B>Discover</B>: search a song and play it, right here. Songs come from <B>YouTube Music</B> and play in YouTube's own player, so there's nothing to sign in to or install. Home shows what you can pick up again, your playlists, and the charts.
        </>
      ),
    },
    {
      tab: "discover",
      setup: () => openScreen("home"),
      target: SEARCH,
      title: "Play something",
      body: "Type a song, an artist or a film and press Play on a result. It starts at once, and what comes after it is chosen for that song.",
      try: { hint: "Play any song", watch: (done) => useMusic.subscribe((s) => void (s.session && done())) },
    },
    {
      tab: "discover",
      setup: () => openScreen(useMusic.getState().session ? "player" : "home"),
      target: CONTENT,
      place: "inside",
      title: "Up next that stays on topic",
      body: (
        <>
          Up next stays close to the song you started from: same mood and language, no covers, remixes or teaser clips, and no artist three times in a row. Each one says <B>why</B> it's there ("More from Sid Sriram", "Like Samajavaragamana"). <B>Skip</B> early and it learns: less of that. <B>♥</B> and finishing songs: more like them. Your taste carries over to the next song you start, as a gentle nudge.
        </>
      ),
    },
    {
      tab: "discover",
      setup: () => openScreen(useMusic.getState().session ? "player" : "home"),
      title: "Autoplay, the queue and Not this",
      body: (
        <>
          <B>Autoplay</B> (in Up next) keeps similar songs coming when a playlist or your queue runs out; off, it stops at the end. <B>…</B> on any song: <B>Play next</B>, <B>Add to queue</B> or add to a playlist. <B>⦸ Not this</B> on a suggestion means never again. Back (the arrow, your mouse's back button or <K>Alt</K> <K>←</K>) returns to where you were.
        </>
      ),
    },
    {
      tab: "discover",
      setup: () => {
        if (!useMusic.getState().session) return;
        openScreen("player");
        setPanel("lyrics");
        return () => setPanel("next");
      },
      title: "Lyrics that follow along",
      body: (
        <>
          <B>Lyrics</B> (next to Up next, or <K>Y</K>): the line being sung lights up and stays in the middle; click a line to jump there. They come from LRCLIB, a free lyrics library, for most songs, Telugu and Hindi included.
        </>
      ),
    },
    {
      tab: "discover",
      setup: () => openScreen("library"),
      target: CONTENT,
      place: "inside",
      title: "Your library",
      body: (
        <>
          <B>Liked songs</B> and your <B>playlists</B>: play, shuffle, rename, reorder, delete (with Undo). <B>Import</B> brings one in from a YouTube Music link, or from a song list you paste (copy the names from Spotify or Apple Music). In the player, <B>Save</B> turns what you just listened to into a playlist.
        </>
      ),
    },
    {
      tab: "discover",
      setup: () => openScreen("home"),
      title: "Charts",
      body: "At the bottom of Home: YouTube Music's charts for your country (it follows your time zone; pick another with the globe). Trending and the daily chart change every day, the others every week. Open one to play it, or save a copy to your library.",
    },
    {
      tab: "discover",
      title: "From the keyboard",
      body: (
        <div className="mt-0.5 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
          <span><K>Space</K></span><span>play / pause (in Discover)</span>
          <span><K>Shift</K> <K>←</K> <K>→</K></span><span>previous / next song</span>
          <span><K>L</K> · <K>Y</K></span><span>like · lyrics</span>
          <span><K>Ctrl+Alt+P</K></span><span>play / pause, from any app</span>
          <span><K>Ctrl+Alt+N</K></span><span>next song (<K>Shift</K> for the previous one)</span>
          <span><K>Ctrl+Alt+Shift+H</K></span><span>like the song playing</span>
          <span><K>Ctrl+Alt+D</K></span><span>open Discover</span>
        </div>
      ),
    },
    {
      tab: "discover",
      title: "While it plays",
      body: (
        <>
          Close the notch and the music goes on: the pill shows the song, the glow under it swells with the beat, and the eyes and your pet bob along (both adjustable in Settings → Appearance). YouTube may play a short <B>ad</B> before some songs: the notch says <B>AD</B> and your song comes right after; skipping during an ad doesn't count against the song. Paused for 10 minutes, the player closes to free memory, and Play picks up where you were.
        </>
      ),
    },
  ],
};
