/**
 * Where each pet lives: a kennel, a cat tree, a bamboo grove, a glass dome. Drawn in the same
 * soft, shaded style as the pets. The little movements (bamboo swaying, a dangling toy, stars)
 * are CSS animations, so they cost next to nothing and stop when Windows asks for less motion.
 */
import type { PetKind } from "../state/settings";

export const HOME_NAME: Record<PetKind, string> = {
  dog: "kennel",
  cat: "cat tree",
  panda: "bamboo grove",
  orb: "glass dome",
};

type Props = { kind: PetKind; name: string; glow: string; uid: string };

const Shadow = ({ rx = 64 }: { rx?: number }) => <ellipse cx={80} cy={134} rx={rx} ry={5} fill="#000" opacity={0.3} />;

function Kennel({ name, uid }: Props) {
  const plate = name.length > 9 ? name.slice(0, 8) + "…" : name;
  // Plank lines follow the roof's slope.
  const planks = [40, 50, 60, 70, 90, 100, 110, 120].map((x) => ({ x, top: 46 + (Math.abs(x - 80) / 50) * 34 }));
  return (
    <>
      <defs>
        <linearGradient id={`kw-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e2a568" />
          <stop offset="1" stopColor="#a5653a" />
        </linearGradient>
        <linearGradient id={`kr-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ec6d57" />
          <stop offset="1" stopColor="#b23e33" />
        </linearGradient>
        <radialGradient id={`kd-${uid}`} cx="50%" cy="95%" r="85%">
          <stop offset="0" stopColor="#5b3620" />
          <stop offset="0.55" stopColor="#2a170c" />
          <stop offset="1" stopColor="#170c06" />
        </radialGradient>
        <linearGradient id={`kb-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff8a7a" />
          <stop offset="1" stopColor="#d4463b" />
        </linearGradient>
      </defs>
      <Shadow rx={70} />
      {/* walls */}
      <path d="M30 134 V78 L80 42 L130 78 V134 Z" fill={`url(#kw-${uid})`} />
      {planks.map((p) => (
        <line key={p.x} x1={p.x} x2={p.x} y1={p.top} y2={132} stroke="#7d4a28" strokeOpacity={0.22} strokeWidth={1.2} />
      ))}
      <path d="M30 78 L80 42 L130 78" fill="none" stroke="#000" strokeOpacity={0.12} strokeWidth={8} />
      <rect x={27} y={128} width={106} height={7} rx={3} fill="#86502c" />
      {/* the door, a cushion inside and a cream trim */}
      <path d="M58 134 V104 A22 22 0 0 1 102 104 V134 Z" fill={`url(#kd-${uid})`} />
      <ellipse cx={80} cy={131} rx={17} ry={3.6} fill="#e8879b" opacity={0.85} />
      <path d="M58 134 V104 A22 22 0 0 1 102 104 V134" fill="none" stroke="#f6dfbf" strokeWidth={3.4} strokeLinejoin="round" />
      {/* roof */}
      <path d="M16 84 L80 32 L144 84 L135 91 L80 46 L25 91 Z" fill={`url(#kr-${uid})`} />
      <path d="M21 82 L80 35 L139 82" fill="none" stroke="#ffb09f" strokeOpacity={0.55} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M25 91 L80 46 L135 91" fill="none" stroke="#7e2a22" strokeOpacity={0.5} strokeWidth={1.4} />
      <circle cx={80} cy={33} r={4} fill="#b23e33" />
      <circle cx={79} cy={31.8} r={1.4} fill="#ffb09f" opacity={0.7} />
      {/* name plate, hung from the roof */}
      <path d="M68 52 L66 60 M92 52 L94 60" stroke="#7d4a28" strokeWidth={1} />
      <rect x={56} y={59} width={48} height={14} rx={4.5} fill="#fff2dc" stroke="#c9976a" strokeWidth={1.2} />
      <text x={80} y={69} textAnchor="middle" fontSize={8} fontWeight={800} fill="#7a4623" fontFamily="system-ui, sans-serif">
        {plate}
      </text>
      {/* bowl with kibble */}
      <circle cx={142} cy={122} r={2.2} fill="#a8673a" />
      <circle cx={147} cy={121} r={2.2} fill="#c07a44" />
      <circle cx={152} cy={122.5} r={2.2} fill="#a8673a" />
      <path d="M134 124 H160 L156 134 H138 Z" fill={`url(#kb-${uid})`} />
      <ellipse cx={147} cy={124} rx={13} ry={2.8} fill="#ffa194" />
      {/* grass */}
      {[14, 22, 120].map((x) => (
        <path key={x} d={`M${x} 135 q1.5 -7 3 0 q1.5 -9 3 0 q1.5 -6 3 0 Z`} fill="#5aa64a" />
      ))}
    </>
  );
}

function CatTree({ glow, uid }: Props) {
  const post = (x: number, y: number, w: number, h: number) => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={2} fill={`url(#cp-${uid})`} />
      {Array.from({ length: Math.floor(h / 5) }, (_, i) => (
        <path key={i} d={`M${x} ${y + 4 + i * 5} q${w / 2} 2.2 ${w} -1`} stroke="#94713c" strokeOpacity={0.55} strokeWidth={1} fill="none" />
      ))}
    </g>
  );
  return (
    <>
      <defs>
        <linearGradient id={`cp-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b48a4f" />
          <stop offset="0.45" stopColor="#ecd09a" />
          <stop offset="1" stopColor="#a47c44" />
        </linearGradient>
        <linearGradient id={`cf-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e3d4f5" />
          <stop offset="1" stopColor="#ab92d2" />
        </linearGradient>
        <linearGradient id={`cc-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b9a0de" />
          <stop offset="1" stopColor="#8a6fb8" />
        </linearGradient>
        <radialGradient id={`ct-${uid}`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity={0.9} />
          <stop offset="0.35" stopColor={glow} />
          <stop offset="1" stopColor={glow} />
        </radialGradient>
      </defs>
      <Shadow rx={62} />
      <rect x={18} y={124} width={112} height={11} rx={5.5} fill={`url(#cf-${uid})`} />
      <rect x={22} y={124.5} width={104} height={3} rx={1.5} fill="#fff" opacity={0.35} />
      {post(58, 56, 18, 68)}
      {post(104, 90, 14, 34)}
      {/* middle step */}
      <rect x={90} y={82} width={52} height={10} rx={5} fill={`url(#cf-${uid})`} />
      <rect x={94} y={82.5} width={44} height={2.6} rx={1.3} fill="#fff" opacity={0.4} />
      {/* the bed on top */}
      <path d="M22 52 Q22 76 67 76 Q112 76 112 52 Z" fill={`url(#cc-${uid})`} />
      <ellipse cx={67} cy={52} rx={45} ry={9.5} fill={`url(#cf-${uid})`} />
      <ellipse cx={67} cy={53} rx={36} ry={6.2} fill="#ffcfdb" />
      <ellipse cx={58} cy={51.5} rx={14} ry={2} fill="#fff" opacity={0.45} />
      {/* a pom-pom on a string; it swings */}
      <g className="home-swing" style={{ transformOrigin: "134px 92px" }}>
        <line x1={134} y1={92} x2={134} y2={112} stroke="#6b5a7a" strokeWidth={1} />
        <circle cx={134} cy={117} r={6} fill={`url(#ct-${uid})`} />
      </g>
      {/* a toy mouse */}
      <path d="M140 134 Q140 126 148 126 Q156 126 156 134 Z" fill="#a8acba" />
      <circle cx={142.5} cy={127} r={2.4} fill="#c5c9d6" />
      <circle cx={144} cy={130} r={0.9} fill="#2b2b33" />
      <path d="M156 133 q6 0 4 -5" stroke="#a8acba" strokeWidth={1.2} fill="none" strokeLinecap="round" />
    </>
  );
}

function Bamboo({ uid }: Props) {
  const leaf = (x: number, y: number, angle: number, len = 26) => (
    <path
      transform={`translate(${x} ${y}) rotate(${angle})`}
      d={`M0 0 C ${len * 0.25} -5.5, ${len * 0.7} -6, ${len} 0 C ${len * 0.7} 3.2, ${len * 0.25} 3.4, 0 0 Z`}
      fill={`url(#bl-${uid})`}
    />
  );
  const stalk = (x: number, h: number, w: number, delay: number, back = false) => {
    const top = 134 - h;
    const nodes = Math.floor(h / 19);
    return (
      <g className="home-sway" style={{ transformOrigin: `${x + w / 2}px 134px`, animationDelay: `${delay}s`, opacity: back ? 0.72 : 1 }}>
        <rect x={x} y={top} width={w} height={h} rx={w / 2} fill={`url(#bs-${uid})`} />
        {Array.from({ length: nodes }, (_, i) => (
          <g key={i}>
            <rect x={x - 0.8} y={134 - (i + 1) * 19} width={w + 1.6} height={2.6} rx={1.3} fill="#3a7430" />
            <rect x={x + 0.5} y={134 - (i + 1) * 19 + 2.6} width={w - 1} height={1} fill="#c4f0a8" opacity={0.5} />
          </g>
        ))}
        {leaf(x + w / 2, top + 6, -28)}
        {leaf(x + w / 2, top + 14, 200, 22)}
        {leaf(x + w / 2, top + 2, -70, 20)}
        {leaf(x + w / 2, top + 30, 18, 20)}
      </g>
    );
  };
  return (
    <>
      <defs>
        <linearGradient id={`bs-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3f8a36" />
          <stop offset="0.4" stopColor="#9be07a" />
          <stop offset="1" stopColor="#3f8a36" />
        </linearGradient>
        <linearGradient id={`bl-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4f9e40" />
          <stop offset="1" stopColor="#8fd86c" />
        </linearGradient>
        <linearGradient id={`br-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b3b7c4" />
          <stop offset="1" stopColor="#6c7080" />
        </linearGradient>
      </defs>
      <Shadow rx={66} />
      {stalk(30, 70, 7, 1.6, true)}
      {stalk(118, 64, 7, 0.9, true)}
      {stalk(48, 104, 9, 0)}
      {stalk(76, 122, 10, 0.6)}
      {stalk(102, 92, 8.5, 1.2)}
      {/* a mossy rock and a fresh shoot */}
      <path d="M40 135 Q42 114 64 111 Q92 108 100 124 L102 135 Z" fill={`url(#br-${uid})`} />
      <path d="M46 117 Q62 106 86 110 Q74 113 62 116 Q52 119 46 117 Z" fill="#6cbf5a" />
      <path d="M52 124 Q60 119 70 119" stroke="#fff" strokeOpacity={0.3} strokeWidth={2} fill="none" strokeLinecap="round" />
      <path d="M132 135 Q131 124 134 118 Q137 124 136 135 Z" fill="#7fcf63" />
      {leaf(134, 120, -60, 10)}
      {[12, 22, 108, 140].map((x) => (
        <path key={x} d={`M${x} 135 q1.5 -7 3 0 q1.5 -9 3 0 q1.5 -6 3 0 Z`} fill="#4f9a42" />
      ))}
    </>
  );
}

function Dome({ glow, uid }: Props) {
  return (
    <>
      <defs>
        <radialGradient id={`dg-${uid}`} cx="50%" cy="85%" r="80%">
          <stop offset="0" stopColor={glow} stopOpacity={0.45} />
          <stop offset="1" stopColor={glow} stopOpacity={0.04} />
        </radialGradient>
        <linearGradient id={`dw-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a8703f" />
          <stop offset="1" stopColor="#5e3a20" />
        </linearGradient>
      </defs>
      <Shadow rx={52} />
      {/* wooden stand */}
      <path d="M34 116 V125 Q80 138 126 125 V116 Z" fill={`url(#dw-${uid})`} />
      <ellipse cx={80} cy={116} rx={46} ry={8} fill="#c48c58" />
      <ellipse cx={80} cy={116} rx={40} ry={6} fill="#a8703f" />
      {/* a cushion inside, glowing */}
      <ellipse cx={80} cy={113} rx={26} ry={5} fill={glow} opacity={0.55} />
      <ellipse cx={74} cy={111.5} rx={10} ry={1.6} fill="#fff" opacity={0.4} />
      {/* the glass */}
      <path d="M40 115 V72 A40 40 0 0 1 120 72 V115 Z" fill={`url(#dg-${uid})`} stroke="#fff" strokeOpacity={0.35} strokeWidth={1.3} />
      <path d="M50 70 A30 30 0 0 1 72 42" stroke="#fff" strokeOpacity={0.6} strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <path d="M50 82 V100" stroke="#fff" strokeOpacity={0.3} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={80} cy={30} r={3.4} fill="#c48c58" />
      {[[62, 80, 0], [96, 66, 0.8], [86, 96, 1.6], [102, 92, 2.2], [70, 58, 1.1]].map(([x, y, d], i) => (
        <path
          key={i}
          className="home-twinkle"
          d={`M${x} ${y - 3} Q${x + 0.6} ${y - 0.6} ${x + 3} ${y} Q${x + 0.6} ${y + 0.6} ${x} ${y + 3} Q${x - 0.6} ${y + 0.6} ${x - 3} ${y} Q${x - 0.6} ${y - 0.6} ${x} ${y - 3} Z`}
          fill="#fff"
          style={{ animationDelay: `${d}s` }}
        />
      ))}
    </>
  );
}

const DRAW: Record<PetKind, (p: Props) => React.JSX.Element> = { dog: Kennel, cat: CatTree, panda: Bamboo, orb: Dome };

export function PetHome(props: Props & { className?: string }) {
  const Draw = DRAW[props.kind];
  return (
    <svg viewBox="0 0 164 140" className={props.className ?? "h-full w-full"} aria-hidden>
      <Draw {...props} />
    </svg>
  );
}
