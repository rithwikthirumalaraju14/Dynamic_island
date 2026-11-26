/** Colours: pick from the screen, see it in every format, its shades, and your history. */
import { AnimatePresence, motion } from "motion/react";
import { Check, Pipette, Trash2 } from "lucide-react";
import { useState } from "react";
import { cx } from "../../lib/util";
import { copyColor, formatColor, inkOn, pickColor, shadesOf, useColors, type ColorFormat } from "../../state/colors";
import { Kbd, Segmented } from "../../ui/primitives";

export function ColorTool() {
  const { history, current, format } = useColors();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (hex: string, f?: ColorFormat) =>
    void copyColor(hex, f).then((t) => {
      setCopied(t);
      setTimeout(() => setCopied(null), 1100);
    });
  const hex = current ?? history[0] ?? null;
  return (
    <div className="flex h-full min-h-0 gap-3">
      {/* the colour, big */}
      <div className="flex w-[230px] shrink-0 flex-col gap-2">
        <motion.button
          key={hex ?? "none"}
          initial={{ scale: 0.96, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 26 }}
          onClick={() => (hex ? copy(hex) : pickColor())}
          className="relative grid h-[118px] place-items-center overflow-hidden rounded-2xl ring-1 ring-white/10"
          style={{ background: hex ?? "repeating-conic-gradient(#1b1b22 0 25%, #14141a 0 50%) 0 0 / 16px 16px" }}
        >
          {hex ? (
            <span className="font-mono text-[17px] font-semibold tracking-wide" style={{ color: inkOn(hex) }}>
              {hex.toUpperCase()}
            </span>
          ) : (
            <span className="text-[12px] text-ink-3">No colour yet</span>
          )}
          <AnimatePresence>
            {copied && (
              <motion.span initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute bottom-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-semibold text-white">
                <Check size={11} /> Copied
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
        <button onClick={pickColor} className="flex items-center justify-center gap-2 rounded-xl bg-ink py-2 text-[12px] font-semibold text-black transition-colors hover:bg-white">
          <Pipette size={14} /> Pick from screen
          <span className="flex gap-0.5 opacity-60">
            <Kbd>Ctrl</Kbd>
            <Kbd>Alt</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
        {hex && (
          <div className="space-y-1">
            {(["hex", "rgb", "hsl"] as ColorFormat[]).map((f) => (
              <button key={f} onClick={() => copy(hex, f)} className="group flex w-full items-center justify-between rounded-lg px-2 py-1 text-left hover:bg-white/[0.06]">
                <span className="text-[10.5px] font-semibold text-ink-3 uppercase">{f}</span>
                <span className="tabular font-mono text-[11.5px] text-ink-2 group-hover:text-ink">{formatColor(hex, f)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* shades, history, format */}
      <div className="scroll flex min-w-0 flex-1 flex-col gap-3 pr-0.5">
        {hex && (
          <div>
            <div className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Shades</div>
            <div className="flex h-9 overflow-hidden rounded-xl ring-1 ring-white/10">
              {shadesOf(hex).map((s) => (
                <button key={s} title={s} onClick={() => copy(s)} className="flex-1 transition-[flex] duration-200 hover:flex-[1.6]" style={{ background: s }} />
              ))}
            </div>
          </div>
        )}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">Recent · click to copy</span>
            {history.length > 0 && (
              <button title="Clear history" onClick={() => useColors.setState({ history: [], current: null })} className="grid h-6 w-6 place-items-center rounded-full text-ink-4 hover:bg-white/10 hover:text-ink-2">
                <Trash2 size={12} />
              </button>
            )}
          </div>
          {history.length ? (
            <div className="grid grid-cols-8 gap-1.5">
              {history.map((h) => (
                <motion.button
                  layout
                  key={h}
                  title={h}
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => (useColors.setState({ current: h }), copy(h))}
                  className={cx("aspect-square rounded-lg ring-1 ring-white/10", h === hex && "ring-2 ring-white/80")}
                  style={{ background: h }}
                />
              ))}
            </div>
          ) : (
            <div className="text-[11.5px] text-ink-4">Colours you pick show up here.</div>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between">
          <span className="text-[11.5px] text-ink-3">Picks are copied as</span>
          <Segmented
            id="color-format"
            value={format}
            onChange={(v) => useColors.setState({ format: v })}
            options={[
              { value: "hex", label: "HEX" },
              { value: "rgb", label: "RGB" },
              { value: "hsl", label: "HSL" },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
