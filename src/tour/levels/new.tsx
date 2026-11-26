/** Lessons for the notch's everyday moves, the Tools tab, and their settings. */
import { Hammer, MousePointerClick, SlidersHorizontal } from "lucide-react";
import type { Level } from "../types";
import { B, CONTENT, K, row } from "../ui";

export const NOTCH_LEVELS: Level[] = [
  {
    id: "notch-moves",
    title: "One move away",
    blurb: "The quick bar, the screenshot and clipboard lines, the colour picker and the eyes",
    group: "Start here",
    icon: MousePointerClick,
    steps: [
      {
        title: "Rest on the notch",
        body: (
          <>
            Close the island and rest your cursor on it: round buttons pour out underneath. One click each, like <B>Screenshots</B>, <B>Copied</B>, <B>Mute mic</B>, <B>Now playing</B> (a little player), <B>Colour</B>, <B>Focus</B> and <B>Awake</B>. There are more to add (join meeting, note, snip, lock PC, desktop, emoji, calculator…): pick and order them in Settings → Quick bar. The eyes watch the button you're on. Click <B>Now playing</B> for a little player; it stays while your cursor is on it.
          </>
        ),
      },
      {
        title: "Your screenshots hang on a line",
        body: (
          <>
            Take a screenshot (<K>Win</K> <K>Shift</K> <K>S</K>): it pops up big under the notch and glides onto a clothesline. Drag one straight into a chat or an email, or hover it to copy its text, shrink it or open it. <K>Ctrl</K> <K>Alt</K> <K>H</K> brings the line back any time, <K>Ctrl</K> <K>Alt</K> <K>L</K> brings both lines (with one already down, it adds the other); scroll for older ones. Brush past with the cursor and they swing. It stays while your cursor is on it, and a click anywhere else rolls it up. Change the keys in Settings → Hanging lines.
          </>
        ),
      },
      {
        title: "…and what you copy on another",
        body: (
          <>
            <K>Ctrl</K> <K>Alt</K> <K>V</K> hangs your recent copies as notes: paper for text, cards for links, swatches for colours. Click one to copy it again, or drag it into any app. In VS Code-based apps (Claude Code, Antigravity) hold <B>Shift</B> while you drop; if an app won't take it, it's put on your clipboard for <K>Ctrl</K> <K>V</K>.
          </>
        ),
      },
      {
        title: "Pick any colour on screen",
        body: (
          <>
            <K>Ctrl</K> <K>Alt</K> <K>K</K> freezes the screen with a magnifier. Click (or Enter) to pick; arrows nudge a pixel, Esc cancels. It's copied as HEX, RGB or HSL. Turn on Colours in Tools (Settings → Tools) to keep a history with shades.
          </>
        ),
      },
      {
        title: "The eyes are alive",
        body: "The two eyes in the notch follow your cursor, blink, smile when you hover, bob to music, widen when something arrives, focus while the Workshop works, and doze off when you step away. Turn them off in Settings → Appearance.",
      },
      {
        title: "Little things it tells you",
        body: (
          <>
            Caps Lock, Num Lock and Scroll Lock show a small key with its light, and an <B>A</B> stays by the clock while Caps Lock is on. A coffee cup means Keep awake is on.
          </>
        ),
      },
    ],
  },
  {
    id: "tools",
    title: "Tools",
    blurb: "Shrink, convert and fix files and PDFs, send to your phone, pick colours",
    group: "Tabs",
    icon: Hammer,
    steps: [
      {
        tab: "workshop",
        target: CONTENT,
        place: "inside",
        title: "Everything runs on your PC",
        body: "Tools works on your files right here: nothing is uploaded. Every result shows its size before and after, with Show and Undo (it goes to the Recycle Bin).",
      },
      {
        tab: "workshop",
        title: "Drag files onto the notch",
        body: "Drag pictures, PDFs, Office files or videos onto the closed notch: it fans out into what fits them and your pet does the job. Rest on a bubble to see its options; drop in the middle to just keep the file in Library. Or drop them here in Files: they wait in a tray (hover one to take it out) with what you can do as cards below. Right-click in File Explorer → Open in My Island Workshop works too.",
      },
      {
        tab: "workshop",
        title: "PDFs, like iLovePDF",
        body: (
          <>
            <B>Shrink</B>, <B>Merge</B>, and under <B>Pages</B>: split, rotate, remove, extract or reorder. <B>Edit</B> adds page numbers, a watermark or a password (or takes one off). <B>Convert</B> turns a PDF into Word, pictures or text, and Word, Excel, PowerPoint or a web page into a PDF.
          </>
        ),
      },
      {
        tab: "workshop",
        title: "Phone ⇄ PC",
        body: "The Phone tool shows a QR code. Scan it with your phone (same Wi-Fi) to download files from the PC or send photos back; you're asked “Allow this phone?” first, and everything is encrypted. Each file shows its progress on both screens, and the phone has a Disconnect button. On office or hostel Wi-Fi, use your phone's hotspot.",
      },
      {
        tab: "workshop",
        title: "Watch it work",
        body: "A job shows its progress here and, if you close the island, on the notch. When it's done you get the sizes before and after with Show, Open and Undo, and a message if you've moved to another tab.",
      },
      {
        tab: "workshop",
        title: "Text to your phone",
        body: "In Phone, type a message, a link or a password and press Send: your phone shows it with a Copy button. Text typed on the phone lands on this PC's clipboard. It all goes over the same encrypted link as the files.",
      },
    ],
  },
  {
    id: "set-new",
    title: "Settings: the new bits",
    blurb: "Quick bar, Clothesline, eyes, side deck, Keep awake and lock keys",
    group: "Settings",
    icon: SlidersHorizontal,
    steps: [
      { settings: "general", target: row("Quick bar under the notch"), title: "Quick bar", body: "Turn it off, or choose which buttons show and their order (the arrows)." },
      { settings: "lines", target: row("Clothesline for screenshots"), title: "Clothesline", body: "How many pictures hang at once, how long the line stays down, and whether the clipboard line drops down by itself when you copy." },
      { settings: "lines", target: row("Big lines"), title: "Big lines", body: "Stretch both lines across your whole screen, with bigger pictures and notes and room for up to 16." },
      { settings: "appearance", target: row("Where"), title: "Top or side", body: "Put the island on the left or right edge instead. Drag its tab along the edge, or across to the other side." },
      { settings: "appearance", target: row("Living notch"), title: "The eyes", body: "On or off, whether they follow your cursor, and their colour." },
      { settings: "awake", target: row("Keep awake"), title: "Keep awake", body: "Keeps Windows from sleeping for as long as you choose, and stops by itself on low battery." },
      { settings: "notifications", target: row("Caps Lock, Num Lock & Scroll Lock"), title: "Lock keys", body: "The little key on the notch, and the A while Caps Lock is on." },
    ],
  },
];
