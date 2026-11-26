import { create } from "zustand";
import { agentInfo } from "../lib/agentCatalog";
import { persist } from "../lib/persist";
import type { PetKind } from "./settings";

/**
 * Each agent gets its own little character so you can tell them apart at a glance:
 * a dot-face bot ("dots") or one of Mochi's species (cat, dog, panda) in any colourway.
 */
export type PetFamily = "dots" | PetKind;
export interface AgentPet {
  family: PetFamily;
  /** dots: orb | pixel | bot | visor · cat/dog: a breed id from PALETTES. */
  variant: string;
}

export const DOT_VARIANTS: { id: string; label: string }[] = [
  { id: "orb", label: "Orb" },
  { id: "pixel", label: "Pixel" },
  { id: "bot", label: "Bot" },
  { id: "visor", label: "Visor" },
];

interface ProfileOverride {
  pet?: AgentPet;
  /** Hide this agent's live sessions from the pill (they still show on the Agents page). */
  quiet?: boolean;
}

interface AgentProfilesState {
  overrides: Record<string, ProfileOverride>;
  setPet: (id: string, pet: AgentPet) => void;
  setQuiet: (id: string, quiet: boolean) => void;
}

export const useAgentProfiles = create<AgentProfilesState>((set, get) => ({
  overrides: {},
  setPet: (id, pet) => set({ overrides: { ...get().overrides, [id]: { ...get().overrides[id], pet } } }),
  setQuiet: (id, quiet) => set({ overrides: { ...get().overrides, [id]: { ...get().overrides[id], quiet } } }),
}));

/** Name, colour and pet for an agent id or event source, with the user's choices applied. */
export function useAgentProfile(idOrSource: string) {
  const info = agentInfo(idOrSource);
  const o = useAgentProfiles((s) => s.overrides[info.id]);
  return { ...info, pet: o?.pet ?? info.pet, quiet: !!o?.quiet };
}

export function agentProfile(idOrSource: string) {
  const info = agentInfo(idOrSource);
  const o = useAgentProfiles.getState().overrides[info.id];
  return { ...info, pet: o?.pet ?? info.pet, quiet: !!o?.quiet };
}

export const hydrateAgentProfiles = () =>
  persist(useAgentProfiles, {
    key: "agentProfiles",
    version: 1,
    pick: (s) => ({ overrides: s.overrides }),
    apply: (d) => d,
  });
