import { Activity, Archive, Bell, CalendarDays, FileText, HeartPulse, Home, ListChecks, Music2, ScrollText, Timer } from "lucide-react";
import { useCalendar } from "../../state/calendar";
import { useTimer } from "../../state/timer";
import { useTodos } from "../../state/todos";
import { glassesToday, useWellness } from "../../state/wellness";
import { onAppear, onBus, onChange, onGone, onGrow } from "../watch";
import type { Level } from "../types";
import { B, CONTENT, css, K, text } from "../ui";

export const TAB_LEVELS: Level[] = [
  // ───────────────────────── Home
  {
    id: "home",
    title: "Home",
    blurb: "Your dashboard: clock, pet and the widgets you choose",
    group: "Tabs",
    icon: Home,
    steps: [
      {
        tab: "home",
        target: CONTENT,
        place: "inside",
        title: "Your dashboard",
        body: "Clock, greeting and your pet on the left; widgets on the right. Click any card to open its tab.",
      },
      {
        tab: "home",
        target: CONTENT,
        place: "inside",
        title: "Cards that act in place",
        body: (
          <>
            Tick off a task, add a glass of water, start a focus timer with the <B>▶</B> tile, skip a track, or join your next meeting with <B>Join</B>, all without leaving Home.
          </>
        ),
      },
      {
        tab: "home",
        target: text("Customize"),
        title: "Make it yours",
        body: "Choose which widgets show and in what order.",
        try: { hint: "Click Customize", watch: onAppear(text("Customize Home")) },
      },
      {
        tab: "home",
        target: CONTENT,
        place: "inside",
        title: "Pick and reorder",
        body: (
          <>
            Flip a switch to show or hide a widget; <B>drag the grip</B> to reorder. The chips above toggle the greeting, date, pet and 24-hour clock. Widgets whose tab is turned off are greyed out. <B>Reset</B> restores the defaults.
          </>
        ),
      },
      {
        tab: "home",
        target: text("Done"),
        title: "Finish up",
        body: "Changes apply live. Press Done to go back.",
        try: { hint: "Click Done", watch: onGone(text("Customize Home")) },
      },
      {
        tab: "home",
        target: text("Pet room →"),
        title: "Pet room",
        body: "A shortcut to your pet's tab. The pet on Home roams, reacts when you tap it, and you can drag it out onto your desktop.",
      },
    ],
  },
  // ───────────────────────── Now playing
  {
    id: "media",
    title: "Now playing",
    blurb: "Music and video controls for any app",
    group: "Tabs",
    icon: Music2,
    steps: [
      {
        tab: "media",
        target: CONTENT,
        place: "inside",
        title: "Whatever's playing",
        body: "Shows music or video from Spotify, your browser, or any app that appears in the Windows media flyout. Start something to see it here.",
      },
      {
        tab: "media",
        target: css('div:has(> button[aria-label="Previous"])'),
        title: "Transport",
        body: "Previous, play / pause and next. The same buttons appear on the Home card and in the pill.",
      },
      {
        tab: "media",
        target: css('[aria-label="Seek"]'),
        title: "Seek",
        body: "Drag to jump around a track (when the app allows seeking). Elapsed and remaining time sit underneath.",
      },
      {
        tab: "media",
        target: css('[aria-label="Volume"]'),
        title: "Volume",
        body: (
          <>
            The mute button and slider follow your real Windows volume, including the keyboard keys. With the slider focused, <K>←</K> / <K>→</K> nudge it.
          </>
        ),
      },
      {
        tab: "media",
        title: "Without opening it",
        body: (
          <>
            <B>Scroll over the closed pill</B> to change volume (a little volume bar pops out). <K>Ctrl+Alt+P</K> plays / pauses from anywhere, <K>Ctrl+Alt+N</K> skips to the next song. While music plays, the pill glows with the album colour, the glow swells with the beat, and the eyes and your pet bob along in step.
          </>
        ),
      },
    ],
  },
  // ───────────────────────── To-do
  {
    id: "todos",
    title: "To-do",
    blurb: "Tasks with natural-language quick add, lists and subtasks",
    group: "Tabs",
    icon: ListChecks,
    steps: [
      {
        tab: "todos",
        target: css('input[placeholder^="Add a task"]'),
        title: "Quick add",
        body: (
          <>
            Type naturally: <B>Call mom tomorrow 6pm !high #family @work</B>. Dates, times, <B>!priority</B>, <B>#tags</B> and <B>@list</B> are understood, and chips preview what it got.
          </>
        ),
        try: { hint: "Add a task and press Enter", watch: onGrow(useTodos, (s) => s.todos.length) },
      },
      {
        tab: "todos",
        target: text("Today", 2),
        title: "Views and lists",
        body: "Today, Upcoming and All, then one chip per list, each with its open-task count. Tasks follow your current folder.",
      },
      {
        tab: "todos",
        target: css('[aria-label="New list"]'),
        title: "Lists",
        body: "+ makes a new list (Enter to create). The trash deletes the current list; its tasks move to Inbox.",
      },
      {
        tab: "todos",
        target: css('[aria-label="Search tasks"]'),
        title: "Search",
        body: (
          <>
            Filters as you type; <K>Esc</K> clears it. <K>/</K> also jumps to the add box.
          </>
        ),
      },
      {
        tab: "todos",
        target: css('[aria-label="Sort & options"]'),
        title: "Sort & options",
        body: "Sort by manual order, due date or priority; hide completed tasks; open the Completed view; or clear finished tasks (with Undo).",
      },
      {
        tab: "todos",
        target: CONTENT,
        place: "inside",
        title: "Open a task",
        body: (
          <>
            Click a task to expand it: <B>notes</B>, <B>subtasks</B>, <B>priority</B>, quick dates (Today / Tmrw / +1w), folder and list. Hover for the drag handle (manual sort) and a trash button with Undo.
          </>
        ),
      },
      {
        tab: "todos",
        target: CONTENT,
        place: "inside",
        title: "Finish things",
        body: (
          <>
            Checking a task off earns your pet XP and shows a little celebration in the pill. <K>Ctrl+Alt+T</K> from any app opens this tab with the add box ready.
          </>
        ),
      },
    ],
  },
  // ───────────────────────── Calendar
  {
    id: "calendar",
    title: "Calendar",
    blurb: "Events, reminders, repeats and one-click Join",
    group: "Tabs",
    icon: CalendarDays,
    steps: [
      {
        tab: "calendar",
        target: text("Month", 1),
        title: "Day, Month, Year",
        body: "Switch views here. The arrows step by whatever you're looking at (a day, a month or a year) and Today jumps back.",
        try: { hint: "Switch to Month", watch: onChange(useCalendar, (s) => s.view) },
      },
      {
        tab: "calendar",
        target: CONTENT,
        place: "inside",
        title: "Look around",
        body: "Month shows event chips and a ✓ count of open to-dos per day; click a day to open it. Year shows all twelve months; click a month or a date.",
        setup: () => useCalendar.getState().set({ view: "month" }),
      },
      {
        tab: "calendar",
        target: text("Event"),
        title: "Add an event",
        body: "Opens the form on the selected day.",
        setup: () => useCalendar.getState().set({ view: "day" }),
        try: { hint: "Click + Event", watch: onAppear(css('input[placeholder^="Event"]')) },
      },
      {
        tab: "calendar",
        target: css('div:has(> input[placeholder^="Event"])'),
        title: "Title, time, reminders",
        body: (
          <>
            Type “Standup tomorrow 10am” and the date and time fill in. Pick a <B>reminder</B> (on time up to 1 hour before), a <B>repeat</B> (daily, weekdays, weekly, monthly) and a colour. <K>Enter</K> saves, <K>Esc</K> cancels (press Cancel here so the tour stays open).
          </>
        ),
      },
      {
        tab: "calendar",
        target: css('input[placeholder^="Meeting link"]'),
        title: "Meeting links",
        body: "Paste a Teams, Meet, Zoom or Webex link and the event gets a Join button in the agenda, in the pill and on Home.",
      },
      {
        tab: "calendar",
        title: "Reminders in the pill",
        body: (
          <>
            When a reminder is due, the pill shows it with <B>Later</B> (snooze 5 min) and <B>Join</B> or <B>OK</B>. In the 15 minutes before an event a quiet countdown shows instead, and you can hide it with ×. Your next events also appear on Home as <B>Up next</B>.
          </>
        ),
      },
      {
        tab: "calendar",
        target: CONTENT,
        place: "inside",
        title: "Edit and delete",
        body: "Hover an event for the pencil and the trash. On a repeating event the trash removes only that day's occurrence.",
      },
    ],
  },
  // ───────────────────────── Library
  {
    id: "stash",
    title: "Library",
    blurb: "Notes, links, files and clipboard history in one place",
    group: "Tabs",
    icon: Archive,
    steps: [
      {
        tab: "stash",
        target: css('input[placeholder^="Paste a link"]'),
        title: "Save anything",
        body: (
          <>
            Type a note, or paste a link (it fetches the title and preview), and press <K>Enter</K>. Longer text can be saved as a doc.
          </>
        ),
        try: { hint: "Save a quick note", watch: onBus("stash:added") },
      },
      {
        tab: "stash",
        target: css('[aria-label="Add files or a folder"]'),
        title: "Files and folders",
        body: "Adds files or whole folders by path. Nothing is copied: it opens the original, and tells you if it's gone.",
      },
      {
        tab: "docs",
        target: css('[aria-label="New doc"]'),
        title: "Docs",
        body: (
          <>
            Start a blank doc or a template (project brief, README, meeting notes, daily log, research). <K>Ctrl+N</K> makes a blank one. The “Writing docs” level covers the editor.
          </>
        ),
      },
      {
        tab: "stash",
        target: css('[aria-label="Search"]'),
        title: "Search",
        body: (
          <>
            Fuzzy-searches everything you've saved. <K>Ctrl+F</K> works anywhere in this tab; <K>Esc</K> returns.
          </>
        ),
      },
      {
        tab: "stash",
        target: text("All", 2),
        title: "Filters and folders",
        body: "Library has three parts at the top: Saved (links, files, images you keep), Clipboard (in the middle, where it opens) and Docs. Chips narrow each one down; with a folder selected you also get subfolders.",
      },
      {
        tab: "stash",
        target: CONTENT,
        place: "inside",
        title: "On every item",
        body: (
          <>
            Hover for <B>Pin</B> and a <B>…</B> menu: Show in Explorer, copy path or link, refresh a preview, save a clip as a doc, <B>use a doc as a teleprompter script</B>, move to a folder or subfolder, delete (with Undo). Click a clip to copy it.
          </>
        ),
      },
      {
        tab: "stash",
        target: CONTENT,
        place: "inside",
        title: "Drag in, drag out",
        body: (
          <>
            <B>Drop</B> files, links or text from anywhere onto the island and it jumps to Library and files them. <B>Drag a link or clip out</B> of a row into any other app.
          </>
        ),
      },
      {
        tab: "clipboard",
        title: "Clipboard history",
        body: (
          <>
            Everything you copy is saved automatically (a “Saved” pill pops out). <K>Ctrl+Alt+V</K> opens the Clipboard filter from any app. Capture, history size and link previews are in Settings → Privacy.
          </>
        ),
      },
    ],
  },
  {
    id: "docs",
    title: "Writing docs",
    blurb: "The Markdown editor, shortcuts and preview",
    group: "Tabs",
    icon: FileText,
    steps: [
      {
        tab: "docs",
        target: css('[aria-label="New doc"]'),
        title: "Open the editor",
        body: "Choose New doc, then Blank. A practice doc is fine; we'll delete it at the end.",
        try: { hint: "New doc → Blank", watch: onAppear(css('input[placeholder="Untitled doc"]')) },
      },
      {
        tab: "docs",
        target: css('input[placeholder="Untitled doc"]'),
        title: "Title",
        body: (
          <>
            Name it. <K>Enter</K> (or <K>↓</K>) jumps into the body. Docs save by themselves; the corner says “Saved”.
          </>
        ),
      },
      {
        tab: "docs",
        target: css('textarea[placeholder^="Start writing"]'),
        title: "Write in Markdown",
        body: (
          <>
            Headings, <B>bold</B>, lists, checklists and code blocks. Toolbar above, or <K>Ctrl+B</K> / <K>Ctrl+I</K> / <K>Ctrl+K</K>. <K>Enter</K> continues a list (twice ends it) and <K>Tab</K> / <K>Shift+Tab</K> indent.
          </>
        ),
      },
      {
        tab: "docs",
        target: css('textarea[placeholder^="Start writing"]'),
        title: "Preview",
        body: (
          <>
            <K>Ctrl+E</K> flips between Write and Read. In Read, tick checklist boxes right in the text; double-click to go back to writing.
          </>
        ),
      },
      {
        tab: "docs",
        target: css('[aria-label="More"]'),
        title: "More",
        body: "Copy as Markdown, pin, pick a note colour, move to a folder or subfolder, or delete the doc. Use that to remove your practice doc.",
      },
      {
        tab: "docs",
        target: css('[aria-label^="Back to Library"]'),
        title: "Back to the list",
        body: (
          <>
            <K>Esc</K> or this button. The footer shows word count, reading time and checklist progress.
          </>
        ),
      },
    ],
  },
  // ───────────────────────── Focus
  {
    id: "timer",
    title: "Focus timer",
    blurb: "Quick timers, Pomodoro cycles and weekly stats",
    group: "Tabs",
    icon: Timer,
    steps: [
      {
        tab: "timer",
        target: text("Quick start", 1),
        title: "Start a timer",
        body: "Tap 5, 15, 25 or 50 minutes.",
        try: { hint: "Start any timer", watch: onChange(useTimer, (s) => s.running, (a) => a === true) },
      },
      {
        tab: "timer",
        target: css('[aria-label="Add 5 minutes"]'),
        title: "Controls",
        body: "Pause / resume, add five minutes, or reset. It keeps running if you close the island: the pill shows a ring and the time. (I'll stop this practice timer when you continue.)",
        setup: () => () => {
          if (useTimer.getState().running) useTimer.getState().stop();
        },
      },
      {
        tab: "timer",
        target: css('input[placeholder="Custom minutes"]'),
        title: "Any length",
        body: (
          <>
            Type minutes and press <K>Enter</K> (or Go).
          </>
        ),
      },
      {
        tab: "timer",
        target: text("Pomodoro cycle", 2),
        title: "Pomodoro",
        body: "Turn it on for automatic focus → short break → focus … → long break cycles, with dots showing where you are and Focus / Short / Long buttons to jump.",
      },
      {
        tab: "timer",
        target: text("This week", 1),
        title: "Your week",
        body: "Hover a bar for that day's focused minutes. Today's total and session count are under the ring.",
      },
      {
        tab: "timer",
        title: "When it ends",
        body: "A “complete, tap to continue” pill appears and the pet cheers. Focus sessions earn pet XP. On Home, the Focus tile starts one in a single tap.",
      },
    ],
  },
  // ───────────────────────── Teleprompter
  {
    id: "prompter",
    title: "Teleprompter",
    blurb: "Scripts that scroll under your camera, optionally following your voice",
    group: "Tabs",
    icon: ScrollText,
    steps: [
      {
        tab: "prompter",
        target: CONTENT,
        place: "inside",
        title: "Scripts",
        body: "Your scripts are listed on the left with their reading time. “New script” starts another; hover a script for the trash.",
      },
      {
        tab: "prompter",
        target: css('textarea[placeholder^="Write or paste"]'),
        title: "Write or paste",
        body: "Leave a blank line between paragraphs. Word count and reading time update as you type. You can also send any Library doc here: Library → … → Use as teleprompter.",
      },
      {
        tab: "prompter",
        target: text("Speed"),
        title: "Speed and size",
        body: "Pick how fast it scrolls (110, 150 or 190 words per minute) and the text size.",
      },
      {
        tab: "prompter",
        target: css('[aria-label="Follow my voice"]'),
        title: "Follow my voice",
        body: "The script keeps pace with you instead of a fixed speed: pause and it waits, speed up and it follows. It uses Windows' own offline speech recognition, so nothing leaves your PC.",
      },
      {
        tab: "prompter",
        title: "Start reading",
        body: (
          <>
            After a 3-2-1 countdown the island becomes a wide strip right under your camera. <K>Space</K> pauses · <K>↑</K> <K>↓</K> nudge a line · <K>R</K> restarts · <K>+</K> <K>−</K> change size · scroll to change speed · <K>Esc</K> stops.
          </>
        ),
      },
      {
        tab: "prompter",
        title: "From anywhere",
        body: (
          <>
            <K>Ctrl+Alt+R</K> starts or pauses from any app, and the pill shows your progress if you close the island mid-read. While you read, the prompter is hidden from screen sharing, so only you see it.
          </>
        ),
      },
    ],
  },
  // ───────────────────────── Wellness
  {
    id: "wellness",
    title: "Wellness & reminders",
    blurb: "Water, eye and stretch breaks, plus your own reminders",
    group: "Tabs",
    icon: HeartPulse,
    steps: [
      {
        tab: "wellness",
        target: text("Add a glass"),
        title: "Water",
        body: "Tap + each time you drink; the row of glasses fills toward your goal (6, 8 or 10).",
        try: { hint: "Add a glass", watch: onChange(useWellness, (s) => glassesToday(s), (a, b) => (a as number) > (b as number)) },
      },
      {
        tab: "wellness",
        target: text("20-20-20 eyes", 2),
        title: "Gentle nudges",
        body: "Eyes (the 20-20-20 rule), Stretch breaks and Water each have a switch and an interval. Walk away for 5+ minutes and it counts as a break by itself.",
      },
      {
        tab: "wellness",
        target: text("Your reminders", 1),
        title: "Your own reminders",
        body: "Add anything: “Take meds” at 9:00 on chosen days, or “Check the build” every 30 minutes. Pick an icon and colour. They show in the pill with Later / Done.",
        try: { hint: "Click Add", watch: onAppear(css('input[placeholder^="Remind me to"]')) },
      },
      {
        tab: "wellness",
        target: css('input[placeholder^="Remind me to"]'),
        title: "At a time, or repeating",
        body: "“At a time” uses a clock time and the weekdays you tick; “Repeat” fires every 15 minutes to 2 hours. Close the form with Cancel when you're done looking.",
      },
      {
        tab: "wellness",
        target: text("Pause during calls", 2),
        title: "Calls",
        body: "Reminders wait while you're in a call or meeting, so nothing interrupts you.",
      },
      {
        tab: "wellness",
        target: text("Preview", 1),
        title: "Preview",
        body: "Shows each kind of reminder in the notch so you know what it looks like. The eye break runs a 20-second countdown ring.",
      },
    ],
  },
  // ───────────────────────── Notifications
  {
    id: "alerts",
    title: "Notifications",
    blurb: "App notifications, calls and the mic",
    group: "Tabs",
    icon: Bell,
    steps: [
      {
        tab: "alerts",
        target: CONTENT,
        place: "inside",
        title: "Mirrored alerts",
        body: "Windows notifications show up here and pop into the pill for a few seconds. New ones have a dot that clears itself after you've seen them.",
      },
      {
        tab: "alerts",
        target: text("Agents", 1),
        title: "Filter",
        body: "All, Apps, or Agents, so coding-agent updates don't drown out everything else.",
      },
      {
        tab: "alerts",
        target: css('[aria-label="Mark all read"]'),
        title: "Tidy up",
        body: "Mark everything read, or Clear all (with Undo). Hover a notification for … to mute that app or remove it.",
      },
      {
        tab: "alerts",
        title: "Calls and the mic",
        body: "When you're on a call or something is using the mic, the pill shows it with a running timer. Incoming calls ring in the pill for 20 seconds.",
      },
      {
        tab: "alerts",
        title: "If nothing shows up",
        body: "Windows must allow notification access. A banner here has an Open settings button, and Settings → Notifications shows the status. You can also turn mirroring off there.",
      },
    ],
  },
  // ───────────────────────── System
  {
    id: "stats",
    title: "System stats",
    blurb: "CPU, memory, battery and network at a glance",
    group: "Tabs",
    icon: Activity,
    steps: [
      {
        tab: "stats",
        target: CONTENT,
        place: "inside",
        title: "Live tiles",
        body: "CPU, memory, battery, download, upload and system info (disk, uptime, processes), refreshed every second with 90 seconds of history.",
      },
      {
        tab: "stats",
        target: text("CPU", 2),
        title: "Hover the graphs",
        body: "Hover a sparkline for the exact value and how long ago it was. Hover the thin bars to see the load on each CPU thread.",
      },
      {
        tab: "stats",
        target: text("Battery", 2),
        title: "Battery",
        body: "Charge, time remaining, and a pill and chime when it gets low or you plug in. Home's System tile shows CPU, memory and battery too.",
      },
    ],
  },
];

