import type { ReactNode } from "react";

/*
 * Original illustrations for the homepage: friendly cartoon people drawn as plain SVG,
 * so there are no photos to download and nothing to license. Each export draws one scene.
 */

// Shared pieces for the homepage illustrations. Plain SVG, no images to download.
// Every person is an original cartoon, drawn in the app's blue.

const SKIN = {
  deep: "#4e3224",
  brown: "#6f4529",
  medium: "#8d5a36",
  light: "#b27a4e",
};

const C = {
  blue: "#1f6bf0",
  navy: "#17449a",
  sky: "#dbeafe",
  ink: "#1b2433",
  white: "#ffffff",
  khaki: "#cdb47a",
  khakiDark: "#a99256",
  green: "#2f8f5b",
  coral: "#ef6a5b",
  sun: "#f6b73c",
  teal: "#14b8a6",
  violet: "#7c5cf0",
  paper: "#f8fafc",
};

type Hair = "short" | "afro" | "braids" | "wrap" | "bun" | "cap" | "bald" | "grey";

function Bg({ tint, dot }: { tint: string; dot: string }) {
  return (
    <g>
      <rect width="400" height="240" fill={tint} />
      <circle cx="338" cy="52" r="74" fill={dot} opacity="0.55" />
      <circle cx="42" cy="196" r="58" fill={dot} opacity="0.4" />
      <rect y="214" width="400" height="26" fill={dot} opacity="0.55" />
    </g>
  );
}

