/** The pet's home as it stands on Home and in the Pet room: click it to send the pet for a nap,
 *  to wake it, or to call it back in from the desktop. */
import { motion } from "motion/react";
import { useId } from "react";
import { callPetHome } from "../state/buddy";
import { paletteOf, react, usePet } from "../state/pet";
import { useSettings } from "../state/settings";
import { HOME_NAME, PetHome } from "./PetHome";

export function HomeSpot({ className }: { className: string }) {
  const kind = usePet((s) => s.kind);
  const name = usePet((s) => s.name);
  const pal = usePet((s) => s.palette);
  const out = usePet((s) => s.out);
  const asleep = usePet((s) => s.pose === "sleep");
  const on = useSettings((s) => s.petHome && s.petEnabled);
  const uid = useId().replace(/:/g, "");
  if (!on) return null;
  const palette = paletteOf(kind, pal);
  const where = HOME_NAME[kind];
  const title = out ? `Call ${name} home` : asleep ? `Wake ${name}` : `${name}'s ${where}: send ${name} for a nap`;
  return (
    <motion.button
      key={kind}
      title={title}
      aria-label={title}
      initial={{ opacity: 0, y: 8, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 380, damping: 24 }}
      onClick={() => {
        if (out) return callPetHome();
        if (asleep) return react("yawn", 1500, "Good morning!");
        react("sleep", 2400, `Home sweet ${where.split(" ").pop()}`);
        usePet.setState({ poseUntil: Date.now() + 90_000 });
      }}
      className={className}
    >
      <PetHome kind={kind} name={name} glow={kind === "cat" ? palette.ear : palette.body} uid={uid} />
    </motion.button>
  );
}

/** The pet is napping at its home (Home and the Pet room walk it over there). */
export function useNapAtHome() {
  const asleep = usePet((s) => s.pose === "sleep" && !s.out);
  const home = useSettings((s) => s.petHome && s.petEnabled);
  return asleep && home;
}

/** Walks to the home for a nap and back out after; a slow, soft walk, never a jump. */
export const NAP_WALK = { type: "spring", stiffness: 60, damping: 16, mass: 1.2 } as const;
