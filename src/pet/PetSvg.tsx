import { motion, type TargetAndTransition, type Transition } from "motion/react";
import { useEffect, useId, useState } from "react";
import type { Accessory, Food, Pose } from "../state/pet";
import type { PetKind } from "../state/settings";

export interface Palette { body: string; belly: string; ear: string; dark: string; spot?: string }

interface Props {
  kind: PetKind;
  pose: Pose;
  palette: Palette;
  accessory: Accessory;
  look?: { x: number; y: number };
  variant?: "full" | "head";
  /** No looping motion (only blinks) — used in the collapsed island so idle costs ~0 CPU. */
  still?: boolean;
  /** What's in front of it in the "eat" pose. */
  food?: Food;
  /** Wearing headphones (while music plays). */
  headphones?: boolean;
}

const INK = "#1f1a26";
const BLUSH = "#ff8fab";
const loop = (duration: number, extra: Transition = {}): Transition => ({ duration, repeat: Infinity, ease: "easeInOut", ...extra });

function useBlink(enabled: boolean) {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t = setTimeout(() => {
        setClosed(true);
        setTimeout(() => {
          setClosed(false);
          // Occasional double-blink feels alive.
          if (Math.random() < 0.25) setTimeout(() => { setClosed(true); setTimeout(() => setClosed(false), 110); }, 160);
          schedule();
        }, 120);
      }, 2200 + Math.random() * 4200);
    };
    schedule();
    return () => clearTimeout(t);
  }, [enabled]);
  return closed;
}

const STILL = { animate: { rotate: 0, y: 0, x: 0, scaleY: 1, scaleX: 1 }, transition: { duration: 0.3 } };

function headMotion(pose: Pose): { animate: TargetAndTransition; transition: Transition } {
  switch (pose) {
    case "dance": return { animate: { rotate: [-9, 9, -9], y: [0, -2, 0, -2, 0] }, transition: loop(0.9) };
    case "curious": return { animate: { rotate: 13, y: -1 }, transition: { type: "spring", stiffness: 260, damping: 12 } };
    case "love": return { animate: { rotate: [-6, 6, -6] }, transition: loop(1.1) };
    case "eat": return { animate: { y: [6, 9, 6], rotate: 0 }, transition: loop(0.42) };
    case "sleep": return { animate: { y: 5, rotate: -8 }, transition: { duration: 1.2, ease: "easeInOut" } };
    case "sad": return { animate: { y: 3, rotate: -4 }, transition: { duration: 0.6 } };
    case "yawn": return { animate: { y: [-1, -3, -1], rotate: [0, -4, 0] }, transition: { duration: 1.6 } };
    case "excited": return { animate: { rotate: [-4, 4, -4] }, transition: loop(0.4) };
    case "walk": return { animate: { y: [0, -1.5, 0], rotate: [-2, 2, -2] }, transition: loop(0.5) };
    // Busy at the Workshop: a steady little nod, head down over the job.
    case "work": return { animate: { y: [1, 2.6, 1], rotate: [3, -2, 3] }, transition: loop(0.55) };
    case "held": return { animate: { rotate: [-7, 7, -7], y: 0 }, transition: loop(0.8) };
    default: return { animate: { rotate: [0, 2, 0, -1.5, 0], y: 0 }, transition: loop(6) };
  }
}

function bodyMotion(pose: Pose): { animate: TargetAndTransition; transition: Transition } {
  switch (pose) {
    case "happy": return { animate: { y: [0, -9, 0], scaleY: [1, 1.04, 0.96, 1] }, transition: loop(0.55) };
    case "proud": return { animate: { y: [0, -11, 0, -4, 0], scaleY: [1, 1.06, 0.94, 1.02, 1] }, transition: loop(0.9) };
    case "excited": return { animate: { y: [0, -14, 0], scaleY: [1, 1.06, 0.94, 1] }, transition: loop(0.5) };
    case "dance": return { animate: { x: [-3, 3, -3], rotate: [-4, 4, -4] }, transition: loop(0.9) };
    case "sleep": return { animate: { scaleY: [1, 1.035, 1], scaleX: [1, 1.015, 1] }, transition: loop(3.6) };
    case "yawn": return { animate: { scaleY: [1, 1.08, 1] }, transition: { duration: 1.6 } };
    // A step on each foot: the body rises with each step and shifts its weight side to side.
    case "walk": return { animate: { y: [0, -2.5, 0, -2.5, 0], rotate: [-1.6, 0, 1.6, 0, -1.6] }, transition: loop(0.5) };
    // Lifted: stretched a little by its own weight, legs kicking gently. The swing itself comes
    // from how you carry it (the desktop pet's physics).
    case "held": return { animate: { rotate: [-2.5, 2.5, -2.5], scaleY: 1.08, y: 0 }, transition: loop(1.3) };
    default: return { animate: { scaleY: [1, 1.025, 1], y: 0, x: 0, rotate: 0 }, transition: loop(3.2) };
  }
}