function Person({
  x,
  y,
  s = 1,
  flip = false,
  skin,
  hair = "short",
  hairColor = "#1b1410",
  top,
  collar = "crew",
  beard = false,
  wrapColor = "#ef6a5b",
  glasses = false,
}: {
  x: number;
  y: number;
  s?: number;
  flip?: boolean;
  skin: string;
  hair?: Hair;
  hairColor?: string;
  top: string;
  collar?: "crew" | "v" | "shirt" | "blazer";
  beard?: boolean;
  wrapColor?: string;
  glasses?: boolean;
}) {
  const hc = hair === "grey" ? "#c9ced6" : hairColor;
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      {/* hair that sits behind the head */}
      {hair === "afro" && <circle cx="0" cy="-121" r="41" fill={hc} />}
      {hair === "braids" && (
        <g fill={hc}>
          <rect x="-36" y="-128" width="14" height="64" rx="7" />
          <rect x="22" y="-128" width="14" height="64" rx="7" />
          <rect x="-26" y="-130" width="10" height="52" rx="5" />
          <rect x="16" y="-130" width="10" height="52" rx="5" />
        </g>
      )}
      {/* body */}
      <path d="M-54 0 L-50 -46 Q-47 -68 -24 -74 L24 -74 Q47 -68 50 -46 L54 0 Z" fill={top} />
      {collar === "v" && <path d="M-16 -74 L0 -50 L16 -74 Z" fill={skin} />}
      {collar === "crew" && <path d="M-15 -74 Q0 -60 15 -74 Z" fill={skin} />}
      {collar === "shirt" && (
        <g>
          <path d="M-14 -74 L0 -56 L14 -74 Z" fill={skin} />
          <path d="M-16 -76 L-2 -54 L-22 -58 Z" fill="#fff" />
          <path d="M16 -76 L2 -54 L22 -58 Z" fill="#fff" />
        </g>
      )}
      {collar === "blazer" && (
        <g>
          <path d="M-14 -74 L0 -52 L14 -74 Z" fill="#fff" />
          <path d="M-20 -74 L-2 -34 L-10 -74 Z" fill="#0f172a" opacity="0.22" />
          <path d="M20 -74 L2 -34 L10 -74 Z" fill="#0f172a" opacity="0.22" />
        </g>
      )}
      {/* neck */}
      <rect x="-9" y="-86" width="18" height="16" fill={skin} />
      <rect x="-9" y="-86" width="18" height="7" fill="#000" opacity="0.12" />
      {/* head */}
      <circle cx="-27" cy="-110" r="5.5" fill={skin} />
      <circle cx="27" cy="-110" r="5.5" fill={skin} />
      <ellipse cx="0" cy="-111" rx="27" ry="31" fill={skin} />
      {beard && (
        <path
          d="M-26 -104 Q-27 -78 0 -76 Q27 -78 26 -104 Q20 -90 0 -90 Q-20 -90 -26 -104 Z"
          fill={hair === "grey" ? "#c9ced6" : hc}
        />
      )}
      {/* hair in front */}
      {(hair === "short" || hair === "braids" || hair === "cap" || hair === "bun" || hair === "grey") && (
        <path d="M-28 -110 Q-31 -146 0 -146 Q31 -146 28 -110 Q23 -128 0 -129 Q-23 -128 -28 -110 Z" fill={hc} />
      )}
      {hair === "bun" && <circle cx="0" cy="-152" r="12" fill={hc} />}
      {hair === "afro" && (
        <path d="M-27 -112 Q-26 -138 0 -140 Q26 -138 27 -112 Q20 -128 0 -128 Q-20 -128 -27 -112 Z" fill={hc} />
      )}
      {hair === "wrap" && (
        <g>
          {/* a tied gele: a tall folded cloth with a knot */}
          <path d="M-33 -116 Q-38 -134 -22 -146 Q-18 -170 8 -168 Q36 -170 40 -150 Q48 -134 32 -118 Q10 -130 -33 -116 Z" fill={wrapColor} />
          <path d="M-33 -116 Q-6 -132 32 -118 L30 -110 Q-4 -124 -31 -108 Z" fill="#000" opacity="0.16" />
          <path d="M-20 -146 Q0 -160 28 -150" stroke="#fff" strokeOpacity="0.45" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M-14 -132 Q8 -146 34 -136" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="30" cy="-152" r="8" fill={wrapColor} />
          <path d="M26 -156 Q30 -150 34 -156" stroke="#fff" strokeOpacity="0.45" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </g>
      )}
      {hair === "cap" && (
        <g>
          <path d="M-30 -122 Q-30 -152 0 -152 Q30 -152 30 -122 Z" fill={C.khakiDark} />
          <path d="M-30 -122 L40 -122 Q40 -117 30 -117 L-30 -117 Z" fill={C.khakiDark} />
        </g>
      )}
      {/* face */}
      <circle cx="-10" cy="-112" r="2.8" fill="#1a1a1a" />
      <circle cx="10" cy="-112" r="2.8" fill="#1a1a1a" />
      <path d="M-15 -120 Q-10 -123 -5 -120" stroke="#1a1a1a" strokeOpacity="0.55" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M5 -120 Q10 -123 15 -120" stroke="#1a1a1a" strokeOpacity="0.55" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M-2 -108 Q0 -103 3 -105" stroke="#000" strokeOpacity="0.25" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M-9 -97 Q0 -89 9 -97" stroke="#1a1a1a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {glasses && (
        <g stroke="#1b2433" strokeWidth="2" fill="none">
          <circle cx="-10" cy="-112" r="8" />
          <circle cx="10" cy="-112" r="8" />
          <path d="M-2 -112 L2 -112" />
        </g>
      )}
    </g>
  );
}

// An arm drawn as a thick rounded line with a hand at the end. Points are in scene coordinates.
function Arm({ pts, sleeve, skin, w = 19 }: { pts: [number, number][]; sleeve: string; skin: string; w?: number }) {
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <g>
      <path d={d} stroke={sleeve} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx={last[0]} cy={last[1]} r={w / 2 + 0.5} fill={skin} />
    </g>
  );
}

function Card({ x, y, w, h, fill = "#fff", r = 8 }: { x: number; y: number; w: number; h: number; fill?: string; r?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} stroke="#0f172a" strokeOpacity="0.08" />;
}

function Shield({ x, y, s = 1, fill = C.blue }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 -26 L22 -18 L22 4 Q22 20 0 30 Q-22 20 -22 4 L-22 -18 Z" fill={fill} />
      <path d="M-10 2 L-3 9 L11 -6" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </g>
  );
}

