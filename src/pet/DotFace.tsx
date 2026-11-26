/**
 * Dot-face agent characters: tiny bots whose faces are made of glowing dots.
 * Moods follow the agent: glancing while it works, wide-eyed when it needs you,
 * happy arcs when it's done, a slow blink when idle.
 *
 * All motion is CSS keyframes on small SVG groups (see styles.css `dot-*`), stepped where it
 * runs for long, so a few of these in the pill cost next to nothing.
 */
import { useId } from "react";

export type AgentMood = "idle" | "working" | "waiting" | "done";

const WARN = "#ffc94a";

function Eyes({ mood, cx, cy, gap, r, color }: { mood: AgentMood; cx: number; cy: number; gap: number; r: number; color: string }) {
  const c = mood === "waiting" ? WARN : color;
  if (mood === "done") {
    // ^ ^
    const arc = (x: number) => `M${x - r * 1.3} ${cy + r * 0.5} Q ${x} ${cy - r * 1.4} ${x + r * 1.3} ${cy + r * 0.5}`;
    return (
      <g fill="none" stroke={c} strokeWidth={r * 0.9} strokeLinecap="round">
        <path d={arc(cx - gap)} />
        <path d={arc(cx + gap)} />
      </g>
    );
  }
  const big = mood === "waiting" ? 1.35 : 1;
  return (
    <g className={mood === "working" ? "dot-glance" : "dot-blink"} style={{ transformOrigin: `${cx}px ${cy}px`, transformBox: "view-box" }}>
      <circle cx={cx - gap} cy={cy} r={r * big} fill={c} />
      <circle cx={cx + gap} cy={cy} r={r * big} fill={c} />
    </g>
  );
}

/** Three dots that pulse in turn while the agent is thinking. */
function Thinking({ cx, y, color }: { cx: number; y: number; color: string }) {
  return (
    <g fill={color}>
      {[-1, 0, 1].map((i) => (
        <circle key={i} cx={cx + i * 3.4} cy={y} r={1.1} className="dot-think" style={{ animationDelay: `${(i + 1) * 0.22}s` }} />
      ))}
    </g>
  );
}

function Mouth({ mood, cx, y, color }: { mood: AgentMood; cx: number; y: number; color: string }) {
  if (mood === "working") return <Thinking cx={cx} y={y} color={color} />;
  if (mood === "done") return <path d={`M${cx - 3.2} ${y - 0.6} Q ${cx} ${y + 2.6} ${cx + 3.2} ${y - 0.6}`} fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" />;
  if (mood === "waiting") return <circle cx={cx} cy={y} r={1.5} fill={WARN} />;
  return <rect x={cx - 2.2} y={y - 0.6} width={4.4} height={1.2} rx={0.6} fill={color} opacity={0.75} />;
}

export function DotFace({ variant, color, mood, size = 28 }: { variant: string; color: string; mood: AgentMood; size?: number }) {
  const uid = useId().replace(/:/g, "");
  const glow = `g${uid}`;
  const face = mood === "waiting" ? WARN : color;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="shrink-0 overflow-visible" aria-hidden>
      <defs>
        <radialGradient id={glow} cx="50%" cy="38%" r="65%">
          <stop offset="0%" stopColor={color} stopOpacity={0.55} />
          <stop offset="70%" stopColor={color} stopOpacity={0.16} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>

      {variant === "pixel" && (
        <>
          <rect x={4} y={5} width={32} height={30} rx={9} fill="#14141b" stroke={color} strokeOpacity={0.5} strokeWidth={1.4} />
          {/* a faint dot-matrix behind the face */}
          <g fill={color} opacity={0.12}>
            {Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, c) => <circle key={`${r}-${c}`} cx={9.5 + c * 4.2} cy={10.5 + r * 4.6} r={0.9} />))}
          </g>
          <Eyes mood={mood} cx={20} cy={17.5} gap={6} r={2.4} color={color} />
          <Mouth mood={mood} cx={20} y={26.5} color={face} />
        </>
      )}

      {variant === "bot" && (
        <>
          <line x1={20} y1={4} x2={20} y2={9} stroke={color} strokeWidth={1.6} strokeLinecap="round" />
          <circle cx={20} cy={3.6} r={2.2} fill={face} className={mood === "working" ? "dot-think" : undefined} />
          <rect x={5} y={9} width={30} height={26} rx={10} fill="#1a1a22" stroke={color} strokeOpacity={0.55} strokeWidth={1.4} />
          <rect x={9} y={13.5} width={22} height={13} rx={6.5} fill="#0b0b10" />
          <Eyes mood={mood} cx={20} cy={20} gap={5} r={2.2} color={color} />
          <Mouth mood={mood} cx={20} y={30.5} color={face} />
        </>
      )}

      {variant === "visor" && (
        <>
          <rect x={5} y={6} width={30} height={29} rx={14.5} fill="#1a1a22" stroke={color} strokeOpacity={0.5} strokeWidth={1.4} />
          <rect x={8} y={14} width={24} height={10} rx={5} fill="#08080c" stroke={color} strokeOpacity={0.35} strokeWidth={1} />
          <Eyes mood={mood} cx={20} cy={19} gap={5.5} r={2} color={color} />
          <Mouth mood={mood} cx={20} y={29.5} color={face} />
        </>
      )}

      {(variant === "orb" || !["pixel", "bot", "visor"].includes(variant)) && (
        <>
          <circle cx={20} cy={20} r={19} fill={`url(#${glow})`} />
          <circle cx={20} cy={20} r={14.5} fill="#16161d" stroke={color} strokeOpacity={0.6} strokeWidth={1.4} />
          <Eyes mood={mood} cx={20} cy={18} gap={5} r={2.3} color={color} />
          <Mouth mood={mood} cx={20} y={26} color={face} />
        </>
      )}

      {mood === "waiting" && (
        <g className="dot-alert">
          <circle cx={34} cy={7} r={5} fill={WARN} />
          <rect x={33.2} y={4} width={1.6} height={4} rx={0.8} fill="#1a1205" />
          <circle cx={34} cy={9.9} r={0.9} fill="#1a1205" />
        </g>
      )}
    </svg>
  );
}