function Eyes({ pose, palette, look, blink, still, onDark, uid }: { pose: Pose; palette: Palette; look: { x: number; y: number }; blink: boolean; still?: boolean; onDark?: boolean; uid: string }) {
  const lx = 48, rx = 72, ey = 40;
  // On a panda's dark eye patches, closed eyes are drawn light so they still show.
  const line = onDark ? "#f6f2ea" : INK;
  if (pose === "sleep" || pose === "yawn") {
    return (
      <g stroke={line} strokeWidth={2.3} strokeLinecap="round" fill="none">
        <path d={`M${lx - 4.5} ${ey} Q${lx} ${ey + 4} ${lx + 4.5} ${ey}`} />
        <path d={`M${rx - 4.5} ${ey} Q${rx} ${ey + 4} ${rx + 4.5} ${ey}`} />
      </g>
    );
  }
  if (pose === "proud") {
    const star = (cx: number) => `M${cx} ${ey - 6.2} Q${cx + 1.1} ${ey - 1.1} ${cx + 6.2} ${ey} Q${cx + 1.1} ${ey + 1.1} ${cx} ${ey + 6.2} Q${cx - 1.1} ${ey + 1.1} ${cx - 6.2} ${ey} Q${cx - 1.1} ${ey - 1.1} ${cx} ${ey - 6.2} Z`;
    return (
      <motion.g
        initial={{ scale: 0.4, rotate: -30 }}
        animate={still ? { scale: 1, rotate: 0 } : { scale: [1, 1.18, 1], rotate: [0, 12, 0] }}
        transition={still ? { type: "spring", stiffness: 500, damping: 12 } : loop(0.8)}
        style={{ originX: "50%", originY: "50%" }}
      >
        {[lx, rx].map((cx) => (
          <g key={cx}>
            <path d={star(cx)} fill="#ffd24a" stroke="#e8a317" strokeWidth={0.8} strokeLinejoin="round" />
            <circle cx={cx - 1.4} cy={ey - 1.6} r={1.1} fill="#fff" opacity={0.9} />
          </g>
        ))}
      </motion.g>
    );
  }
  if (pose === "happy" || pose === "excited" || pose === "dance") {
    return (
      <g stroke={line} strokeWidth={2.4} strokeLinecap="round" fill="none">
        <path d={`M${lx - 4.5} ${ey + 1.5} Q${lx} ${ey - 4} ${lx + 4.5} ${ey + 1.5}`} />
        <path d={`M${rx - 4.5} ${ey + 1.5} Q${rx} ${ey - 4} ${rx + 4.5} ${ey + 1.5}`} />
      </g>
    );
  }
  if (pose === "love") {
    const heart = (cx: number) => `M${cx} ${ey + 4} C ${cx - 7} ${ey - 1}, ${cx - 4} ${ey - 7}, ${cx} ${ey - 3} C ${cx + 4} ${ey - 7}, ${cx + 7} ${ey - 1}, ${cx} ${ey + 4} Z`;
    return (
      <motion.g animate={still ? {} : { scale: [1, 1.15, 1] }} transition={loop(0.6)} style={{ originX: "50%", originY: "50%" }} fill="#ff4d7e">
        <path d={heart(lx)} />
        <path d={heart(rx)} />
      </motion.g>
    );
  }
  const big = pose === "curious" || pose === "held";
  const sad = pose === "sad";
  const ox = look.x * 1.6, oy = look.y * 1.3;
  const ry = big ? 6.6 : sad ? 4.8 : 6;
  const rxx = big ? 5.5 : 5;
  return (
    <g>
      {[lx, rx].map((cx) => (
        <motion.g key={cx} animate={{ scaleY: blink ? 0.08 : 1 }} transition={{ duration: 0.07 }} style={{ originX: "50%", originY: "50%" }}>
          {/* a dark rim, a warm iris that glows towards the bottom, then the pupil */}
          <ellipse cx={cx + ox} cy={ey + oy} rx={rxx} ry={ry} fill={INK} {...(onDark ? { stroke: "#f6f2ea", strokeWidth: 1, strokeOpacity: 0.75 } : {})} />
          <ellipse cx={cx + ox} cy={ey + oy + 0.6} rx={rxx - 0.9} ry={ry - 0.9} fill={`url(#iris-${uid})`} />
          <ellipse cx={cx + ox} cy={ey + oy + 0.2} rx={rxx - 2.3} ry={ry - 2.1} fill={INK} opacity={0.92} />
          {/* catchlights: a big one up top, a small one below, and a soft reflection along the bottom */}
          <ellipse cx={cx + ox + 1.7} cy={ey + oy - 2.4} rx={2.1} ry={2.3} fill="#fff" />
          <circle cx={cx + ox - 1.6} cy={ey + oy + 2.4} r={0.95} fill="#fff" opacity={0.85} />
          <path d={`M${cx + ox - 3} ${ey + oy + 3.6} Q${cx + ox} ${ey + oy + 5.4} ${cx + ox + 3} ${ey + oy + 3.6}`} stroke="#fff" strokeOpacity={0.28} strokeWidth={0.8} fill="none" strokeLinecap="round" />
        </motion.g>
      ))}
      {sad && (
        <g stroke={palette.dark} strokeWidth={1.6} strokeLinecap="round">
          <path d={`M${lx - 5} ${ey - 8} L${lx + 3} ${ey - 10}`} />
          <path d={`M${rx + 5} ${ey - 8} L${rx - 3} ${ey - 10}`} />
        </g>
      )}
    </g>
  );
}