function Pin({ x, y, s = 1, fill = C.coral }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 Q-16 -22 -16 -34 A16 16 0 1 1 16 -34 Q16 -22 0 0 Z" fill={fill} />
      <circle cx="0" cy="-34" r="6" fill="#fff" />
    </g>
  );
}

function House({ x, y, s = 1, wall = "#fff", roof = C.blue }: { x: number; y: number; s?: number; wall?: string; roof?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-34" y="-44" width="68" height="44" rx="3" fill={wall} stroke="#0f172a" strokeOpacity="0.1" />
      <path d="M-42 -42 L0 -80 L42 -42 Z" fill={roof} />
      <rect x="-9" y="-26" width="18" height="26" rx="2" fill={C.sun} />
      <rect x="-28" y="-34" width="12" height="12" rx="2" fill={C.sky} />
      <rect x="16" y="-34" width="12" height="12" rx="2" fill={C.sky} />
    </g>
  );
}

function Phone({ x, y, rot = 0, s = 1 }: { x: number; y: number; rot?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <rect x="-17" y="-30" width="34" height="60" rx="7" fill="#1b2433" />
      <rect x="-13" y="-25" width="26" height="50" rx="4" fill="#fff" />
    </g>
  );
}

function Bubble({ x, y, w, h, fill = "#fff", tail = "left", dots = true }: { x: number; y: number; w: number; h: number; fill?: string; tail?: "left" | "right"; dots?: boolean }) {
  const tx = tail === "left" ? x + 14 : x + w - 14;
  const d = tail === "left" ? -10 : 10;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={12} fill={fill} stroke="#0f172a" strokeOpacity="0.08" />
      <path d={`M${tx} ${y + h - 1} L${tx + d} ${y + h + 11} L${tx + d * -0.9 + (tail === "left" ? 14 : -14)} ${y + h - 1} Z`} fill={fill} />
      {dots && (
        <g fill={C.blue} opacity="0.7">
          <circle cx={x + w / 2 - 12} cy={y + h / 2} r="3.4" />
          <circle cx={x + w / 2} cy={y + h / 2} r="3.4" />
          <circle cx={x + w / 2 + 12} cy={y + h / 2} r="3.4" />
        </g>
      )}
    </g>
  );
}

function Lock({ x, y, s = 1, fill = C.green }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-9 -2 L-9 -10 A9 9 0 0 1 9 -10 L9 -2" stroke={fill} strokeWidth="5" fill="none" />
      <rect x="-15" y="-3" width="30" height="24" rx="5" fill={fill} />
      <circle cx="0" cy="8" r="3.6" fill="#fff" />
    </g>
  );
}

function Check({ x, y, r = 14, fill = C.green }: { x: number; y: number; r?: number; fill?: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={fill} />
      <path d={`M${x - r * 0.45} ${y + 1} L${x - r * 0.1} ${y + r * 0.4} L${x + r * 0.5} ${y - r * 0.35}`} stroke="#fff" strokeWidth={r * 0.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </g>
  );
}


const SVG = "h-auto w-full";

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 400 240" className={SVG} role="img" aria-label={label}>
      {children}
    </svg>
  );
}

// ---------- small props ----------
function Books({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x - 26} y={y} width="52" height="11" rx="2" fill={C.coral} />
      <rect x={x - 24} y={y - 11} width="48" height="11" rx="2" fill={C.sun} />
      <rect x={x - 22} y={y - 22} width="44" height="11" rx="2" fill={C.teal} />
    </g>
  );
}

function Straps({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={C.navy}>
      <path d="M-36 -72 L-24 -74 L-20 0 L-34 0 Z" />
      <path d="M36 -72 L24 -74 L20 0 L34 0 Z" />
    </g>
  );
}

