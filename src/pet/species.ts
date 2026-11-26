/**
 * Every kind of pet, in one place: its name, icon, voice and the foods it eats. The drawing
 * lives in PetSvg (each species shares the body and poses, with its own head, ears and tail);
 * the colourways live in PALETTES (state/pet.ts). To add a species, add it here, there and there.
 */
import { BatteryCharging, Bone, Cat, Cookie, Dog, Drumstick, Fish, Leaf, Milk, Orbit, Panda, Sparkles, Zap, type LucideIcon } from "lucide-react";
import type { SoundName } from "../lib/sound";
import type { Food } from "../state/pet";
import type { PetKind } from "../state/settings";

export interface Species {
  label: string;
  /** For pickers that list families ("Cats", "Pandas"). */
  plural: string;
  icon: LucideIcon;
  sound: SoundName;
  /** What it says when you pick it. */
  hello: string;
  /** Its first food is the main meal, its last the treat (the desktop pet's Treat button). */
  foods: { id: Food; icon: LucideIcon; label: string }[];
  /** The hunger meter, the Feed button and what it says when it's full ("Charge" for the orb). */
  meter: { label: string; icon: LucideIcon };
  feedVerb: string;
  full: string;
}

const EATS = { meter: { label: "Fullness", icon: Drumstick }, feedVerb: "Feed", full: "I'm stuffed!" };

export const SPECIES: Record<PetKind, Species> = {
  cat: {
    label: "Cat",
    plural: "Cats",
    icon: Cat,
    sound: "meow",
    hello: "Meow!",
    ...EATS,
    foods: [
      { id: "fish", icon: Fish, label: "Fish" },
      { id: "milk", icon: Milk, label: "Milk" },
      { id: "cookie", icon: Cookie, label: "Treat" },
    ],
  },
  dog: {
    label: "Dog",
    plural: "Dogs",
    icon: Dog,
    sound: "woof",
    hello: "Woof!",
    ...EATS,
    foods: [
      { id: "bone", icon: Bone, label: "Bone" },
      { id: "milk", icon: Milk, label: "Milk" },
      { id: "cookie", icon: Cookie, label: "Biscuit" },
    ],
  },
  panda: {
    label: "Panda",
    plural: "Pandas",
    icon: Panda,
    sound: "squeak",
    hello: "Hi hi!",
    ...EATS,
    foods: [
      { id: "bamboo", icon: Leaf, label: "Bamboo" },
      { id: "milk", icon: Milk, label: "Milk" },
      { id: "cookie", icon: Cookie, label: "Treat" },
    ],
  },
  orb: {
    label: "Orb",
    plural: "Orbs",
    icon: Orbit,
    sound: "pop",
    hello: "Hello!",
    // An orb doesn't eat: it charges up, with a pinch of stardust as a treat.
    meter: { label: "Charge", icon: BatteryCharging },
    feedVerb: "Charge",
    full: "Fully charged!",
    foods: [
      { id: "charge", icon: Zap, label: "Charge up" },
      { id: "stardust", icon: Sparkles, label: "Stardust" },
    ],
  },
};

export const SPECIES_IDS = Object.keys(SPECIES) as PetKind[];

/** The small snack a species gets from the desktop pet's Treat button. */
export const treatOf = (kind: PetKind): Food => SPECIES[kind].foods[SPECIES[kind].foods.length - 1].id;