function Mouth({ kind, pose, still }: { kind: PetKind; pose: Pose; still?: boolean }) {
  const open = pose === "yawn" || pose === "excited" || pose === "eat";
  if (open) {
    const ry = pose === "yawn" ? 4.5 : pose === "eat" ? 2.6 : 3.4;
    return (
      <motion.g animate={pose === "eat" && !still ? { scaleY: [1, 0.4, 1] } : {}} transition={loop(0.42)} style={{ originX: "50%", originY: "0%" }}>
        <ellipse cx={60} cy={53 + ry / 2} rx={3.4} ry={ry} fill="#7a2638" />
        <ellipse cx={60} cy={54.5 + ry} rx={2.2} ry={1.4} fill="#ff7d96" />
      </motion.g>
    );
  }
  if (pose === "happy" || pose === "proud") {
    return (
      <motion.g initial={{ scaleY: 0.3 }} animate={{ scaleY: 1 }} transition={{ type: "spring", stiffness: 500, damping: 14 }} style={{ originX: "50%", originY: "0%" }}>
        <path d="M54.2 50.4 Q60 59.5 65.8 50.4 Q60 52.2 54.2 50.4 Z" fill="#7a2638" />
        <path d="M57 55.2 Q60 57.8 63 55.2 Q60 54.2 57 55.2 Z" fill="#ff7d96" />
      </motion.g>
    );
  }
  const tongue = kind === "dog" && (pose === "dance" || pose === "love" || pose === "walk");
  return (
    <g>
      {tongue && (
        <motion.path d="M57.2 53 Q60 61 62.8 53 Z" fill="#ff7d96" animate={still ? {} : { scaleY: [1, 1.15, 1] }} transition={loop(0.5)} style={{ originX: "50%", originY: "0%" }} />
      )}
      <path
        d={
          kind === "orb"
            ? pose === "sad" ? "M56 54 Q60 51.5 64 54" : "M55.5 51.5 Q60 56 64.5 51.5"
            : kind === "dog" ? "M60 49.8 V52 M60 52 Q57 55.2 54 52.6 M60 52 Q63 55.2 66 52.6"
            : kind === "panda" ? (pose === "sad" ? "M56.5 54.5 Q60 52.5 63.5 54.5" : "M60 50.4 V52.4 M60 52.4 Q57.6 54.8 55.4 53 M60 52.4 Q62.4 54.8 64.6 53") : pose === "sad" ? "M56 53 Q60 50.5 64 53" : "M60 49.5 Q57.5 52.8 55 50.8 M60 49.5 Q62.5 52.8 65 50.8"
        }
        stroke={INK}
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
      />
    </g>
  );
}

function Accessories({ which, kind }: { which: Accessory; kind: PetKind }) {
  switch (which) {
    case "bow": {
      const [x, y] = kind === "cat" ? [76, 19] : kind === "panda" ? [79, 12] : [70, 15];
      return (
        <g transform={`translate(${x} ${y}) rotate(18)`}>
          <path d="M0 0 L-9 -6 Q-11 0 -9 6 Z" fill="#ff5d8f" />
          <path d="M0 0 L9 -6 Q11 0 9 6 Z" fill="#ff5d8f" />
          <circle r={3} fill="#ff86aa" />
        </g>
      );
    }
    case "scarf":
      return (
        <g>
          <path d="M38 61 Q60 72 82 61 L82 67 Q60 78 38 67 Z" fill="#ff5e5e" />
          <path d="M70 66 L76 82 L69 81 L65 68 Z" fill="#e94a4a" />
          <path d="M44 64.5 Q60 72 76 64.5" stroke="#fff" strokeOpacity={0.35} strokeWidth={1.4} fill="none" strokeDasharray="2 3" />
        </g>
      );
    case "glasses":
      return (
        <g stroke="#26222e" strokeWidth={2} fill="rgba(140,200,255,0.18)">
          <circle cx={48} cy={40} r={8.2} />
          <circle cx={72} cy={40} r={8.2} />
          <path d="M56 39 Q60 36.5 64 39" fill="none" />
        </g>
      );
    case "party":
      return (
        <g transform="translate(46 2) rotate(-16)">
          <path d="M0 22 L9 -4 L18 22 Z" fill="#8b7bff" />
          <path d="M3 13 L15 13 M5.5 6 L12.5 6" stroke="#ffd24a" strokeWidth={2.2} />
          <circle cx={9} cy={-5} r={3.4} fill="#ffd24a" />
        </g>
      );
    case "crown":
      return (
        <g transform="translate(47 4)">
          <path d="M0 14 L2 2 L8 9 L13 0 L18 9 L24 2 L26 14 Z" fill="#ffd24a" stroke="#e0a91c" strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx={13} cy={10} r={2} fill="#ff5d8f" />
        </g>
      );
    default:
      return null;
  }
}