function Campus({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-60" y="-96" width="120" height="96" fill="#fff" stroke="#0f172a" strokeOpacity="0.1" />
      <path d="M-70 -96 L0 -132 L70 -96 Z" fill={C.blue} />
      <g fill="#cfe0ff">
        <rect x="-46" y="-80" width="16" height="80" />
        <rect x="-18" y="-80" width="16" height="80" />
        <rect x="10" y="-80" width="16" height="80" />
        <rect x="38" y="-80" width="16" height="80" />
      </g>
      <circle cx="0" cy="-106" r="7" fill="#fff" />
    </g>
  );
}

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-4" y="-30" width="8" height="30" fill="#8a6a45" />
      <circle cx="0" cy="-48" r="24" fill="#3fae6d" />
      <circle cx="-16" cy="-36" r="15" fill="#4cc27d" />
      <circle cx="17" cy="-38" r="14" fill="#34a060" />
    </g>
  );
}

function Flag({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-2" y="-120" width="4" height="120" fill="#6b7280" />
      <rect x="2" y="-118" width="18" height="34" fill={C.green} />
      <rect x="20" y="-118" width="18" height="34" fill="#fff" />
      <rect x="38" y="-118" width="18" height="34" fill={C.green} />
    </g>
  );
}

function Duffel({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-22 -34 Q0 -58 22 -34" stroke="#334155" strokeWidth="6" fill="none" strokeLinecap="round" />
      <rect x="-42" y="-38" width="84" height="40" rx="14" fill={C.navy} />
      <rect x="-42" y="-22" width="84" height="6" fill="#fff" opacity="0.35" />
      <circle cx="0" cy="-18" r="5" fill={C.sun} />
    </g>
  );
}

function Skyline() {
  return (
    <g fill="#bcd3fb">
      <rect x="236" y="96" width="30" height="118" />
      <rect x="270" y="72" width="36" height="142" />
      <rect x="310" y="110" width="28" height="104" />
      <rect x="342" y="84" width="40" height="130" />
      <g fill="#eaf2ff">
        <rect x="244" y="108" width="6" height="8" /><rect x="254" y="108" width="6" height="8" />
        <rect x="244" y="128" width="6" height="8" /><rect x="254" y="128" width="6" height="8" />
        <rect x="280" y="88" width="6" height="8" /><rect x="292" y="88" width="6" height="8" />
        <rect x="280" y="110" width="6" height="8" /><rect x="292" y="110" width="6" height="8" />
        <rect x="352" y="100" width="6" height="8" /><rect x="364" y="100" width="6" height="8" />
        <rect x="352" y="122" width="6" height="8" /><rect x="364" y="122" width="6" height="8" />
      </g>
    </g>
  );
}

function Laptop({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-38" y="-48" width="76" height="48" rx="5" fill="#1b2433" />
      <rect x="-33" y="-43" width="66" height="38" rx="3" fill="#fff" />
      <path d="M-26 -14 L-14 -24 L-4 -18 L8 -32 L24 -22" stroke={C.blue} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="-46" y="0" width="92" height="7" rx="3" fill="#94a3b8" />
    </g>
  );
}

function Key({ x, y, rot = 0 }: { x: number; y: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <circle cx="0" cy="0" r="8" fill="none" stroke={C.sun} strokeWidth="4" />
      <rect x="7" y="-2" width="26" height="4" fill={C.sun} />
      <rect x="24" y="2" width="4" height="8" fill={C.sun} />
      <rect x="30" y="2" width="3.5" height="6" fill={C.sun} />
    </g>
  );
}

function Suitcase({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-12 -56 L-12 -66 L12 -66 L12 -56" stroke="#475569" strokeWidth="5" fill="none" />
      <rect x="-30" y="-58" width="60" height="58" rx="8" fill={C.violet} />
      <rect x="-30" y="-34" width="60" height="5" fill="#fff" opacity="0.35" />
      <circle cx="-16" cy="2" r="5" fill="#334155" />
      <circle cx="16" cy="2" r="5" fill="#334155" />
    </g>
  );
}

