import { useFestive } from "@handysolver/festive";
import "./festiveScene.css";

/*
 * Each festival's own artwork in the empty part of the top bar. Decoration only: no text,
 * no clicks, hidden from screen readers. Which festival is on comes from the festive package.
 */

/** One piece of artwork: `x` across the free space (0 left – 100 right), `y` from its top (px), `size` px, drawn on a 40×40 grid. */
function Art({ x, y, size = 40, delay = 0, move, className = "", children }) {
  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      className={`fs-piece ${move ? `fs-${move}` : ""} ${className}`}
      style={{ left: `calc((100% - ${size}px) * ${x / 100})`, top: y, animationDelay: `${delay}s` }}
    >
      {children}
    </svg>
  );
}

const round = (n, make) => Array.from({ length: n }, (_, i) => make((360 / n) * i, i));

const Firework = ({ color, tip = color, ...at }) => (
  <Art {...at} move="burst">
    {round(12, (a, i) => (
      <g key={a} transform={`rotate(${a} 20 20)`}>
        <path d={i % 2 ? "M20 13V7" : "M20 12V3"} stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="20" cy={i % 2 ? 4 : 1.5} r="1.3" fill={tip} />
      </g>
    ))}
  </Art>
);

const Star = ({ color, ...at }) => (
  <Art {...at} move="twinkle">
    <path d="M20 4l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" fill={color} />
  </Art>
);

const Balloon = ({ color, ...at }) => (
  <Art {...at} move="float">
    <ellipse cx="20" cy="14" rx="10" ry="12" fill={color} />
    <ellipse cx="16.5" cy="9.5" rx="2.5" ry="4" fill="#fff" opacity=".45" />
    <path d="M17.5 28h5L20 25z" fill={color} />
    <path d="M20 28q-4 4 0 6t0 6" fill="none" stroke={color} strokeWidth="1" />
  </Art>
);

/* A clock a few minutes short of midnight. */
const MidnightClock = (at) => (
  <Art {...at}>
    <circle cx="20" cy="20" r="18" fill="#fffbeb" stroke="#ca8a04" strokeWidth="2.5" />
    {round(12, (a) => (
      <path key={a} d="M20 4.5v3" stroke="#78350f" strokeWidth="1.2" transform={`rotate(${a} 20 20)`} />
    ))}
    <path d="M20 20V11" stroke="#1e1b4b" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M20 20L17 7" stroke="#1e1b4b" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="20" cy="20" r="2" fill="#ca8a04" />
  </Art>
);

const Snowflake = (at) => (
  <Art {...at} move="snow" className="fs-ice">
    {round(6, (a) => (
      <path key={a} d="M20 20V4M20 10l-4-4M20 10l4-4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" transform={`rotate(${a} 20 20)`} />
    ))}
  </Art>
);

const Tree = (at) => (
  <Art {...at}>
    <path d="M17 33h6v6h-6z" fill="#92400e" />
    <path d="M20 4l9 12h-5l9 10h-6l8 9H5l8-9H7l9-10h-5z" fill="#15803d" />
    {[[17, 17], [24, 22], [14, 27], [21, 29], [28, 32]].map(([cx, cy], i) => (
      <circle key={cx} cx={cx} cy={cy} r="1.8" fill={["#ef4444", "#fbbf24", "#60a5fa"][i % 3]} />
    ))}
    <path d="M20 0l1.6 3.4 3.4.4-2.6 2.4.8 3.6L20 8l-3.2 1.8.8-3.6L15 3.8l3.4-.4z" fill="#fbbf24" />
  </Art>
);

const Gift = ({ color, ribbon, ...at }) => (
  <Art {...at}>
    <path d="M7 18h26v20H7zM5 13h30v6H5z" fill={color} />
    <path d="M18 13h4v25h-4z" fill={ribbon} />
    <path d="M20 13c-10 1-11-10-4-8 3 1 4 5 4 8zm0 0c10 1 11-10 4-8-3 1-4 5-4 8z" fill="none" stroke={ribbon} strokeWidth="2.2" />
  </Art>
);

/* Half a rangoli, rising from the bar's lower edge. */
const Rangoli = (at) => (
  <Art {...at} move="glow">
    {[-75, -50, -25, 0, 25, 50, 75].map((a, i) => (
      <path key={a} d="M20 40C13 30 14 22 20 15c6 7 7 15 0 25z" fill={["#db2777", "#f59e0b", "#7c3aed", "#ea580c"][i % 4]} transform={`rotate(${a} 20 40)`} />
    ))}
    <circle cx="20" cy="40" r="8" fill="#fbbf24" />
    <circle cx="20" cy="40" r="4" fill="#be123c" />
  </Art>
);