/** The food in front of the pet while it eats: each one looks (and gets eaten) differently. */
function FoodDish({ food, still }: { food: Food; still?: boolean }) {
  const chew = (values: number[], d = 0.42) => (still ? {} : { animate: { scaleX: values, scaleY: values }, transition: loop(d) });
  return (
    <motion.g initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 22 }}>
      {food === "milk" && (
        <>
          {/* a bowl of milk, its surface rippling as it laps */}
          <path d="M40 91 L80 91 L75 100.5 L45 100.5 Z" fill="#5aa9ff" />
          <path d="M43 96 L77 96" stroke="#ffffff" strokeOpacity={0.25} strokeWidth={1.2} />
          <ellipse cx={60} cy={91} rx={20} ry={3.4} fill="#4a93e6" />
          <motion.ellipse cx={60} cy={91} rx={17.5} ry={2.4} fill="#f6f3ff" {...chew([1, 0.92, 1], 0.42)} style={{ originX: "50%", originY: "50%" }} />
          {!still && (
            <motion.circle cx={60} cy={91} r={2} fill="none" stroke="#d9d3ff" strokeWidth={0.8} animate={{ r: [1, 9], opacity: [0.9, 0] }} transition={loop(0.84, { ease: "easeOut" })} />
          )}
        </>
      )}
      {food === "fish" && (
        <>
          {/* a fish on a plate, getting nibbled from the head end */}
          <ellipse cx={60} cy={97} rx={22} ry={4} fill="#d8e6f5" />
          <ellipse cx={60} cy={96.2} rx={17} ry={2.6} fill="#eef5fc" />
          <motion.g {...(still ? {} : { animate: { rotate: [-3, 3, -3] }, transition: loop(0.42) })} style={{ originX: "50%", originY: "50%" }}>
            <path d="M70 93 L78 88.5 L77 93 L78 97.5 Z" fill="#ff9e5e" />
            <ellipse cx={60} cy={93} rx={11} ry={4.6} fill="#ffb27a" />
            <path d="M56 89 Q60 86 64 89" fill="#ff9e5e" />
            <path d="M58 93 Q61 90.6 64 93 M62 93 Q65 90.6 68 93" stroke="#e88446" strokeWidth={0.7} fill="none" />
            <circle cx={53.2} cy={92.2} r={1.1} fill={INK} />
            <path d="M51 94.6 Q52.5 95.4 54 94.6" stroke="#e88446" strokeWidth={0.7} fill="none" />
          </motion.g>
        </>
      )}
      {food === "bone" && (
        <>
          {/* a big bone, gnawed side to side */}
          <ellipse cx={60} cy={99} rx={20} ry={2.4} fill="#000" opacity={0.18} />
          <motion.g {...(still ? {} : { animate: { rotate: [-7, 7, -7], y: [0, -0.8, 0] }, transition: loop(0.5) })} style={{ originX: "50%", originY: "50%" }}>
            <rect x={47} y={91.6} width={26} height={5} rx={2.5} fill="#f4ead8" />
            <circle cx={46.5} cy={91.4} r={3.4} fill="#f4ead8" />
            <circle cx={46.5} cy={96.8} r={3.4} fill="#f4ead8" />
            <circle cx={73.5} cy={91.4} r={3.4} fill="#f4ead8" />
            <circle cx={73.5} cy={96.8} r={3.4} fill="#f4ead8" />
            <path d="M50 93.1 L70 93.1" stroke="#fffaf0" strokeWidth={1} strokeLinecap="round" />
            <path d="M50 95.6 L70 95.6" stroke="#d9c8a8" strokeWidth={0.8} strokeLinecap="round" />
          </motion.g>
        </>
      )}
      {food === "bamboo" && (
        <>
          {/* a bamboo stalk with leaves, munched from the near end */}
          <ellipse cx={60} cy={99.6} rx={19} ry={2} fill="#000" opacity={0.18} />
          <motion.g {...(still ? {} : { animate: { rotate: [-16, -10, -16], x: [0, -0.8, 0] }, transition: loop(0.42) })} style={{ originX: "50%", originY: "50%", rotate: -14 }}>
            <rect x={44} y={91.5} width={34} height={5.2} rx={2.4} fill="#7cc35a" />
            <rect x={44} y={91.5} width={34} height={1.6} rx={0.8} fill="#a6dd84" />
            <path d="M53 91.3 V96.9 M62 91.3 V96.9 M71 91.3 V96.9" stroke="#4f8f34" strokeWidth={1.1} />
            <path d="M71 91.4 C 74 85, 80 83.5, 85 84.5 C 81 87.5, 76 90, 71 91.4 Z" fill="#8fd36a" />
            <path d="M68 91.5 C 69 86.5, 72 83, 76 81.5 C 75 85.5, 72 89, 68 91.5 Z" fill="#6fb94e" />
            {/* the bitten end */}
            <path d="M44 91.4 Q46.4 92.6 44.6 94 Q46.6 95.2 44 96.8" fill="none" stroke="#e8f6d8" strokeWidth={1.2} strokeLinecap="round" />
          </motion.g>
        </>
      )}
      {food === "cookie" && (
        <>
          {/* a choc-chip cookie with a bite out of it */}
          <ellipse cx={60} cy={100.2} rx={10} ry={1.8} fill="#000" opacity={0.18} />
          <motion.g {...(still ? {} : { animate: { y: [0, 0.8, 0], rotate: [0, -4, 0] }, transition: loop(0.42) })} style={{ originX: "50%", originY: "50%" }}>
            <path d="M60 85 A7.5 7.5 0 1 0 67.05 89.93 A2.3 2.3 0 0 1 64.9 86.7 A2.3 2.3 0 0 1 62.2 85.4 A2.3 2.3 0 0 1 60 85 Z" fill="#d9a066" />
            <path d="M60 86.4 A6.1 6.1 0 1 0 65.8 90.6" stroke="#c48a4f" strokeWidth={0.7} fill="none" opacity={0.6} />
            <circle cx={56.6} cy={89.9} r={1.05} fill="#5a3a22" />
            <circle cx={59.2} cy={95.6} r={1.1} fill="#5a3a22" />
            <circle cx={63.6} cy={94.2} r={0.95} fill="#5a3a22" />
            <circle cx={55.9} cy={94.7} r={0.85} fill="#5a3a22" />
            <circle cx={60.9} cy={89.6} r={0.8} fill="#5a3a22" />
          </motion.g>
        </>
      )}
      {food === "charge" && (
        <>
          {/* a charging pad under the floating orb, energy rising up into it */}
          <ellipse cx={60} cy={100} rx={24} ry={3.2} fill="#0d2a3a" />
          <motion.ellipse cx={60} cy={99.4} rx={21} ry={2.3} fill="#7fe3ff" {...(still ? {} : { animate: { opacity: [0.55, 1, 0.55] }, transition: loop(0.6) })} />
          <ellipse cx={60} cy={99.2} rx={12} ry={1} fill="#ffffff" opacity={0.7} />
          {/* sparks climb either side of the orb (never across its face) */}
          {[
            [30, 0],
            [90, 0.45],
            [34, 0.9],
            [86, 1.35],
          ].map(([x, d]) => (
            <motion.path
              key={d}
              d={`M${x} 97 l-1.6 -3.4 h2.6 l-1.6 -3.4`}
              fill="none"
              stroke="#bff3ff"
              strokeWidth={1.3}
              strokeLinecap="round"
              strokeLinejoin="round"
              {...(still ? { opacity: 0.8 } : { animate: { y: [0, -12], x: [0, x < 60 ? 3 : -3], opacity: [0, 1, 0] }, transition: loop(1.8, { delay: d, ease: "easeOut" }) })}
            />
          ))}
        </>
      )}
      {food === "stardust" && (
        <>
          {/* a little heap of stardust, twinkling up into the orb */}
          <ellipse cx={60} cy={100.4} rx={26} ry={2} fill="#000" opacity={0.2} />
          <ellipse cx={60} cy={99.4} rx={22} ry={2.2} fill="#ffe7a3" opacity={0.85} />
          <circle cx={42} cy={99} r={0.7} fill="#fff" />
          <circle cx={62} cy={98.6} r={0.6} fill="#fff" />
          <circle cx={77} cy={99.6} r={0.5} fill="#fff" />
          {[
            [31, 0],
            [89, 0.3],
            [35, 0.6],
            [85, 0.9],
          ].map(([x, d]) => (
            <motion.path
              key={d}
              d={`M${x} 93 l0.9 2.1 l2.1 0.9 l-2.1 0.9 l-0.9 2.1 l-0.9 -2.1 l-2.1 -0.9 l2.1 -0.9 Z`}
              fill="#fff2c4"
              style={{ originX: `${x}px`, originY: "96px" }}
              {...(still ? { opacity: 0.8 } : { animate: { y: [0, -9], opacity: [0, 1, 0], scale: [0.6, 1.1, 0.5] }, transition: loop(1.1, { delay: d, ease: "easeOut" }) })}
            />
          ))}
        </>
      )}
    </motion.g>
  );
}