function IdCard({ x, y, rot = 0, s = 1, skin }: { x: number; y: number; rot?: number; s?: number; skin: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <rect x="-48" y="-31" width="96" height="62" rx="8" fill="#fff" stroke="#0f172a" strokeOpacity="0.15" strokeWidth="1.5" />
      <rect x="-48" y="-31" width="96" height="14" rx="8" fill={C.blue} />
      <circle cx="-26" cy="-1" r="13" fill={skin} />
      <path d="M-40 26 Q-26 6 -12 26 Z" fill={skin} />
      <rect x="-4" y="-8" width="40" height="5" rx="2.5" fill="#cbd5e1" />
      <rect x="-4" y="3" width="30" height="5" rx="2.5" fill="#cbd5e1" />
      <rect x="-4" y="14" width="36" height="5" rx="2.5" fill="#cbd5e1" />
    </g>
  );
}

function Magnifier({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M16 16 L44 44" stroke="#334155" strokeWidth="9" strokeLinecap="round" />
      <circle cx="0" cy="0" r="26" fill="#fff" fillOpacity="0.7" stroke={C.blue} strokeWidth="8" />
    </g>
  );
}

function Clipboard({ x, y, rot = 0 }: { x: number; y: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x="-32" y="-42" width="64" height="84" rx="7" fill="#b78b5c" />
      <rect x="-26" y="-34" width="52" height="70" rx="3" fill="#fff" />
      <rect x="-12" y="-47" width="24" height="12" rx="4" fill="#64748b" />
      <g stroke={C.green} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M-20 -18 L-16 -14 L-9 -22" /><path d="M-20 -2 L-16 2 L-9 -6" /><path d="M-20 14 L-16 18 L-9 10" />
      </g>
      <g fill="#cbd5e1">
        <rect x="-2" y="-20" width="22" height="4" rx="2" /><rect x="-2" y="-4" width="22" height="4" rx="2" /><rect x="-2" y="12" width="22" height="4" rx="2" />
      </g>
    </g>
  );
}

function Flagpole({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-2" y="-96" width="4" height="100" rx="2" fill="#475569" />
      <path d="M2 -94 L48 -82 L2 -64 Z" fill={C.coral} />
    </g>
  );
}

function Block({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle cx="0" cy="0" r="26" fill="#fff" stroke={C.coral} strokeWidth="8" />
      <path d="M-18 18 L18 -18" stroke={C.coral} strokeWidth="8" strokeLinecap="round" />
    </g>
  );
}

function RoomPicture({ x, y, w = 150, h = 120 }: { x: number; y: number; w?: number; h?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx="10" fill="#fff" stroke="#0f172a" strokeOpacity="0.12" strokeWidth="1.5" />
      <rect x="8" y="8" width={w - 16} height={h - 16} rx="6" fill="#eef6ff" />
      <rect x="22" y="20" width="36" height="32" rx="3" fill="#bfdbfe" />
      <path d="M40 20 L40 52 M22 36 L58 36" stroke="#fff" strokeWidth="2.5" />
      <rect x="22" y={h - 54} width={w - 44} height="28" rx="6" fill={C.coral} opacity="0.85" />
      <rect x="22" y={h - 66} width="44" height="16" rx="6" fill="#fff" />
      <rect x={w - 38} y="28" width="3" height="40" fill="#64748b" />
      <path d={`M${w - 48} 28 L${w - 24} 28 L${w - 30} 14 L${w - 42} 14 Z`} fill={C.sun} />
    </g>
  );
}

function MapCard({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx="12" fill="#e8f3ff" stroke="#0f172a" strokeOpacity="0.1" />
      <g stroke="#fff" strokeWidth="9">
        <path d={`M0 ${h * 0.4} L${w} ${h * 0.3}`} />
        <path d={`M${w * 0.3} 0 L${w * 0.4} ${h}`} />
        <path d={`M${w * 0.75} 0 L${w * 0.7} ${h}`} />
      </g>
      <rect x={w * 0.08} y={h * 0.5} width="34" height="26" rx="5" fill="#cdeedd" />
      <Pin x={w * 0.32} y={h * 0.42} s={0.9} fill={C.blue} />
      <Pin x={w * 0.62} y={h * 0.7} s={0.9} fill={C.coral} />
      <Pin x={w * 0.82} y={h * 0.38} s={0.9} fill={C.green} />
    </g>
  );
}

