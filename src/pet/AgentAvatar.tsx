/**
 * An agent's character in its current mood: a dot-face bot, or a cat/dog breed.
 *
 * The pet acts out what its agent is doing: a small prop badge shows the current kind of step
 * (pencil while editing, terminal while running a command, magnifier while searching…), its pose
 * follows the step, and a soft status glow says working / needs you / done at a glance.
 * In the pill (`still`) only the badge and glow change, so a long session costs nothing.
 */
import { BookOpen, Bot, Check, Globe, ListChecks, Pencil, Search, TerminalSquare, Users, type LucideIcon } from "lucide-react";
import { useSettings } from "../state/settings";
import type { AgentPet } from "../state/agentProfiles";
import type { SessionState } from "../state/agents";
import { paletteOf, type Pose } from "../state/pet";
import { DotFace, type AgentMood } from "./DotFace";
import { PetSvg } from "./PetSvg";

const PROP: Record<string, LucideIcon> = { edit: Pencil, read: BookOpen, run: TerminalSquare, search: Search, web: Globe, agent: Users, plan: ListChecks };

/** The pose a breed pet takes for what its agent is doing. */
function poseFor(mood: AgentMood, activity?: string, failed?: boolean): Pose {
  if (failed) return "sad";
  if (mood === "waiting") return "held";
  if (mood === "done") return "happy";
  if (mood === "idle") return "idle";
  if (activity === "edit") return "excited";
  if (activity === "run") return "walk";
  return "curious";
}

const WARN = "#ffc94a";
const GOOD = "var(--color-good, #3fe0b0)";

export const moodOf = (state: SessionState | undefined): AgentMood => (state === "working" ? "working" : state === "waiting" ? "waiting" : state === "done" ? "done" : "idle");

export function AgentAvatar({
  pet,
  color,
  state,
  size = 28,
  still = true,
  activity,
  failed,
  glow = true,
  simple,
}: {
  pet: AgentPet;
  color: string;
  state?: SessionState;
  size?: number;
  still?: boolean;
  /** The current step's kind ("edit", "run", …): shown as the pet's prop. */
  activity?: string;
  /** The latest step failed: the pet looks sad for it. */
  failed?: boolean;
  /** Soft status ring behind the pet. */
  glow?: boolean;
  /** Draw a simple badge instead of a pet (default: when pets are turned off in Settings). */
  simple?: boolean;
}) {
  const petsOff = useSettings((s) => !(s.petEnabled || s.agentPetsWithoutMochi));
  const mood = moodOf(state);
  const ring = failed && mood === "working" ? "var(--color-bad, #ff6b6b)" : mood === "waiting" ? WARN : mood === "done" ? GOOD : mood === "working" ? color : "transparent";
  const badge = Math.max(10, Math.round(size * 0.42));
  const Prop = mood === "working" && activity ? PROP[activity] : undefined;

  const halo = glow && mood !== "idle" && (
    <span
      aria-hidden
      className={mood === "waiting" ? "dot-alert absolute inset-[-3px] rounded-full" : "absolute inset-[-3px] rounded-full"}
      // Static glow (no animated shadow); only "needs you" breathes, via opacity.
      style={{ background: `radial-gradient(closest-side, color-mix(in oklab, ${ring} 34%, transparent), transparent)` }}
    />
  );

  // Finished: one soft green ripple, and the tick pops in.
  const burst = mood === "done" && (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      <span className="agent-done-ring absolute inset-[-2px] rounded-full" />
      <span className="agent-done-ring absolute inset-[-2px] rounded-full [animation-delay:0.25s]" />
    </span>
  );

  const status = mood !== "idle" && (
    <span
      className={`absolute -right-0.5 -bottom-0.5 grid place-items-center rounded-full ring-2 ring-[#0b0b0f] ${mood === "done" ? "agent-done-pop" : ""}`}
      style={{ width: badge, height: badge, background: mood === "waiting" ? WARN : mood === "done" ? GOOD : color }}
    >
      {mood === "done" ? (
        <Check size={badge * 0.66} strokeWidth={3.2} className="text-black" />
      ) : mood === "waiting" ? (
        <span className="leading-none font-black text-black" style={{ fontSize: badge * 0.7 }}>
          !
        </span>
      ) : Prop ? (
        <Prop size={badge * 0.62} strokeWidth={2.6} className="text-black/80" />
      ) : (
        <span className="dot-think h-1/2 w-1/2 rounded-full bg-black/70" />
      )}
    </span>
  );

  // Pets off: a clean badge in the agent's colour, showing what it's doing.
  if (simple ?? petsOff) {
    const Glyph = Prop ?? Bot;
    return (
      <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
        {halo}
        <span
          className="relative grid place-items-center rounded-[32%] ring-1"
          style={{ width: size * 0.86, height: size * 0.86, background: `color-mix(in oklab, ${color} 20%, #121217)`, color, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 35%, transparent)` }}
        >
          <Glyph size={size * 0.44} strokeWidth={2.2} />
        </span>
        {mood !== "idle" && !Prop && status}
        {mood === "waiting" && Prop && status}
      </span>
    );
  }

  if (pet.family === "dots")
    return (
      <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
        {halo}
        <DotFace variant={pet.variant} color={color} mood={failed ? "idle" : mood} size={size} />
        {Prop && status}
      </span>
    );

  return (
    <span className="relative inline-block shrink-0" style={{ width: size * 1.2, height: size }}>
      {halo}
      {burst}
      <PetSvg kind={pet.family} pose={poseFor(mood, activity, failed)} palette={paletteOf(pet.family, pet.variant)} accessory="none" variant="head" still={still} />
      {status}
    </span>
  );
}

/** Little helpers next to a pet while its agent runs sub-agents (one mini pet each, max 3). */
export function Helpers({ pet, color, count }: { pet: AgentPet; color: string; count: number }) {
  if (count <= 0) return null;
  const shown = Math.min(3, count);
  return (
    <span className="flex items-end -space-x-1.5" title={`${count} helper agent${count > 1 ? "s" : ""} working`}>
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className="dot-glance inline-block" style={{ animationDelay: `${i * 0.4}s` }}>
          <AgentAvatar pet={pet} color={color} size={14} />
        </span>
      ))}
      {count > shown && <span className="pl-2 text-[9.5px] font-semibold text-ink-3">+{count - shown}</span>}
    </span>
  );
}
