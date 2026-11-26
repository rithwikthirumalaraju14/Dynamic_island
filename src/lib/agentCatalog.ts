/**
 * Coding agents My Island knows about. Events arrive with a free-form `source` string
 * ("Claude Code", "codex", "Cursor"…); `agentIdOf` maps it to one of these entries so each
 * agent keeps its own colour and pet. Unknown sources still work: they get a generic entry.
 */
import type { AgentPet } from "../state/agentProfiles";

export interface AgentInfo {
  id: string;
  name: string;
  /** Brand-neutral accent used for its pet, spinner and chips. */
  color: string;
  /** Matches the `source` an event arrives with. */
  match: RegExp;
  /** The pet it gets until the user picks another one. */
  pet: AgentPet;
  /** One line shown on its card. */
  blurb: string;
}

export const AGENTS: AgentInfo[] = [
  { id: "claude-code", name: "Claude Code", color: "#d97757", match: /claude/i, pet: { family: "cat", variant: "ginger" }, blurb: "Anthropic's coding agent in your terminal or IDE." },
  { id: "codex", name: "Codex", color: "#10a37f", match: /codex/i, pet: { family: "dog", variant: "husky" }, blurb: "OpenAI's coding agent for the terminal." },
  { id: "copilot", name: "Copilot", color: "#8b5cf6", match: /copilot/i, pet: { family: "cat", variant: "midnight" }, blurb: "GitHub Copilot's command-line agent." },
  { id: "cursor", name: "Cursor", color: "#e8e8ea", match: /cursor/i, pet: { family: "cat", variant: "snow" }, blurb: "The Cursor editor's agent." },
  { id: "opencode", name: "OpenCode", color: "#f5a524", match: /open\s*code/i, pet: { family: "dog", variant: "shiba" }, blurb: "Open-source coding agent for the terminal." },
  { id: "gemini", name: "Gemini CLI", color: "#4f8df7", match: /gemini/i, pet: { family: "dog", variant: "golden" }, blurb: "Google's command-line coding agent." },
  { id: "antigravity", name: "Antigravity", color: "#5b8cff", match: /antigravity/i, pet: { family: "cat", variant: "smoke" }, blurb: "Google's agent-first IDE." },
  { id: "windsurf", name: "Windsurf", color: "#2fd2c4", match: /windsurf|cascade/i, pet: { family: "dog", variant: "cream" }, blurb: "Windsurf's Cascade agent." },
  { id: "cline", name: "Cline", color: "#e05d8c", match: /\bcline\b/i, pet: { family: "cat", variant: "calico" }, blurb: "Autonomous coding agent for VS Code." },
  { id: "aider", name: "Aider", color: "#3fe0b0", match: /aider/i, pet: { family: "dog", variant: "choco" }, blurb: "Pair-programming in your terminal." },
];

export const GENERIC: AgentInfo = { id: "other", name: "Agent", color: "#a78bfa", match: /$^/, pet: { family: "cat", variant: "smoke" }, blurb: "Any tool that posts to the local endpoint." };

const BY_ID = Object.fromEntries(AGENTS.map((a) => [a.id, a]));

/** Stable id for an event's source: a known agent, or a slug of the name. */
export function agentIdOf(source: string): string {
  const known = AGENTS.find((a) => a.match.test(source));
  if (known) return known.id;
  return source.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "other";
}

export function agentInfo(idOrSource: string): AgentInfo {
  const id = BY_ID[idOrSource] ? idOrSource : agentIdOf(idOrSource);
  return BY_ID[id] ?? { ...GENERIC, id, name: idOrSource || GENERIC.name };
}
