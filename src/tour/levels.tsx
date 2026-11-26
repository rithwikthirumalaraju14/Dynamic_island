import { AGENT_LEVELS, SETTINGS_LEVELS } from "./levels/more";
import { START_LEVELS } from "./levels/start";
import { TAB_LEVELS } from "./levels/tabs";
import { NOTCH_LEVELS } from "./levels/new";
import { DISCOVER_LEVEL } from "./levels/discover";
import type { Level } from "./types";

/** In the order the Learn tab lists them (and the order "Continue" follows). */
// Discover comes right after Now playing (they share the Music tab).
const tabs = [...TAB_LEVELS];
tabs.splice(tabs.findIndex((l) => l.id === "media") + 1, 0, DISCOVER_LEVEL);
export const LEVELS: Level[] = [...START_LEVELS, NOTCH_LEVELS[0], ...tabs, NOTCH_LEVELS[1], ...AGENT_LEVELS, ...SETTINGS_LEVELS, NOTCH_LEVELS[2]];
export const levelById = (id: string) => LEVELS.find((l) => l.id === id);