const BowAndArrow = (at) => (
  <Art {...at}>
    <path d="M12 3C34 9 34 31 12 37" fill="none" stroke="#b45309" strokeWidth="3" strokeLinecap="round" />
    <path d="M12 3L6 20l6 17" fill="none" stroke="#d97706" strokeWidth="1" />
    <path d="M6 20h30" stroke="#92400e" strokeWidth="1.8" />
    <path d="M39 20l-7-4v8z" fill="#dc2626" />
    <path d="M6 20l-4-4h5l4 4-4 4H2z" fill="#f59e0b" />
  </Art>
);

const FlyingArrow = (at) => (
  <Art {...at} move="shoot">
    <path d="M-10 20h44" stroke="#b45309" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M40 20l-9-4.5v9z" fill="#dc2626" />
    <path d="M-10 20l-4-4h6l4 4-4 4h-6z" fill="#f59e0b" />
  </Art>
);

const Flame = (at) => (
  <Art {...at} move="flicker">
    <path d="M20 3c9 11 11 18 8 25-3 9-13 9-16 0-2-6 1-11 3-13 0 4 2 5 3 5-2-6 0-11 2-17z" fill="#ea580c" />
    <path d="M20 18c5 6 6 10 4 14-2 5-6 5-8 0-1-4 1-7 4-14z" fill="#fbbf24" />
  </Art>
);

/* The wheel on the national flag. */
const Chakra = (at) => (
  <Art {...at} move="spin">
    <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="2.5" />
    {round(24, (a) => (
      <path key={a} d="M20 20V3" stroke="currentColor" strokeWidth=".9" transform={`rotate(${a} 20 20)`} />
    ))}
    <circle cx="20" cy="20" r="3.5" fill="currentColor" />
  </Art>
);

const Kite = ({ top, bottom, ...at }) => (
  <Art {...at} move="kite">
    <path d="M20 2L35 17H5z" fill={top} />
    <path d="M5 17h30L20 32z" fill={bottom} />
    <path d="M20 2v30M5 17q15-10 30 0" fill="none" stroke="#475569" strokeWidth=".8" />
    <path d="M20 32q-5 3 0 5t-1 6" fill="none" stroke={top} strokeWidth="1.2" />
  </Art>
);

const Flag = (at) => (
  <Art {...at}>
    <path d="M7 2v38" stroke="#78716c" strokeWidth="2" strokeLinecap="round" />
    <g className="fs-wave">
      <path d="M8 4q7-3 14 0t14 0v7q-7 3-14 0t-14 0z" fill="#ff9933" />
      <path d="M8 11q7-3 14 0t14 0v7q-7 3-14 0t-14 0z" fill="#fff" />
      <path d="M8 18q7-3 14 0t14 0v7q-7 3-14 0t-14 0z" fill="#138808" />
      <circle cx="22" cy="14.5" r="2.6" fill="none" stroke="#1d4ed8" strokeWidth=".9" />
    </g>
  </Art>
);

const Splash = ({ color, ...at }) => (
  <Art {...at} move="splash">
    <path d="M20 6c6-2 6 6 10 7s8 2 6 7-7 2-8 7 1 10-5 9-4-7-9-6-10 1-9-5 7-5 6-10 3-7 9-9z" fill={color} />
    <circle cx="4" cy="8" r="2.5" fill={color} />
    <circle cx="37" cy="33" r="2" fill={color} />
    <circle cx="35" cy="5" r="1.4" fill={color} />
    <circle cx="6" cy="35" r="1.6" fill={color} />
  </Art>
);

/* A water gun, squirting to the right. */
const Pichkari = (at) => (
  <Art {...at}>
    <g transform="rotate(-18 20 20)">
      <rect x="6" y="16" width="20" height="10" rx="2" fill="#7c3aed" />
      <path d="M1 17h5v8H1zM26 18.5h6v5h-6z" fill="#f59e0b" />
      <circle cx="35" cy="19" r="1.8" fill="#db2777" />
      <circle cx="39" cy="23" r="1.4" fill="#06b6d4" />
      <circle cx="39" cy="16" r="1.2" fill="#84cc16" />
    </g>
  </Art>
);

const TRICOLOUR = (
  <>
    <span className="fs-band" style={{ top: 0, background: "linear-gradient(90deg, transparent, #ff9933 25%, #ff9933 75%, transparent)" }} />
    <span className="fs-band" style={{ bottom: 0, background: "linear-gradient(90deg, transparent, #138808 25%, #138808 75%, transparent)" }} />
  </>
);

