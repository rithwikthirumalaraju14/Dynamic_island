import { create } from "zustand";
import { persist } from "../lib/persist";
import { bus } from "../lib/bus";
import { play } from "../lib/sound";
import { clamp } from "../lib/util";
import { useLive } from "./live";
import type { PetKind } from "./settings";
import { PALETTES, paletteOf } from "../pet/palettes";

// The colourways live in pet/palettes.ts (plain data, so the website can use them without the app's state).
export { PALETTES, paletteOf };
import { SPECIES } from "../pet/species";

export type Pose = "idle" | "happy" | "love" | "eat" | "sleep" | "dance" | "curious" | "yawn" | "walk" | "excited" | "sad" | "held" | "proud" | "work";
export type Accessory = "none" | "bow" | "scarf" | "glasses" | "party" | "crown";
export type Food = "fish" | "bone" | "cookie" | "milk" | "bamboo" | "charge" | "stardust";

export const ACCESSORIES: { id: Accessory; label: string; level: number }[] = [
  { id: "none", label: "None", level: 1 },
  { id: "bow", label: "Bow", level: 2 },
  { id: "scarf", label: "Scarf", level: 3 },
  { id: "glasses", label: "Glasses", level: 5 },
  { id: "party", label: "Party hat", level: 7 },
  { id: "crown", label: "Crown", level: 10 },
];

interface PetState {
  kind: PetKind;
  name: string;
  palette: string;
  accessory: Accessory;
  fullness: number;
  happiness: number;
  energy: number;
  xp: number;
  level: number;
  bornAt: number;
  lastTick: number;
  totalPets: number;
  totalFeeds: number;
  /** The pet is out roaming the desktop in the buddy window. */
  out: boolean;
  // ephemeral
  pose: Pose;
  poseUntil: number;
  bubble: { text: string; until: number } | null;
  particles: { id: number; kind: "heart" | "zzz" | "star" | "note" | "crumb" | "drop" | "leaf"; until: number }[];
  /** What it's eating right now (drawn in the "eat" pose). */
  food: Food;
  set: (patch: Partial<PetState>) => void;
}

export const xpForLevel = (level: number) => Math.round(40 * Math.pow(level, 1.45));

export const usePet = create<PetState>((set) => ({
  kind: "cat",
  name: "Tom",
  palette: "ginger",
  accessory: "none",
  fullness: 80,
  happiness: 80,
  energy: 90,
  xp: 0,
  level: 1,
  bornAt: Date.now(),
  lastTick: Date.now(),
  totalPets: 0,
  totalFeeds: 0,
  out: false,
  pose: "idle",
  poseUntil: 0,
  bubble: null,
  particles: [],
  food: "fish",
  set: (patch) => set(patch),
}));


let particleId = 0;
export function burst(kind: PetState["particles"][number]["kind"], count = 3, ms = 1600) {
  const until = Date.now() + ms;
  usePet.setState((s) => ({
    particles: [...s.particles.filter((p) => p.until > Date.now()), ...Array.from({ length: count }, () => ({ id: ++particleId, kind, until }))],
  }));
}

export function react(pose: Pose, ms = 2400, bubble?: string) {
  usePet.setState({
    pose,
    poseUntil: Date.now() + ms,
    ...(bubble ? { bubble: { text: bubble, until: Date.now() + Math.max(ms, 2200) } } : {}),
  });
}

export function gainXp(amount: number) {
  const s = usePet.getState();
  let { xp, level } = s;
  xp += amount;
  let leveled = false;
  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level++;
    leveled = true;
  }
  usePet.setState({ xp, level });
  if (leveled) {
    bus.emit("pet:levelup", { level });
    react("excited", 3200, `Level ${level}!`);
    burst("star", 8, 2200);
    play("chime");
  }
}

const voice = () => play(SPECIES[usePet.getState().kind].sound);

let lastPet = 0;
export function petThePet() {
  const now = Date.now();
  const s = usePet.getState();
  if (s.pose === "sleep" && now < s.poseUntil) {
    react("yawn", 1600, "*yawn*… oh hi!");
    usePet.setState({ energy: clamp(s.energy + 5, 0, 100) });
    return;
  }
  usePet.setState({ happiness: clamp(s.happiness + 6, 0, 100), totalPets: s.totalPets + 1 });
  react("love", 1800);
  burst("heart", 3);
  if (now - lastPet > 4000) {
    gainXp(2);
    voice();
  }
  lastPet = now;
  bus.emit("pet:petted", null);
}

export function feed(food: Food) {
  const s = usePet.getState();
  if (s.fullness >= 98) {
    react("happy", 1600, SPECIES[s.kind].full);
    return;
  }
  const amount = { fish: 28, bone: 28, bamboo: 28, charge: 28, cookie: 14, stardust: 14, milk: 18 }[food];
  usePet.setState({
    fullness: clamp(s.fullness + amount, 0, 100),
    happiness: clamp(s.happiness + 4, 0, 100),
    // Charging an orb perks it up as well.
    ...(food === "charge" ? { energy: clamp(s.energy + 12, 0, 100) } : {}),
    totalFeeds: s.totalFeeds + 1,
    food,
  });
  react("eat", 2200);
  burst(food === "milk" ? "drop" : food === "bamboo" ? "leaf" : food === "charge" || food === "stardust" ? "star" : "crumb", 4, 1200);
  gainXp(3);
  bus.emit("pet:fed", food);
}