// ---------- 1. Who it's for ----------
export type AudienceKind = "student" | "corps" | "professional" | "adults";

export function AudienceArt({ kind }: { kind: AudienceKind }) {
  if (kind === "student")
    return (
      <Frame label="A smiling student with a backpack and books, in front of a campus building">
        <Bg tint="#eaf2ff" dot="#cfe0ff" />
        <Campus x={318} y={214} />
        <Tree x={252} y={214} s={0.9} />
        <rect x="78" y="112" width="144" height="102" rx="22" fill={C.navy} />
        <Person x={150} y={214} s={1.15} skin={SKIN.brown} hair="braids" top={C.blue} collar="v" />
        <Straps x={150} y={214} s={1.15} />
        <Books x={152} y={190} />
        <Arm pts={[[102, 154], [104, 186], [124, 196]]} sleeve={C.blue} skin={SKIN.brown} />
        <Arm pts={[[198, 154], [196, 186], [178, 196]]} sleeve={C.blue} skin={SKIN.brown} />
      </Frame>
    );
  if (kind === "corps")
    return (
      <Frame label="A young corps member in khaki with a bag, waving, with a map pin showing a new state">
        <Bg tint="#eaf8f0" dot="#c9eedb" />
        <Flag x={44} y={214} />
        <Pin x={318} y={120} s={1.5} fill={C.coral} />
        <path d="M262 206 Q300 180 318 128" stroke={C.green} strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" fill="none" />
        <Duffel x={262} y={214} />
        <Person x={160} y={214} s={1.15} skin={SKIN.medium} hair="cap" top={C.khaki} collar="shirt" />
        <Arm pts={[[110, 150], [92, 126], [90, 98]]} sleeve={C.khaki} skin={SKIN.medium} />
        <Arm pts={[[208, 152], [226, 178], [240, 184]]} sleeve={C.khaki} skin={SKIN.medium} />
      </Frame>
    );
  if (kind === "professional")
    return (
      <Frame label="A confident working professional at a desk with a laptop, city buildings behind her">
        <Bg tint="#eef2ff" dot="#dfe6ff" />
        <Skyline />
        <Person x={160} y={214} s={1.15} skin={SKIN.deep} hair="afro" top={C.navy} collar="blazer" />
        <path d="M156 142 L162 168" stroke="#f6b73c" strokeWidth="3" />
        <rect x="154" y="166" width="16" height="12" rx="2" fill="#fff" />
        <rect x="40" y="194" width="270" height="22" rx="4" fill="#8a6a45" />
        <Laptop x={240} y={194} />
        <Arm pts={[[110, 152], [104, 180], [150, 190]]} sleeve={C.navy} skin={SKIN.deep} />
        <Arm pts={[[210, 152], [214, 180], [190, 190]]} sleeve={C.navy} skin={SKIN.deep} />
      </Frame>
    );
  return (
    <Frame label="Two friendly adults standing in front of a home with a key">
      <Bg tint="#fff6e8" dot="#fde7c3" />
      <House x={205} y={214} s={1.45} wall="#fff" roof={C.blue} />
      <Person x={120} y={214} s={1.1} skin={SKIN.medium} hair="grey" beard top={C.green} collar="shirt" />
      <Person x={290} y={214} s={1.1} skin={SKIN.light} hair="wrap" wrapColor={C.sun} top={C.violet} collar="crew" flip />
      <Arm pts={[[78, 156], [64, 130], [70, 104]]} sleeve={C.green} skin={SKIN.medium} />
      <Arm pts={[[332, 156], [346, 140], [326, 122]]} sleeve={C.violet} skin={SKIN.light} />
      <Key x={322} y={112} rot={-30} />
    </Frame>
  );
}

// ---------- 2. How it works: four steps ----------
export type StepKind = "profile" | "verify" | "discover" | "connect";