const SCENES = {
  "new-year": (
    <>
      <Firework x={0} y={4} size={46} color="#f59e0b" tip="#fde68a" />
      <Balloon x={13} y={14} size={40} color="#6366f1" delay={-1} />
      <Balloon x={20} y={20} size={34} color="#f59e0b" delay={-2.5} />
      <Star x={30} y={10} size={12} color="#f59e0b" />
      <Firework x={37} y={12} size={40} color="#ec4899" delay={-1.3} />
      <MidnightClock x={50} y={12} size={40} />
      <Firework x={63} y={3} size={54} color="#6366f1" tip="#f59e0b" delay={-0.6} />
      <Star x={76} y={40} size={10} color="#6366f1" delay={-1.1} />
      <Balloon x={83} y={16} size={38} color="#ec4899" delay={-0.4} />
      <Firework x={100} y={10} size={42} color="#14b8a6" delay={-1.9} />
    </>
  ),
  christmas: (
    <>
      {[0, 7, 15, 24, 29, 35, 42, 49, 57, 64, 74, 82, 92, 100].map((x, i) => (
        <Snowflake key={x} x={x} y={-14} size={8 + (i % 3) * 3} delay={-((i * 1.7) % 6)} />
      ))}
      <Tree x={0} y={14} size={48} />
      <Tree x={8} y={26} size={36} />
      <Gift x={16} y={36} size={26} color="#dc2626" ribbon="#fbbf24" />
      <Gift x={22} y={42} size={20} color="#2563eb" ribbon="#fff" />
      <Tree x={91} y={20} size={42} />
      <Gift x={100} y={38} size={24} color="#16a34a" ribbon="#fecaca" />
    </>
  ),
  diwali: (
    <>
      <Rangoli x={0} y={14} size={50} />
      <Firework x={21} y={6} size={40} color="#f59e0b" tip="#fde68a" />
      <Firework x={37} y={16} size={30} color="#db2777" delay={-1.4} />
      <Rangoli x={58} y={20} size={44} />
      <Firework x={79} y={4} size={46} color="#8b5cf6" tip="#fbbf24" delay={-0.7} />
      <Firework x={100} y={14} size={32} color="#ea580c" delay={-2} />
    </>
  ),
  dussehra: (
    <>
      <BowAndArrow x={0} y={8} size={50} />
      <FlyingArrow x={13} y={12} size={38} />
      <Flame x={91} y={18} size={42} />
      <Flame x={100} y={30} size={28} delay={-0.5} />
      <Flame x={85} y={32} size={26} delay={-0.9} />
    </>
  ),
  "republic-day": (
    <>
      {TRICOLOUR}
      <Flag x={0} y={12} size={44} />
      <Chakra x={55} y={11} size={42} className="fs-navy" />
      <Flag x={100} y={12} size={44} />
      <Star x={22} y={16} size={10} color="#ff9933" />
      <Star x={82} y={36} size={10} color="#138808" delay={-1} />
    </>
  ),
  "independence-day": (
    <>
      {TRICOLOUR}
      <Kite x={0} y={8} size={46} top="#ff9933" bottom="#138808" />
      <Kite x={27} y={18} size={32} top="#ec4899" bottom="#8b5cf6" delay={-1.2} />
      <Flag x={53} y={12} size={44} />
      <Kite x={80} y={6} size={42} top="#138808" bottom="#ff9933" delay={-2.1} />
      <Kite x={100} y={20} size={28} top="#0ea5e9" bottom="#f59e0b" delay={-0.6} />
    </>
  ),
  holi: (
    <>
      <Splash x={0} y={2} size={56} color="#ec4899" />
      <Pichkari x={16} y={14} size={44} />
      <Splash x={32} y={20} size={38} color="#06b6d4" delay={-1} />
      <Splash x={46} y={2} size={44} color="#facc15" delay={-2} />
      <Splash x={64} y={18} size={52} color="#8b5cf6" delay={-0.5} />
      <Splash x={82} y={0} size={40} color="#22c55e" delay={-1.6} />
      <Splash x={100} y={22} size={36} color="#f97316" delay={-2.4} />
    </>
  ),
};

export default function FestiveScene() {
  const kind = useFestive().activeFestival?.kind;
  if (!SCENES[kind]) return null;
  return (
    <div aria-hidden="true" data-scene={kind} className="fs-scene">
      {SCENES[kind]}
    </div>
  );
}
