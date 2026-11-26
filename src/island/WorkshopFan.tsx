/**
 * The Workshop fan: while files are dragged over the island it opens downward into a half-moon,
 * the pet in the middle and the actions that fit the files on a ring around it. Rest on an
 * action to see its choices; drop to start. (Pointer positions come from the native drop target:
 * during a drag the page itself gets no mouse events.)
 */
import { AnimatePresence, motion } from "motion/react";
import { Archive, ArrowLeftRight, Clapperboard, Combine, FileText, Files, PenLine, QrCode, ScanText, Shrink, Smartphone, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { PetSvg } from "../pet/PetSvg";
import { paletteOf, usePet } from "../state/pet";
import { CHOICE_W, DWELL_MS, FAN, FAN_ACTIONS, FAN_CENTER, RING, SHELF_Y, choicePositions, fanPointer, kb, useWorkshop, type ActionId } from "../state/workshop";

export const ACTION_ICONS: Record<ActionId, LucideIcon> = {
  shrink: Shrink,
  convert: ArrowLeftRight,
  pdf: FileText,
  text: ScanText,
  qr: QrCode,
  merge: Combine,
  pages: Files,
  edit: PenLine,
  video: Clapperboard,
  phone: Smartphone,
  stash: Archive,
};

const pop = { type: "spring", stiffness: 520, damping: 28, mass: 0.7 } as const;

export function WorkshopFan() {
  const fan = useWorkshop((s) => s.fan);
  const prefs = useWorkshop();
  const pet = usePet();
  // Choices appear after resting on a bubble even if the pointer stays perfectly still.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!fan?.hover || !fan.dwell) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, DWELL_MS - (Date.now() - fan.dwell)) + 10);
    return () => clearTimeout(t);
  }, [fan?.hover, fan?.dwell]);
  // Resting on another action while the pointer is still: switch to it once it has settled.
  useEffect(() => {
    if (!fan?.pending) return;
    const t = setTimeout(() => {
      const f = useWorkshop.getState().fan;
      if (f) fanPointer(f.at.x, f.at.y);
    }, DWELL_MS);
    return () => clearTimeout(t);
  }, [fan?.pending?.id, fan?.pending?.since]);
  if (!fan) return null;

  const hovered = fan.bubbles.find((b) => b.id === fan.hover) ?? null;
  const showChoices = !!hovered && Date.now() - fan.dwell >= DWELL_MS;
  const choices = hovered ? FAN_ACTIONS[hovered.id].choices(fan.files, prefs) : [];
  const total = fan.files.reduce((a, f) => a + f.bytes, 0);
  const what = fan.files.length === 1 ? fan.files[0].name : `${fan.files.length} ${fan.files.every((f) => f.kind === "pdf") ? "PDFs" : fan.files.every((f) => f.kind === "image") ? "pictures" : "files"}`;
  const aim = hovered ? FAN_ACTIONS[hovered.id] : FAN_ACTIONS[prefs.centerAction];
  const aimChoice = hovered ? (choices.find((c) => c.id === fan.choice) ?? choices[0]) : null;
  // The pet looks towards what you're aiming at.
  const look = hovered ? { x: Math.max(-1, Math.min(1, (hovered.x - FAN_CENTER.x) / 160)), y: Math.max(-1, Math.min(1, (hovered.y - FAN_CENTER.y) / 160)) } : { x: 0, y: 0.4 };

  return (
    <div className="absolute inset-0" style={{ width: FAN.w, height: FAN.h }}>
      {/* a faint orbit the actions sit on */}
      <svg className="pointer-events-none absolute inset-0" width={FAN.w} height={FAN.h}>
        <motion.ellipse
          cx={FAN_CENTER.x}
          cy={FAN_CENTER.y}
          rx={RING.rx}
          ry={RING.ry}
          fill="none"
          stroke="rgb(255 255 255 / 0.07)"
          strokeWidth={1.2}
          strokeDasharray="2 7"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          style={{ originX: `${FAN_CENTER.x}px`, originY: `${FAN_CENTER.y}px` }}
        />
      </svg>

      {/* the pet in the middle: it catches what you drop */}
      <motion.div
        className="absolute"
        style={{ left: FAN_CENTER.x - 46, top: FAN_CENTER.y - 46, width: 92, height: 78 }}
        initial={{ scale: 0.4, y: -30, opacity: 0 }}
        animate={{ scale: hovered ? 0.96 : 1.04, y: 0, opacity: 1 }}
        transition={pop}
      >
        <PetSvg kind={pet.kind} pose={hovered ? "curious" : "excited"} palette={paletteOf(pet.kind, pet.palette)} accessory={pet.accessory} look={look} />
      </motion.div>

      {/* the actions, bursting out from the pet */}
      {fan.bubbles.map((b, i) => {
        const Icon = ACTION_ICONS[b.id];
        const on = fan.hover === b.id;
        return (
          <motion.div
            key={b.id}
            className="absolute flex flex-col items-center"
            style={{ left: b.x - 32, top: b.y - 32, width: 64 }}
            initial={{ x: FAN_CENTER.x - b.x, y: FAN_CENTER.y - b.y, scale: 0.2, opacity: 0 }}
            animate={{ x: 0, y: 0, scale: on ? 1.14 : 1, opacity: hovered && !on ? 0.55 : 1 }}
            transition={{ ...pop, delay: 0.04 + i * 0.035 }}
          >
            <div
              className="grid h-16 w-16 place-items-center rounded-full transition-[background,box-shadow] duration-200"
              style={{
                background: on ? "color-mix(in oklab, var(--accent) 34%, rgb(255 255 255 / 0.06))" : "rgb(255 255 255 / 0.07)",
                boxShadow: on ? "0 0 0 1.5px color-mix(in oklab, var(--accent) 70%, white), 0 10px 30px -8px var(--accent)" : "inset 0 0 0 1px rgb(255 255 255 / 0.09)",
              }}
            >
              <Icon size={22} strokeWidth={1.9} className={on ? "text-white" : "text-ink-2"} />
            </div>
            <span className={`mt-1.5 text-[11.5px] font-semibold whitespace-nowrap ${on ? "text-ink" : "text-ink-3"}`}>{FAN_ACTIONS[b.id].label}</span>
          </motion.div>
        );
      })}

      {/* a bubble's choices, after resting on it */}
      <AnimatePresence>
        {showChoices &&
          hovered &&
          choices.length > 1 &&
          choicePositions(hovered, choices.length).map((p, i) => {
            const c = choices[i];
            const on = fan.choice === c.id;
            return (
              <motion.div
                key={`${hovered.id}-${c.id}`}
                className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-2xl py-1.5 text-center"
                style={{ left: p.x, top: p.y, width: CHOICE_W, minHeight: 40, background: on ? "var(--accent)" : "rgb(24 24 30 / 0.96)", boxShadow: on ? "0 8px 22px -6px var(--accent)" : "0 6px 18px -6px rgb(0 0 0 / 0.8), inset 0 0 0 1px rgb(255 255 255 / 0.1)" }}
                initial={{ opacity: 0, scale: 0.5, x: (hovered.x - p.x) * 0.6, y: (hovered.y - p.y) * 0.6 }}
                animate={{ opacity: 1, scale: on ? 1.08 : 1, x: 0, y: 0 }}
                exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.12 } }}
                transition={{ ...pop, delay: i * 0.025 }}
              >
                <span className={`text-[11.5px] font-semibold whitespace-nowrap ${on ? "text-white" : "text-ink"}`}>{c.label}</span>
                {c.hint && <span className={`text-[9.5px] whitespace-nowrap ${on ? "text-white/80" : "text-ink-3"}`}>{c.hint}</span>}
              </motion.div>
            );
          })}
      </AnimatePresence>

      {/* what you're holding, and what dropping here will do */}
      <motion.div
        className="absolute inset-x-0 flex flex-col items-center text-center"
        style={{ top: showChoices && choices.length > 1 ? SHELF_Y + 26 : SHELF_Y - 8 }}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12, duration: 0.25 }}
      >
        <span className="max-w-[60%] truncate text-[11px] text-ink-3">
          {what} · {kb(total)}
        </span>
        <span className="text-[12px] font-semibold text-ink">
          {hovered ? `Drop to ${(aimChoice?.label ?? aim.label).toLowerCase()}` : `Drop on an action · the middle does “${aim.label}”`}
        </span>
      </motion.div>
    </div>
  );
}