export function StepArt({ kind }: { kind: StepKind }) {
  if (kind === "profile")
    return (
      <Frame label="A person creating a profile on a floating profile card">
        <Bg tint="#eaf2ff" dot="#cfe0ff" />
        <Person x={120} y={214} s={1.1} skin={SKIN.light} hair="bun" top={C.teal} collar="v" />
        <Card x={218} y={36} w={140} h={156} r={14} />
        <circle cx="288" cy="82" r="22" fill={SKIN.medium} />
        <path d="M262 124 Q288 96 314 124 Z" fill={C.blue} />
        <rect x="238" y="134" width="100" height="8" rx="4" fill="#cbd5e1" />
        <rect x="248" y="150" width="80" height="8" rx="4" fill="#e2e8f0" />
        <rect x="258" y="166" width="60" height="8" rx="4" fill="#e2e8f0" />
        <g>
          <circle cx="350" cy="44" r="16" fill={C.blue} />
          <path d="M350 36 L350 52 M342 44 L358 44" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        </g>
        <Arm pts={[[162, 154], [196, 150], [214, 128]]} sleeve={C.teal} skin={SKIN.light} />
      </Frame>
    );
  if (kind === "verify")
    return (
      <Frame label="A person holding up an ID card next to a verified shield">
        <Bg tint="#eaf8f0" dot="#c9eedb" />
        <Person x={130} y={214} s={1.1} skin={SKIN.brown} hair="short" top={C.blue} collar="shirt" glasses />
        <IdCard x={238} y={150} rot={-6} s={1.05} skin={SKIN.brown} />
        <Shield x={340} y={70} s={1.5} fill={C.green} />
        <Arm pts={[[176, 156], [186, 184], [196, 188]]} sleeve={C.blue} skin={SKIN.brown} />
      </Frame>
    );
  if (kind === "discover")
    return (
      <Frame label="A person with a magnifying glass looking at a map of nearby matches">
        <Bg tint="#eef2ff" dot="#dfe6ff" />
        <MapCard x={226} y={34} w={150} h={150} />
        <Person x={110} y={214} s={1.1} skin={SKIN.deep} hair="braids" top={C.violet} collar="v" />
        <Magnifier x={206} y={110} s={1} flip />
        <Arm pts={[[154, 154], [160, 176], [168, 152]]} sleeve={C.violet} skin={SKIN.deep} />
      </Frame>
    );
  return (
    <Frame label="Two people chatting safely, with a padlock and tick between them">
      <Bg tint="#fff6e8" dot="#fde7c3" />
      <Person x={100} y={214} s={1.05} skin={SKIN.medium} hair="wrap" wrapColor={C.coral} top={C.blue} collar="crew" />
      <Person x={300} y={214} s={1.05} skin={SKIN.brown} hair="short" top={C.green} collar="shirt" flip />
      <Bubble x={142} y={40} w={84} h={40} tail="left" />
      <Bubble x={190} y={96} w={84} h={40} tail="right" fill={C.sky} />
      <Lock x={200} y={160} s={1.4} />
      <Check x={226} y={150} r={11} />
    </Frame>
  );
}

// ---------- 3. Three ways to match ----------
export type MatchKind = "owner" | "seeker" | "group";

