import { Keyboard, Sparkles } from "lucide-react";
import { useIsland } from "../../state/island";
import { onChange, onFieldFocus, onKey } from "../watch";
import type { Level } from "../types";
import { B, CONTENT, css, K } from "../ui";

export const START_LEVELS: Level[] = [
  {
    id: "meet",
    title: "Meet the island",
    blurb: "The pill, the tabs, folders and the buttons along the top",
    group: "Start here",
    icon: Sparkles,
    steps: [
      {
        tab: "home",
        title: "Welcome to My Island",
        body: (
          <>
            A little island at the top of your screen that holds music, tasks, notes, timers, your coding agents and a pet. This tour is hands-on: I'll point at things and sometimes ask you to try them. Press <K>Esc</K> any time to leave; you can resume later from the <B>?</B> help (Open the tutorial).
          </>
        ),
      },
      {
        tab: "home",
        title: "The pill",
        body: (
          <>
            Closed, the island is a small pill: a clock, your pet, and live things like music, timers and agent updates. <B>Click it</B> to open. Rest the cursor on it and a <B>^</B> appears to tuck it into a slim bar. (Prefer it to open by itself? Settings → General → Expand on hover.)
          </>
        ),
      },
      {
        tab: "home",
        target: "tabbar",
        title: "Tabs",
        body: "A few tabs hold everything. Plan has Agenda, Tasks and Calendar; Library has Saved, Clipboard and Docs (it opens on Clipboard); Tools has Files and Phone; Focus has Timer, Teleprompter and Wellness; Activity has Agents and Notifications. System and Bluetooth open from their cards on Home. Switch between them at the top of the tab. A Now playing tab appears while something plays; when space is tight, other tabs shrink to their icons.",
        try: { hint: "Click any other tab", watch: onChange(useIsland, (s) => s.active) },
      },
      {
        tab: "home",
        target: css('[title^="Switch folder"]'),
        title: "Folders",
        body: (
          <>
            Folders like <B>Personal</B> and <B>Work</B> keep your Library, tasks and docs apart. Pick <B>All folders</B> to see everything. Switch fast with <K>Alt</K>+<K>1…9</K> (<K>Alt</K>+<K>0</K> for all).
          </>
        ),
      },
      {
        tab: "home",
        target: css('[aria-label^="Settings"]'),
        title: "Settings",
        body: (
          <>
            Every setting lives here (<K>Ctrl</K>+<K>,</K>). There's a Learn level for each settings page, so you won't miss anything.
          </>
        ),
      },
      {
        tab: "home",
        target: css('[aria-label^="Minimize to"]'),
        title: "Minimize",
        body: "Shrinks the island to a thin bar so it stays out of the way. Rest the cursor on the bar to bring it back. Important notifications still pop out for a few seconds, then slip away again.",
      },
      {
        tab: "home",
        target: css('[aria-label^="Close"]'),
        title: "Close",
        body: (
          <>
            Closes the island (<K>Esc</K> too) and hands the keyboard back to the app you were in.
          </>
        ),
      },
      {
        tab: "home",
        title: "Tricks on the closed pill",
        body: (
          <>
            <B>Scroll</B> over it to change the volume (with several agents running, scroll steps through them). <B>Drag a file, link or text onto it</B> to keep it in Library. <B>Drag your pet out</B> of the pill to let it roam your desktop.
          </>
        ),
      },
      {
        tab: "home",
        title: "Open it from anywhere",
        body: (
          <>
            <K>Ctrl</K>+<K>Alt</K>+<K>Space</K> opens it from any app. The tray icon does too: left-click toggles it, right-click has Settings, pet and <B>Re-center island</B> if it ever ends up in the wrong place.
          </>
        ),
      },
    ],
  },
  {
    id: "keys",
    title: "Keyboard & hotkeys",
    blurb: "Drive the whole island without touching the mouse",
    group: "Start here",
    icon: Keyboard,
    steps: [
      {
        tab: "home",
        free: true,
        title: "The cheat sheet",
        body: (
          <>
            Press <K>?</K> to see every shortcut. Press it again to close it.
          </>
        ),
        try: { hint: "Press ? now", watch: onChange(useIsland, (s) => s.helpOpen, (a) => a === true) },
      },
      {
        tab: "home",
        free: true,
        title: "Close it again",
        body: (
          <>
            <K>?</K> toggles it (or click anywhere on it).
          </>
        ),
        try: { hint: "Press ? again", watch: onChange(useIsland, (s) => s.helpOpen, (a) => a === false) },
      },
      {
        tab: "home",
        free: true,
        title: "Tab to tab",
        body: (
          <>
            <K>←</K> and <K>→</K> move between tabs; <K>Home</K> / <K>End</K> jump to the first / last. <K>Ctrl</K>+<K>Tab</K> works even while typing.
          </>
        ),
        try: { hint: "Press → or ←", watch: onChange(useIsland, (s) => s.active) },
      },
      {
        tab: "home",
        free: true,
        title: "Jump by number",
        body: (
          <>
            <K>1</K> to <K>9</K> open that tab directly. Hover a tab to see its number.
          </>
        ),
        try: { hint: "Press a number key", watch: onKey((e) => /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) },
      },
      {
        tab: "todos",
        free: true,
        title: "Jump to the box",
        body: (
          <>
            <K>/</K> puts the cursor in the first text box of whatever tab you're on: a task, a search, a note.
          </>
        ),
        try: { hint: "Press /", watch: onFieldFocus },
      },
      {
        tab: "todos",
        title: "Back out with Esc",
        body: (
          <>
            <K>Esc</K> backs out one step at a time: closes the cheat sheet, then leaves a text box, then closes the island. (In this tutorial, it leaves the tour.)
          </>
        ),
      },
      {
        tab: "home",
        title: "Folders and settings",
        body: (
          <>
            <K>Alt</K>+<K>1…9</K> switch folder · <K>Ctrl</K>+<K>,</K> opens Settings · <K>Tab</K> moves between buttons with a visible focus ring.
          </>
        ),
      },
      {
        tab: "home",
        title: "From any app",
        body: (
          <div className="mt-0.5 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
            <span><K>Ctrl+Alt+Space</K></span><span>open / close the island</span>
            <span><K>Ctrl+Alt+V</K></span><span>clipboard history</span>
            <span><K>Ctrl+Alt+T</K></span><span>quick add a task</span>
            <span><K>Ctrl+Alt+P</K></span><span>play / pause music</span>
            <span><K>Ctrl+Alt+N</K></span><span>next song (add <K>Shift</K> for the previous one)</span>
            <span><K>Ctrl+Alt+Shift+H</K></span><span>like the song playing</span>
            <span><K>Ctrl+Alt+D</K></span><span>open Discover</span>
            <span><K>Ctrl+Alt+B</K></span><span>pet roams / goes home</span>
            <span><K>Ctrl+Alt+M</K></span><span>minimize / restore</span>
            <span><K>Ctrl+Alt+R</K></span><span>teleprompter start / pause</span>
          </div>
        ),
      },
      {
        tab: "stash",
        target: CONTENT,
        place: "inside",
        title: "Inside tabs",
        body: (
          <>
            Some views have their own keys: Library <K>Ctrl+N</K> new doc, <K>Ctrl+F</K> search · docs <K>Ctrl+B/I/K</K>, <K>Ctrl+E</K> · teleprompter <K>Space</K>, <K>R</K>, <K>↑↓</K>. Each view's tutorial level covers them.
          </>
        ),
      },
    ],
  },
];