/** Over-ear headphones in the accent colour. */
function Headphones() {
  return (
    <g>
      <path d="M31 38 C 29 10, 91 10, 89 38" fill="none" stroke="#2a2733" strokeWidth={4.2} strokeLinecap="round" />
      <path d="M31 38 C 29 10, 91 10, 89 38" fill="none" stroke="#fff" strokeOpacity={0.12} strokeWidth={1.2} strokeLinecap="round" />
      <rect x={24.5} y={33} width={10} height={16} rx={4.5} fill="var(--accent)" />
      <rect x={85.5} y={33} width={10} height={16} rx={4.5} fill="var(--accent)" />
      <rect x={26.5} y={35} width={3} height={10} rx={1.5} fill="#fff" opacity={0.3} />
    </g>
  );
}



export function PetSvg({ kind, pose, palette, accessory, look = { x: 0, y: 0 }, variant = "full", still = false, food = "fish", headphones = false }: Props) {
  // Soft light from the top-left: a little lighter there, a little darker at the bottom edge.
  const uid = useId().replace(/:/g, "");
  const shade = (id: string, color: string, light: number, dark: number, cx = "38%", cy = "28%") => (
    <radialGradient id={`${id}-${uid}`} cx={cx} cy={cy} r="80%">
      <stop offset="0" style={{ stopColor: `color-mix(in oklab, ${color} ${100 - light}%, white)` }} />
      <stop offset="0.55" style={{ stopColor: color }} />
      <stop offset="1" style={{ stopColor: `color-mix(in oklab, ${color} ${100 - dark}%, black)` }} />
    </radialGradient>
  );
  const fill = (id: string) => `url(#${id}-${uid})`;
  // Iris: a warm colour drawn from the coat, brighter at the bottom like light passing through.
  const iris = kind === "panda" ? "#6b4a3a" : kind === "orb" ? palette.dark : `color-mix(in oklab, ${palette.dark} 70%, #b0702a)`;
  const defs = (
    <defs>
      {shade("head", palette.body, 26, 16)}
      {shade("body", palette.body, 18, 22, "40%", "22%")}
      {shade("orb", palette.body, 45, 30, "36%", "30%")}
      {shade("muzzle", palette.belly, 30, 8, "50%", "30%")}
      {shade("paw", kind === "panda" ? palette.dark : palette.belly, 22, 14, "45%", "25%")}
      <radialGradient id={`iris-${uid}`} cx="50%" cy="72%" r="70%">
        <stop offset="0" style={{ stopColor: `color-mix(in oklab, ${iris} 60%, white)` }} />
        <stop offset="0.55" style={{ stopColor: iris }} />
        <stop offset="1" style={{ stopColor: INK }} />
      </radialGradient>
      <linearGradient id={`ear-${uid}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style={{ stopColor: `color-mix(in oklab, ${palette.ear} 80%, white)` }} />
        <stop offset="1" style={{ stopColor: palette.ear }} />
      </linearGradient>
      <radialGradient id={`shadow-${uid}`} cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor="#000" stopOpacity={0.42} />
        <stop offset="0.6" stopColor="#000" stopOpacity={0.22} />
        <stop offset="1" stopColor="#000" stopOpacity={0} />
      </radialGradient>
    </defs>
  );
  const blink = useBlink(pose !== "sleep" && pose !== "love" && pose !== "happy");
  const head = still ? STILL : headMotion(pose);
  const body = still ? STILL : bodyMotion(pose);
  const earDroop = pose === "sad" || pose === "sleep";
  const earPerk = pose === "curious" || pose === "excited";
  const viewBox = variant === "head" ? "14 0 92 70" : "0 0 120 100";

  const headGroup = (
    <motion.g animate={head.animate} transition={head.transition} style={{ originX: "50%", originY: "90%" }}>
      {kind === "orb" ? null : kind === "cat" ? (
        <>
          {/* ears */}
          <motion.g
            animate={{ rotate: earDroop ? -16 : earPerk ? 6 : still ? 0 : [0, 0, -9, 0, 0] }}
            transition={earDroop || earPerk || still ? { type: "spring", stiffness: 200, damping: 12 } : loop(7, { times: [0, 0.8, 0.84, 0.9, 1] })}
            style={{ originX: "70%", originY: "100%" }}
          >
            <path d="M33 31 L37 7 L55 21 Z" fill={palette.body} stroke={palette.body} strokeWidth={5} strokeLinejoin="round" />
            <path d="M38.5 26 L40 14 L49.5 21.5 Z" fill={fill("ear")} strokeLinejoin="round" />
          </motion.g>
          <motion.g
            animate={{ rotate: earDroop ? 16 : earPerk ? -6 : 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 12 }}
            style={{ originX: "30%", originY: "100%" }}
          >
            <path d="M87 31 L83 7 L65 21 Z" fill={palette.body} stroke={palette.body} strokeWidth={5} strokeLinejoin="round" />
            <path d="M81.5 26 L80 14 L70.5 21.5 Z" fill={fill("ear")} />
          </motion.g>
        </>
      ) : kind === "panda" ? (
        <>
          {/* round dark ears; the left one twitches now and then */}
          {[
            { cx: 36.5, cy: 19.5, sign: -1 },
            { cx: 83.5, cy: 19.5, sign: 1 },
          ].map((e) => (
            <motion.g
              key={e.cx}
              animate={{ rotate: earDroop ? e.sign * 14 : earPerk ? -e.sign * 8 : still || e.sign > 0 ? 0 : [0, 0, -10, 0, 0], y: earPerk ? -1.5 : 0 }}
              transition={earDroop || earPerk || still || e.sign > 0 ? { type: "spring", stiffness: 220, damping: 12 } : loop(6.5, { times: [0, 0.8, 0.84, 0.9, 1] })}
              style={{ originX: e.sign < 0 ? "90%" : "10%", originY: "90%" }}
            >
              <circle cx={e.cx} cy={e.cy} r={9.2} fill={palette.ear} />
              <circle cx={e.cx} cy={e.cy + 0.8} r={4.6} fill={palette.ear} style={{ filter: "brightness(1.45)" }} />
            </motion.g>
          ))}
        </>
      ) : (
        <>
          <motion.path
            d="M35 24 C 21 24, 17 47, 25 57 C 31 63, 39 52, 42 32 Z"
            fill={palette.ear}
            animate={{ rotate: earDroop ? 8 : earPerk ? -14 : !still && (pose === "walk" || pose === "happy") ? [-6, 6, -6] : 0 }}
            transition={!still && (pose === "walk" || pose === "happy") ? loop(0.5) : { type: "spring", stiffness: 200, damping: 10 }}
            style={{ originX: "80%", originY: "10%" }}
          />
          <motion.path
            d="M85 24 C 99 24, 103 47, 95 57 C 89 63, 81 52, 78 32 Z"
            fill={palette.ear}
            animate={{ rotate: earDroop ? -8 : earPerk ? 14 : !still && (pose === "walk" || pose === "happy") ? [6, -6, 6] : 0 }}
            transition={!still && (pose === "walk" || pose === "happy") ? loop(0.5) : { type: "spring", stiffness: 200, damping: 10 }}
            style={{ originX: "20%", originY: "10%" }}
          />
        </>
      )}
      {/* head */}
      {kind === "orb" ? (
        <>
          <circle cx={60} cy={42} r={33} fill={palette.body} opacity={0.18} />
          <circle cx={60} cy={42} r={30} fill={fill("orb")} />
          <circle cx={60} cy={42} r={29.3} fill="none" stroke="#fff" strokeOpacity={0.16} strokeWidth={1.2} />
        </>
      ) : (
        <>
          {kind === "cat" && (
            <path
              d="M33 38 L26.5 44 L32 45.5 L27 50.5 L34 50.5 L31 55 L40 53 Z M87 38 L93.5 44 L88 45.5 L93 50.5 L86 50.5 L89 55 L80 53 Z"
              fill={fill("head")}
              strokeLinejoin="round"
            />
          )}
          <ellipse cx={60} cy={kind === "panda" ? 41 : 40} rx={kind === "panda" ? 32.5 : 30} ry={kind === "panda" ? 27.5 : 26} fill={fill("head")} />
          {/* soft shade under the chin and round the bottom of the face: it reads as round, not flat */}
          <ellipse cx={60} cy={58} rx={22} ry={6} fill="#000" opacity={0.07} />
        </>
      )}
      <ellipse cx={kind === "orb" ? 47 : 46} cy={kind === "orb" ? 25 : 22} rx={8} ry={3.4} transform={`rotate(-24 ${kind === "orb" ? 47 : 46} ${kind === "orb" ? 25 : 22})`} fill="#fff" opacity={kind === "orb" ? 0.42 : 0.16} />
      {kind === "cat" && palette.spot && (
        <g stroke={palette.spot} strokeWidth={2.6} strokeLinecap="round">
          <path d="M60 15.5 V21.5" />
          <path d="M53 17 L55 22" />
          <path d="M67 17 L65 22" />
        </g>
      )}
      {kind === "cat" && palette.spot && palette.belly === "#ffffff" && (
        <path d="M70 20 C 82 18, 90 30, 88 40 C 80 38, 72 30, 70 20 Z" fill={palette.spot} opacity={0.9} />
      )}
      {kind === "panda" && (
        <g fill={palette.dark}>
          <path d="M51.5 33.5 C 45 32, 37.5 38, 37.5 46 C 37.5 52.5, 43.5 54.5, 48.5 50.5 C 53.5 46.5, 56.5 41, 55.5 37 C 55 35, 53.5 34, 51.5 33.5 Z" />
          <path d="M68.5 33.5 C 75 32, 82.5 38, 82.5 46 C 82.5 52.5, 76.5 54.5, 71.5 50.5 C 66.5 46.5, 63.5 41, 64.5 37 C 65 35, 66.5 34, 68.5 33.5 Z" />
        </g>
      )}
      {kind === "dog" && <path d="M60 17 C 55.5 28, 55.5 37, 60 45 C 64.5 37, 64.5 28, 60 17 Z" fill={palette.belly} opacity={0.95} />}
      {/* muzzle */}
      {kind !== "orb" && <ellipse cx={60} cy={kind === "dog" ? 51 : 50.5} rx={kind === "dog" ? 13 : kind === "panda" ? 11.5 : 10.5} ry={kind === "dog" ? 9 : kind === "panda" ? 7.8 : 7.2} fill={fill("muzzle")} />}
      {/* blush */}
      <motion.g animate={{ opacity: pose === "love" || pose === "happy" || pose === "proud" ? 0.95 : 0.5 }}>
        <ellipse cx={41} cy={50} rx={4.6} ry={2.7} fill={BLUSH} />
        <ellipse cx={79} cy={50} rx={4.6} ry={2.7} fill={BLUSH} />
      </motion.g>
      <Eyes pose={pose} palette={palette} look={look} blink={blink} still={still} onDark={kind === "panda"} uid={uid} />
      {/* nose */}
      {kind === "orb" ? null : kind === "panda" ? (
        <g>
          <path d="M55 45.6 Q60 43.2 65 45.6 Q64.2 49.4 60 50.4 Q55.8 49.4 55 45.6 Z" fill={palette.dark} />
          <ellipse cx={58.4} cy={45.6} rx={1.6} ry={0.8} fill="#fff" opacity={0.55} />
        </g>
      ) : kind === "cat" ? (
        <g>
          <path d="M57.3 45.8 Q60 44.8 62.7 45.8 Q61.2 48.6 60 49 Q58.8 48.6 57.3 45.8 Z" fill="#ff8fa3" />
          <ellipse cx={59.2} cy={45.9} rx={1.1} ry={0.55} fill="#fff" opacity={0.65} />
        </g>
      ) : (
        <g>
          <ellipse cx={60} cy={46.5} rx={4.8} ry={3.3} fill="#2a1f22" />
          <ellipse cx={58.6} cy={45.4} rx={1.5} ry={0.9} fill="#fff" opacity={0.55} />
        </g>
      )}
      <Mouth kind={kind} pose={pose} still={still} />
      {kind === "cat" && (
        <g stroke={palette.dark} strokeOpacity={0.4} strokeWidth={1.1} strokeLinecap="round">
          <path d="M40 48 L27 46" />
          <path d="M40 51.5 L27.5 53.5" />
          <path d="M80 48 L93 46" />
          <path d="M80 51.5 L92.5 53.5" />
        </g>
      )}
      <Accessories which={accessory === "scarf" ? "none" : accessory} kind={kind} />
      {headphones && <Headphones />}
    </motion.g>
  );

  if (variant === "head") {
    return (
      <svg viewBox={viewBox} className="h-full w-full overflow-visible">
        {defs}
        {headGroup}
      </svg>
    );
  }

  // The orb has no body: it floats above its shadow.
  if (kind === "orb") {
    return (
      <svg viewBox={viewBox} className="h-full w-full overflow-visible">
        {defs}
        <motion.ellipse cx={60} cy={97} rx={20} ry={2.6} fill="#000" opacity={0.3} animate={still ? {} : { scaleX: [1, 0.86, 1], opacity: [0.3, 0.2, 0.3] }} transition={loop(2.8)} style={{ originX: "50%", originY: "50%" }} />
        <motion.g animate={still ? { y: 0 } : pose === "sleep" ? { y: 4 } : { y: [0, -4, 0] }} transition={still || pose === "sleep" ? { duration: 0.6 } : loop(2.8)}>
          <g transform="translate(0 22)">{headGroup}</g>
        </motion.g>
        {pose === "eat" && <FoodDish food={food} still={still} />}
      </svg>
    );
  }

  const wagFast = pose === "happy" || pose === "excited" || pose === "dance" || pose === "love";
  return (
    <svg viewBox={viewBox} className="h-full w-full overflow-visible">
      {defs}
      <ellipse cx={60} cy={97} rx={30} ry={4} fill={`url(#shadow-${uid})`} />
      <motion.g animate={body.animate} transition={body.transition} style={{ originX: "50%", originY: "100%" }}>
        {/* tail */}
        {kind === "panda" ? null : kind === "cat" ? (
          <motion.path
            d="M78 86 C 98 88, 104 70, 96 58"
            stroke={palette.body}
            strokeWidth={7.5}
            strokeLinecap="round"
            fill="none"
            animate={{ rotate: pose === "sleep" ? 0 : wagFast ? [-14, 10, -14] : [-6, 8, -6] }}
            transition={loop(wagFast ? 0.7 : 2.6)}
            style={{ originX: "0%", originY: "100%" }}
          />
        ) : (
          <motion.path
            d="M79 84 Q93 80 95 66"
            stroke={palette.body}
            strokeWidth={7}
            strokeLinecap="round"
            fill="none"
            animate={{ rotate: pose === "sleep" ? 0 : wagFast ? [-22, 22, -22] : pose === "sad" ? 30 : [-8, 8, -8] }}
            transition={pose === "sad" ? { duration: 0.5 } : loop(wagFast ? 0.28 : 1.6)}
            style={{ originX: "0%", originY: "100%" }}
          />
        )}
        <ellipse cx={60} cy={79} rx={23} ry={18} fill={fill("body")} />
        {/* a fluffy chest: soft tufts peeking out above the belly (drawn behind it) */}
        {kind !== "panda" && (
          <path
            d="M50 79 Q50.5 73.5 53.5 72.5 Q55 75 56.5 73 Q58 69.8 60 71.6 Q62 69.8 63.5 73 Q65 75 66.5 72.5 Q69.5 73.5 70 79 Z"
            fill={palette.belly}
          />
        )}
        <ellipse cx={60} cy={83} rx={12.5} ry={11} fill={fill("muzzle")} />
        <ellipse cx={60} cy={65.5} rx={17} ry={4.2} fill="#000" opacity={0.12} />
        {kind === "panda" && (
          <g fill={palette.dark}>
            {/* the dark band across the shoulders, and the two arms */}
            <path d="M39 72 Q60 61 81 72 Q78 76 72 75 Q60 70 48 75 Q42 76 39 72 Z" />
            <motion.ellipse cx={41.5} cy={80} rx={6.6} ry={10.5} transform="rotate(18 41.5 80)" animate={!still && (pose === "dance" || pose === "excited") ? { y: [0, -2.5, 0] } : { y: 0 }} transition={loop(0.45)} />
            <motion.ellipse cx={78.5} cy={80} rx={6.6} ry={10.5} transform="rotate(-18 78.5 80)" animate={!still && (pose === "dance" || pose === "excited") ? { y: [-2.5, 0, -2.5] } : { y: 0 }} transition={loop(0.45)} />
          </g>
        )}
        {/* paws */}
        <motion.ellipse
          cx={50} cy={94} rx={6.5} ry={4.2} fill={fill("paw")}
          animate={pose === "walk" ? { y: [0, -3, 0, 0] } : pose === "dance" ? { y: [0, -2, 0] } : pose === "held" ? { y: 4 } : { y: 0 }}
          transition={loop(pose === "walk" ? 0.5 : 0.9)}
        />
        <motion.ellipse
          cx={70} cy={94} rx={6.5} ry={4.2} fill={fill("paw")}
          animate={pose === "walk" ? { y: [0, 0, 0, -3, 0] } : pose === "dance" ? { y: [-2, 0, -2] } : pose === "held" ? { y: 4 } : { y: 0 }}
          transition={loop(pose === "walk" ? 0.5 : 0.9)}
        />
        {/* toe beans */}
        <g stroke={kind === "panda" ? "#000" : palette.dark} strokeOpacity={0.28} strokeWidth={0.9} strokeLinecap="round">
          {pose !== "walk" && pose !== "dance" && pose !== "held" && (
            <>
              <path d="M48.2 95.2 V97" />
              <path d="M51.8 95.2 V97" />
              <path d="M68.2 95.2 V97" />
              <path d="M71.8 95.2 V97" />
            </>
          )}
        </g>
        {accessory === "scarf" && <Accessories which="scarf" kind={kind} />}
        {headGroup}
      </motion.g>
      {pose === "eat" && <FoodDish food={food} still={still} />}
    </svg>
  );
}