export function MatchArt({ kind }: { kind: MatchKind }) {
  if (kind === "owner")
    return (
      <Frame label="An apartment owner holding a key beside their home">
        <Bg tint="#eaf2ff" dot="#cfe0ff" />
        <House x={300} y={214} s={1.7} wall="#fff" roof={C.blue} />
        <Person x={140} y={214} s={1.15} skin={SKIN.brown} hair="short" top={C.navy} collar="shirt" />
        <Arm pts={[[186, 154], [210, 164], [222, 148]]} sleeve={C.navy} skin={SKIN.brown} />
        <Key x={226} y={140} rot={-35} />
      </Frame>
    );
  if (kind === "seeker")
    return (
      <Frame label="A person with a backpack and suitcase searching for a place on their phone">
        <Bg tint="#eaf8f0" dot="#c9eedb" />
        <Suitcase x={300} y={214} />
        <Pin x={258} y={96} s={1.2} fill={C.coral} />
        <Person x={150} y={214} s={1.15} skin={SKIN.light} hair="bun" top={C.coral} collar="v" />
        <Straps x={150} y={214} s={1.15} />
        <Phone x={214} y={150} rot={12} s={1.05} />
        <Arm pts={[[198, 154], [208, 176], [206, 168]]} sleeve={C.coral} skin={SKIN.light} />
      </Frame>
    );
  return (
    <Frame label="Three friends teaming up to find a home together">
      <Bg tint="#fff6e8" dot="#fde7c3" />
      <House x={200} y={214} s={2.1} wall="#fff" roof="#9ec2ff" />
      <Person x={96} y={214} s={1.0} skin={SKIN.medium} hair="wrap" wrapColor={C.violet} top={C.teal} collar="crew" />
      <Person x={304} y={214} s={1.0} skin={SKIN.deep} hair="afro" top={C.coral} collar="v" flip />
      <Person x={200} y={214} s={1.1} skin={SKIN.brown} hair="short" top={C.blue} collar="shirt" />
      <Arm pts={[[148, 160], [170, 186], [152, 190]]} sleeve={C.teal} skin={SKIN.medium} />
    </Frame>
  );
}

// ---------- 4. Safety by design ----------
export type SafetyKind = "identity" | "media" | "review" | "report";

export function SafetyArt({ kind }: { kind: SafetyKind }) {
  if (kind === "identity")
    return (
      <Frame label="A member showing a government ID card for a check, with a verified shield">
        <Bg tint="#eaf2ff" dot="#cfe0ff" />
        <Shield x={86} y={110} s={1.7} />
        <IdCard x={196} y={122} rot={-4} s={0.95} skin={SKIN.deep} />
        <Person x={300} y={214} s={1.0} skin={SKIN.deep} hair="short" top={C.navy} collar="shirt" flip />
        <Arm pts={[[256, 156], [246, 182], [228, 162]]} sleeve={C.navy} skin={SKIN.deep} />
      </Frame>
    );
  if (kind === "media")
    return (
      <Frame label="An owner photographing a room with a phone so seekers know what to expect">
        <Bg tint="#eaf8f0" dot="#c9eedb" />
        <RoomPicture x={218} y={44} />
        <Person x={120} y={214} s={1.1} skin={SKIN.light} hair="braids" top={C.violet} collar="v" />
        <Phone x={186} y={118} rot={-8} s={1.1} />
        <Arm pts={[[164, 154], [182, 150], [184, 132]]} sleeve={C.violet} skin={SKIN.light} />
        <g stroke={C.blue} strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M214 54 L214 40 L228 40" /><path d="M372 40 L386 40 L386 54" />
          <path d="M214 156 L214 170 L228 170" /><path d="M372 170 L386 170 L386 156" />
        </g>
      </Frame>
    );
  if (kind === "review")
    return (
      <Frame label="A reviewer from the team checking submissions with a clipboard and magnifier">
        <Bg tint="#eef2ff" dot="#dfe6ff" />
        <Person x={130} y={214} s={1.1} skin={SKIN.brown} hair="afro" top={C.blue} collar="blazer" glasses />
        <Clipboard x={226} y={134} rot={6} />
        <Magnifier x={316} y={92} s={1.05} />
        <Check x={316} y={92} r={15} />
        <Arm pts={[[176, 156], [196, 176], [214, 164]]} sleeve={C.blue} skin={SKIN.brown} />
      </Frame>
    );
  return (
    <Frame label="A member flagging a problem and blocking someone, with a shield for safety">
      <Bg tint="#fff1ef" dot="#fbd9d4" />
      <Person x={130} y={214} s={1.1} skin={SKIN.medium} hair="wrap" wrapColor={C.sun} top={C.teal} collar="crew" />
      <Flagpole x={204} y={206} />
      <Block x={308} y={86} s={1.1} />
      <Shield x={324} y={164} s={0.9} fill={C.blue} />
      <Arm pts={[[176, 156], [200, 160], [204, 134]]} sleeve={C.teal} skin={SKIN.medium} />
    </Frame>
  );
}
