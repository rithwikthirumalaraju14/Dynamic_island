/**
 * Download count, straight from GitHub's public release data (no server of ours, nothing stored
 * about visitors). Only the installer with the fixed name counts (`My-Island-Setup.exe`, what the
 * website button downloads), so in-app updates don't inflate it. Cached for 30 minutes, since
 * GitHub allows 60 anonymous requests an hour per visitor.
 */
import { useEffect, useRef, useState } from "react";
import { gsap } from "./motion";

const API = "https://api.github.com/repos/Kousal29/my-island-releases/releases?per_page=100";
const KEY = "island:dl-count";
const TTL = 30 * 60_000;
/** Below this the number is left out: a small count reads as "nobody uses it". Lower it if you like. */
export const MIN_SHOW = 25;

async function load(): Promise<number | null> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const { n, t } = JSON.parse(raw) as { n: number; t: number };
      if (Date.now() - t < TTL) return n;
    }
  } catch {}
  try {
    const r = await fetch(API, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return null;
    const releases = (await r.json()) as { assets?: { name: string; download_count: number }[] }[];
    const n = releases.flatMap((x) => x.assets ?? []).filter((a) => a.name === "My-Island-Setup.exe").reduce((sum, a) => sum + a.download_count, 0);
    try {
      localStorage.setItem(KEY, JSON.stringify({ n, t: Date.now() }));
    } catch {}
    return n;
  } catch {
    return null;
  }
}

export function useDownloads() {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    void load().then((v) => on && setN(v));
    return () => {
      on = false;
    };
  }, []);
  return n;
}

/** "1,284 downloads", counting up when it appears; renders nothing until there's a number worth showing. */
export function DownloadCount({ className, before = "", label = "downloads" }: { className?: string; before?: string; label?: string }) {
  const n = useDownloads();
  const num = useRef<HTMLSpanElement>(null);
  const show = n !== null && n >= MIN_SHOW;
  useEffect(() => {
    if (!show || !num.current) return;
    const o = { v: 0 };
    const t = gsap.to(o, { v: n!, duration: 1.6, ease: "power3.out", onUpdate: () => void (num.current && (num.current.textContent = Math.round(o.v).toLocaleString())) });
    return () => void t.kill();
  }, [show, n]);
  if (!show) return null;
  return (
    <span className={className}>
      {before}
      <span ref={num} className="tabular-nums">
        0
      </span>{" "}
      {label}
    </span>
  );
}