export function playWith() {
  const s = usePet.getState();
  if (s.energy < 15) {
    react("yawn", 1800, "Too sleepy…");
    return;
  }
  usePet.setState({ happiness: clamp(s.happiness + 14, 0, 100), energy: clamp(s.energy - 8, 0, 100) });
  react("excited", 2600);
  burst("star", 4);
  gainXp(4);
  voice();
}

export function mood(s: Pick<PetState, "fullness" | "happiness" | "energy"> & { kind?: PetKind }) {
  if (s.energy < 20) return { label: "Sleepy", color: "#b9c4ff" };
  if (s.fullness < 25) return { label: s.kind === "orb" ? "Low charge" : "Hungry", color: "#ff9f6e" };
  if (s.happiness < 30) return { label: "Lonely", color: "#ff6f9c" };
  if (s.happiness > 80 && s.fullness > 60) return { label: "Ecstatic", color: "#ffd24a" };
  return { label: "Content", color: "#3fe0b0" };
}

/** Applies stat decay for elapsed time (including while the app was closed). */
function tick() {
  const s = usePet.getState();
  const now = Date.now();
  const mins = (now - s.lastTick) / 60000;
  if (mins < 0.25) return;
  const sleeping = s.pose === "sleep";
  usePet.setState({
    fullness: clamp(s.fullness - mins / 7, 0, 100),
    happiness: clamp(s.happiness - mins / 10, 0, 100),
    energy: clamp(s.energy + (sleeping ? mins * 2.5 : -mins / 9), 0, 100),
    lastTick: now,
  });
}

let lastInteraction = Date.now();
const IDLE_ACTS: [Pose, number, string?][] = [
  ["yawn", 1800],
  ["walk", 5200],
  ["curious", 2200],
  ["happy", 1800],
  ["walk", 4200],
];

/** Picks the pet's pose each second: reactions > music > sleep > idle fidgets. */
export function startPetBrain() {
  const offs = [
    bus.on("todo:completed", () => {
      lastInteraction = Date.now();
      react("proud", 2400, pick(["Nice!", "Yay!", "Done!", "Proud of you!"]));
      burst("star", 3);
      gainXp(8);
    }),
    bus.on("timer:done", () => {
      react("excited", 3000, "Time's up!");
      gainXp(12);
    }),
    bus.on("stash:added", () => react("curious", 1600, "Ooh, saved!")),
    bus.on("clip:copied", () => react("curious", 1200)),
    bus.on("media:started", () => {
      burst("note", 3);
    }),
    bus.on("battery:low", () => react("sad", 2600, "Battery low…")),
    bus.on("battery:plugged", () => react("happy", 1600)),
    bus.on("pet:petted", () => (lastInteraction = Date.now())),
    bus.on("pet:fed", () => (lastInteraction = Date.now())),
  ];

  let nextFidget = Date.now() + 9000;
  const loop = setInterval(() => {
    tick();
    const s = usePet.getState();
    const now = Date.now();
    if (s.bubble && s.bubble.until < now) usePet.setState({ bubble: null });
    if (s.particles.length && s.particles.every((p) => p.until < now)) usePet.setState({ particles: [] });
    if (s.poseUntil > now) return;

    const hour = new Date().getHours();
    const nightOwl = (hour >= 1 && hour < 6) && now - lastInteraction > 5 * 60000;
    const bored = now - lastInteraction > 25 * 60000;
    const playing = !!useLive.getState().media?.playing;

    if (s.pose === "sleep" && s.energy < 95 && !playing) return;
    if (s.energy < 12 || nightOwl || (bored && !playing)) {
      usePet.setState({ pose: "sleep", poseUntil: now + 60000 });
      burst("zzz", 2, 3000);
      return;
    }
    if (playing) {
      if (s.pose !== "dance") usePet.setState({ pose: "dance", poseUntil: 0 });
      if (Math.random() < 0.15) burst("note", 1, 1800);
      return;
    }
    if (now > nextFidget) {
      const [pose, ms] = pick(IDLE_ACTS);
      const sad = s.fullness < 20 || s.happiness < 20;
      react(sad ? "sad" : pose, ms, sad ? (s.fullness < 20 ? (s.kind === "orb" ? "Running low…" : "I'm hungry…") : "Play with me?") : undefined);
      nextFidget = now + 8000 + Math.random() * 14000;
      return;
    }
    if (s.pose !== "idle") usePet.setState({ pose: "idle", poseUntil: 0 });
  }, 1000);

  return () => {
    clearInterval(loop);
    offs.forEach((f) => f());
  };
}

export function notePetInteraction() {
  lastInteraction = Date.now();
  const s = usePet.getState();
  if (s.pose === "sleep" && s.energy > 30) usePet.setState({ pose: "yawn", poseUntil: Date.now() + 1500 });
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export const hydratePet = () =>
  persist(usePet, {
    key: "pet",
    version: 1,
    pick: (s) => ({
      kind: s.kind, name: s.name, palette: s.palette, accessory: s.accessory,
      fullness: Math.round(s.fullness), happiness: Math.round(s.happiness), energy: Math.round(s.energy),
      xp: s.xp, level: s.level, bornAt: s.bornAt, lastTick: s.lastTick, totalPets: s.totalPets, totalFeeds: s.totalFeeds, out: s.out,
    }),
    // Peek (the eyes) moved out of the pets into the notch itself: those pets become cats.
    apply: (d) => ((d.kind as string) === "eyes" ? { ...d, kind: "cat" as const, palette: "ginger" } : d),
  });
