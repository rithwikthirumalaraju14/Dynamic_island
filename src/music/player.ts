/**
 * Playback through YouTube's official embedded player (the IFrame Player API): it streams and
 * plays the song, and tells us when it ends or can't play. One player for the whole app, living
 * in a host element that stays mounted while the island opens and closes (see PlayerHost).
 */

export type PlayerStatus = "idle" | "loading" | "playing" | "paused" | "ended";

export interface PlayerEvents {
  status(s: PlayerStatus): void;
  /** It couldn't play: the owner blocks embedding (101/150), it's gone (100), or a bad id (2). */
  error(code: number): void;
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiReady: Promise<any> | null = null;
function loadApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiReady ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      apiReady = null;
      reject(new Error("Couldn't load the YouTube player. Check your connection."));
    };
    document.head.appendChild(s);
  });
  return apiReady;
}

export class YouTubePlayer {
  private p: any = null;
  private ready: Promise<void> | null = null;
  private wanted: { id: string; play: boolean; at: number } | null = null;
  volume = 80;

  constructor(
    private mount: HTMLElement,
    private on: PlayerEvents,
  ) {}

  private init(): Promise<void> {
    this.ready ??= loadApi().then(
      (YT) =>
        new Promise<void>((resolve) => {
          const div = document.createElement("div");
          this.mount.appendChild(div);
          this.p = new YT.Player(div, {
            width: "100%",
            height: "100%",
            playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3, modestbranding: 1, origin: location.origin },
            events: {
              onReady: () => {
                this.p.setVolume(this.volume);
                resolve();
              },
              onStateChange: (e: { data: number }) => {
                // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
                const map: Record<number, PlayerStatus> = { 0: "ended", 1: "playing", 2: "paused", 3: "loading", 5: "paused" };
                const s = map[e.data];
                if (s) this.on.status(s);
              },
              onError: (e: { data: number }) => this.on.error(e.data),
            },
          });
        }),
    );
    return this.ready;
  }

  /** Loads a song; plays it straight away unless `play` is false (then it's cued, e.g. after a restart). */
  async load(id: string, play = true, at = 0) {
    this.wanted = { id, play, at };
    this.on.status("loading");
    await this.init();
    if (this.wanted?.id !== id) return;
    if (play) this.p.loadVideoById({ videoId: id, startSeconds: at });
    else this.p.cueVideoById({ videoId: id, startSeconds: at });
  }

  play() {
    this.p?.playVideo();
  }
  pause() {
    this.p?.pauseVideo();
  }
  /** Whether YouTube's player exists right now (it's made on the first play). */
  get loaded() {
    return !!this.ready;
  }

  /**
   * Closes YouTube's player altogether, which frees its process (~80–120 MB). The next load()
   * makes a new one; nothing else needs to know.
   */
  destroy() {
    this.wanted = null;
    const p = this.p;
    this.p = null;
    this.ready = null;
    try {
      p?.destroy();
    } catch {}
    this.mount.replaceChildren();
    this.on.status("idle");
  }

  stop() {
    this.wanted = null;
    this.p?.stopVideo();
    this.on.status("idle");
  }
  seek(s: number) {
    this.p?.seekTo(s, true);
  }
  setVolume(v: number) {
    this.volume = Math.round(Math.max(0, Math.min(100, v)));
    this.p?.setVolume(this.volume);
  }
  /** Seconds in, and the song's length (0 until known). */
  /** What the player is actually on: its video id and length (an ad shows up as another video, or a short one). */
  showing(): { id: string | null; dur: number } {
    if (!this.p?.getVideoData) return { id: null, dur: 0 };
    return { id: this.p.getVideoData()?.video_id || null, dur: this.p.getDuration() || 0 };
  }

  time(): { pos: number; dur: number } {
    if (!this.p?.getCurrentTime) return { pos: 0, dur: 0 };
    return { pos: this.p.getCurrentTime() || 0, dur: this.p.getDuration() || 0 };
  }
}
