import { agentsModule } from "./agents";
import { agendaModule } from "./agenda";
import { alertsModule } from "./alerts";
import { bluetoothModule } from "./bluetooth";
import { calendarModule } from "./calendar";
import { homeModule } from "./home";
import { learnModule } from "./learn";
import { mediaModule } from "./media";
import { discoverModule } from "./discover";
import { petModule } from "./pet";
import { clipboardModule, docsModule, stashModule } from "./stash";
import { statsModule } from "./stats";
import { prompterModule } from "./teleprompter";
import { timerModule } from "./timer";
import { todosModule } from "./todos";
import { wellnessModule } from "./wellness";
import { workshopModule } from "./workshop";
import type { IslandModule } from "./types";

/** Every island module. To add one, implement IslandModule and register it here. */
const ALL: IslandModule[] = [homeModule, mediaModule, discoverModule, agendaModule, todosModule, calendarModule, stashModule, docsModule, clipboardModule, workshopModule, timerModule, prompterModule, wellnessModule, alertsModule, agentsModule, statsModule, bluetoothModule, petModule, learnModule];

export const MODULES: Record<string, IslandModule> = Object.fromEntries(ALL.map((m) => [m.id, m]));
export const MODULE_LIST = ALL;
