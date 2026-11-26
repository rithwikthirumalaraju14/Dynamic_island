/**
 * Your pet (or, with the pet off, the notch's eyes) listening along in the player: it moves to
 * the beat, in step with the face in the header and the eyes on the notch, and shows the same
 * reactions (a heart when you like a song, a wink on a skip…).
 */
import { motion, useMotionValue } from "motion/react";
import { useEffect, useState } from "react";
import { Eye, type Mood } from "../../island/LivingEyes";
import { PetSvg } from "../../pet/PetSvg";
import { BEAT_STYLE, useFaceMood } from "../../state/face";
import { useMusic } from "../../state/music";
import { paletteOf, usePet, type Pose } from "../../state/pet";
import { useSettings } from "../../state/settings";

const POSE: Partial<Record<Mood, Pose>> = { love: "love", wow: "excited", think: "curious", wink: "happy", happy: "happy", vibe: "dance" };

export function Companion({ size = 30 }: { size?: number }) {
  const petOn = useSettings((s) => s.petEnabled);
  const eyesOn = useSettings((s) => s.livingNotch);
  const playing = useMusic((s) => s.status === "playing");
  const shared = useFaceMood();
  const pet = usePet();
  const lx = useMotionValue(0);
  const ly = useMotionValue(0.15);
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const next = () =>
      (t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 110);
        next();
      }, 2600 + Math.random() * 3200));
    next();
    return () => clearTimeout(t);
  }, []);
  if (!petOn && !eyesOn) return null;
  const mood: Mood = shared ?? (playing ? "vibe" : "open");
  const pose: Pose = POSE[mood] ?? "idle";
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none inline-grid shrink-0 place-items-center"
      style={{ width: size * 1.25, height: size }}
      animate={playing ? { rotate: [-4, 4, -4] } : { rotate: 0 }}
      transition={playing ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
    >
      {petOn ? (
        <span className="block" style={{ ...BEAT_STYLE, width: size * 1.2, height: size }}>
          <PetSvg kind={pet.kind} pose={pose} palette={paletteOf(pet.kind, pet.palette)} accessory="none" variant="head" headphones={playing} />
        </span>
      ) : (
        <svg viewBox="0 0 46 18" className="overflow-visible" style={{ ...BEAT_STYLE, width: size * 1.2, height: size * 0.45, color: "#f4f6ff", filter: "drop-shadow(0 0 4px rgb(244 246 255 / 0.5))" }}>
          <Eye cx={14} side={-1} mood={mood} blink={blink} lx={lx} ly={ly} />
          <Eye cx={32} side={1} mood={mood} blink={blink} lx={lx} ly={ly} />
        </svg>
      )}
    </motion.span>
  );
}
