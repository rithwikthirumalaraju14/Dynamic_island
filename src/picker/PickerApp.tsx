/**
 * The colour picker window: the frozen screen with a magnifier under the cursor. Click (or Enter)
 * picks the pixel in the middle of the magnifier; arrow keys nudge it a pixel at a time; Esc or a
 * right-click cancels.
 */
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/bridge";

const ZOOM = 12;
const CELLS = 11;
const LOUPE = ZOOM * CELLS;

export function PickerApp() {
  // Ready: the frozen screen is drawn (on `screen`, which is also what we read colours from).
  const [src, setSrc] = useState<string | null>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [hex, setHex] = useState("#000000");
  const pixels = useRef<CanvasRenderingContext2D | null>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const scale = useRef(1);
  const nudge = useRef({ x: 0, y: 0 });

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    void (async () => {
      const info = await api.colorPickInfo();
      if (!info) return void api.colorPickDone(null);
      // Raw pixels from the app, drawn on our own canvas: it can be read back (a picture from a
      // file URL "taints" the canvas, and then every pick comes out black).
      const buf = await api.colorPickPixels().catch(() => null);
      if (!buf || buf.byteLength !== info.width * info.height * 4) return void api.colorPickFailed("Couldn't get the picture of the screen");
      // Drawn straight onto the canvas you see: no re-encoding, so it's up in a blink.
      const c = screen.current ?? document.createElement("canvas");
      c.width = info.width;
      c.height = info.height;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(buf), info.width, info.height), 0, 0);
      pixels.current = ctx;
      scale.current = info.width / window.innerWidth;
      setSrc("ready");
      requestAnimationFrame(() => void api.colorPickReady());
    })();
  }, []);

  // The pixel under (x, y) CSS px, plus nudges, in screen pixels.
  const px = (x: number, y: number) => {
    const ctx = pixels.current!;
    return {
      x: Math.max(0, Math.min(ctx.canvas.width - 1, Math.round(x * scale.current) + nudge.current.x)),
      y: Math.max(0, Math.min(ctx.canvas.height - 1, Math.round(y * scale.current) + nudge.current.y)),
    };
  };

  /** The colour at (x, y) CSS px (plus nudges), read from the frozen screen. */
  const colorAt = (x: number, y: number) => {
    const ctx = pixels.current;
    if (!ctx) return null;
    const p = px(x, y);
    const [r, g, b] = ctx.getImageData(p.x, p.y, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  };

  const draw = (x: number, y: number) => {
    const ctx = pixels.current;
    const l = loupe.current?.getContext("2d");
    if (!ctx || !l) return;
    const p = px(x, y);
    const [r, g, b] = ctx.getImageData(p.x, p.y, 1, 1).data;
    setHex(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`);
    l.imageSmoothingEnabled = false;
    l.clearRect(0, 0, LOUPE, LOUPE);
    l.drawImage(ctx.canvas, p.x - (CELLS >> 1), p.y - (CELLS >> 1), CELLS, CELLS, 0, 0, LOUPE, LOUPE);
    // A faint pixel grid, and the picked pixel outlined.
    l.strokeStyle = "rgba(255,255,255,0.08)";
    l.lineWidth = 1;
    for (let i = 1; i < CELLS; i++) {
      l.beginPath();
      l.moveTo(i * ZOOM + 0.5, 0);
      l.lineTo(i * ZOOM + 0.5, LOUPE);
      l.moveTo(0, i * ZOOM + 0.5);
      l.lineTo(LOUPE, i * ZOOM + 0.5);
      l.stroke();
    }
    const c = (CELLS >> 1) * ZOOM;
    l.strokeStyle = "#000";
    l.lineWidth = 3;
    l.strokeRect(c - 0.5, c - 0.5, ZOOM + 1, ZOOM + 1);
    l.strokeStyle = "#fff";
    l.lineWidth = 1.5;
    l.strokeRect(c - 0.5, c - 0.5, ZOOM + 1, ZOOM + 1);
  };

  useEffect(() => {
    if (!src) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      nudge.current = { x: 0, y: 0 };
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setPos({ x: e.clientX, y: e.clientY });
        draw(e.clientX, e.clientY);
      });
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return void api.colorPickDone(null);
      if (e.key === "Enter") return void api.colorPickDone(hexRef.current);
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d && posRef.current) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        nudge.current = { x: nudge.current.x + d[0] * step, y: nudge.current.y + d[1] * step };
        draw(posRef.current.x, posRef.current.y);
      }
    };
    // Left alone for a minute: give the screen back.
    let idle = setTimeout(() => void api.colorPickDone(null), 60_000);
    const alive = () => {
      clearTimeout(idle);
      idle = setTimeout(() => void api.colorPickDone(null), 60_000);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointermove", alive);
    window.addEventListener("keydown", key);
    window.addEventListener("keydown", alive);
    return () => {
      clearTimeout(idle);
      window.removeEventListener("pointermove", alive);
      window.removeEventListener("keydown", alive);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", key);
      cancelAnimationFrame(raf);
    };
  }, [src]);
  const hexRef = useRef(hex);
  hexRef.current = hex;
  const posRef = useRef(pos);
  posRef.current = pos;

  // (The canvas is always there, so the pixels can go onto it as soon as they arrive.)
  // The magnifier sits below-right of the cursor, flipping near the screen's edges.
  const flipX = pos && pos.x + LOUPE + 40 > window.innerWidth;
  const flipY = pos && pos.y + LOUPE + 80 > window.innerHeight;
  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none"
      // What the magnifier shows is what you get (a click can report a stale spot); if the mouse
      // never moved, the pixel under the click.
      onClick={(e) => {
        if (!pixels.current) return;
        void api.colorPickDone(posRef.current ? hexRef.current : (colorAt(e.clientX, e.clientY) ?? hex));
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        void api.colorPickDone(null);
      }}
    >
      <canvas ref={screen} className="pointer-events-none absolute inset-0 h-full w-full" style={{ imageRendering: "pixelated", visibility: src ? "visible" : "hidden" }} />
      {/* At the bottom, clear of the notch, with a real way out. */}
      <div className="absolute bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#0b0b10]/92 py-1.5 pr-1.5 pl-4 text-[12px] text-white/80 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.8)] ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
        <span className="font-semibold text-white">Pick a colour</span>
        <span>Click · Enter</span>
        <span className="text-white/45">Arrows nudge · Shift ×10</span>
        <span className="text-white/45">Esc or right-click cancels</span>
        <button onClick={() => void api.colorPickDone(null)} className="cursor-pointer rounded-full bg-white/12 px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-white/20">
          Cancel
        </button>
      </div>
      {pos && (
        <div className="pointer-events-none absolute flex flex-col items-center gap-2" style={{ left: flipX ? pos.x - LOUPE - 24 : pos.x + 24, top: flipY ? pos.y - LOUPE - 64 : pos.y + 24 }}>
          <div className="overflow-hidden rounded-full shadow-[0_14px_40px_-10px_rgba(0,0,0,0.85)] ring-4 ring-white/90" style={{ width: LOUPE, height: LOUPE }}>
            <canvas ref={loupe} width={LOUPE} height={LOUPE} />
          </div>
          <div className="flex items-center gap-2 rounded-full bg-[#0b0b10]/92 py-1 pr-3 pl-1 ring-1 ring-white/10">
            <span className="h-5 w-5 rounded-full ring-1 ring-white/30" style={{ background: hex }} />
            <span className="font-mono text-[12.5px] font-semibold tracking-wide text-white">{hex.toUpperCase()}</span>
          </div>
        </div>
      )}
    </div>
  );
}
