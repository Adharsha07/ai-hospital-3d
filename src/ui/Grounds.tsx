/** What the map is drawn on: the hospital's grounds at night, seen from above. Only decoration, in the gaps of the plan. */

const TREES: [x: number, y: number, r: number][] = [
  [1118, 34, 17], [1142, 62, 12], [1316, 36, 16], [1300, 88, 11],
  [322, 612, 17], [352, 640, 12], [512, 612, 14], [534, 642, 18],
  [1112, 706, 16], [1318, 702, 18], [1100, 838, 12], [1322, 846, 16],
  [44, 896, 18], [70, 928, 12], [40, 1000, 15], [500, 1006, 17], [526, 976, 12], [510, 900, 13],
];

function Tree({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="3" cy="5" r={r} fill="#0a2631" opacity="0.45" />
      <circle r={r} fill="#24604f" />
      <circle cx={-r * 0.18} cy={-r * 0.2} r={r * 0.7} fill="#2f7a5f" />
      <circle cx={-r * 0.34} cy={-r * 0.36} r={r * 0.34} fill="#4b9a75" />
    </g>
  );
}

export function Grounds({ w, h }: { w: number; h: number }) {
  return (
    <g className="grounds" aria-hidden="true">
      <defs>
        <pattern id="paving" width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M0 0H36M0 18H36M9 0V18M27 18V36" fill="none" stroke="#fff" strokeOpacity="0.045" strokeWidth="1.5" />
        </pattern>
        <radialGradient id="lamp">
          <stop offset="0" stopColor="#ffdca0" stopOpacity="0.4" />
          <stop offset="1" stopColor="#ffdca0" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* wider than the map, so a window with another shape shows no edge */}
      <rect x={-w} y={-h} width={3 * w} height={3 * h} fill="#17404e" />
      <rect x={-w} y={-h} width={3 * w} height={3 * h} fill="url(#paving)" />

      {/* the helicopter pad */}
      <g transform="translate(1214 60)">
        <circle r="70" fill="url(#lamp)" />
        <circle r="42" fill="#285a69" stroke="#dbe9ea" strokeWidth="3" strokeDasharray="10 6" />
        <path d="M-13 -19V19M13 -19V19M-13 0H13" stroke="#fff" strokeWidth="7" fill="none" />
      </g>

      {/* the courtyard with its fountain */}
      <g transform="translate(1212 770)">
        <circle r="118" fill="url(#lamp)" />
        <circle r="74" fill="#2a6552" />
        <path d="M-74 0H74M0 -74V74" stroke="#7d9a94" strokeWidth="13" />
        <circle r="41" fill="#dfe8e4" />
        <circle r="33" fill="#2f8fa3" />
        <circle r="33" fill="none" stroke="#a9e2ea" strokeWidth="1.5" strokeDasharray="14 9" />
        <path d="M-6 -17H6V-6H17V6H6V17H-6V6H-17V-6H-6Z" fill="#ff5a36" />
      </g>

      {/* the ambulance bay */}
      <g transform="translate(286 962)">
        <circle r="150" fill="url(#lamp)" />
        <rect x="-150" y="-56" width="300" height="112" rx="16" fill="#0e2f3b" />
        <path d="M-75 -56V56M0 -56V56M75 -56V56" stroke="#dbe9ea" strokeOpacity="0.55" strokeWidth="3" />
        {[-37.5, 112.5].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <rect x="-23" y="-42" width="52" height="92" rx="9" fill="#061c25" opacity="0.6" />
            <rect x="-26" y="-46" width="52" height="92" rx="9" fill="#f7fafa" />
            <path d="M-21 -26Q0 -36 21 -26L18 -14H-18Z" fill="#2b6273" />
            <path d="M-26 0H-20V40H-26ZM20 0H26V40H20Z" fill="#ff5a36" />
            <rect x="-14" y="-10" width="12" height="5" rx="2" fill="#5fd0ff" /><rect x="2" y="-10" width="12" height="5" rx="2" fill="#ff5a36" />
            <path d="M-4 4H4V12H12V20H4V28H-4V20H-12V12H-4Z" fill="#ff5a36" />
          </g>
        ))}
      </g>

      {TREES.map(([x, y, r]) => <Tree key={`${x}-${y}`} x={x} y={y} r={r} />)}
    </g>
  );
}

interface Look { skin: string; hair: string; top: string; collar: string; long?: boolean; bun?: boolean }

/** The people who ask, as they look in the rooms on the first page. */
const PEOPLE: Record<string, Look> = {
  doctors: { skin: '#8a5636', hair: '#2a1a14', top: '#ffffff', collar: '#9cc3ea' },
  nurses: { skin: '#f3c7a3', hair: '#a8481f', top: '#138a90', collar: '#0c6a70', bun: true },
  analysts: { skin: '#c98d62', hair: '#1f1512', top: '#f0a92a', collar: '#d08c12', long: true },
  managers: { skin: '#eebd98', hair: '#a9b2b6', top: '#3d5a8c', collar: '#ffffff' },
};

export const hasPortrait = (id: string) => id in PEOPLE;

/** A head and shoulders in a round frame, 20 units in radius. */
export function Portrait({ id }: { id: string }) {
  const p = PEOPLE[id];
  return (
    <g className="portrait" aria-hidden="true">
      <circle r="20" fill="#cfe4ea" />
      {p.long && <path d="M-10 -5A10 11 0 0 1 10 -5V8H-10Z" fill={p.hair} />}
      {p.bun && <circle cy="-15" r="4.4" fill={p.hair} />}
      <path d="M-15 13.2A20 20 0 0 0 15 13.2Q12 5.5 0 5.5Q-12 5.5 -15 13.2Z" fill={p.top} />
      <path d="M-4.5 5.8H4.5L0 12.5Z" fill={p.collar} />
      <circle cy="-3" r="8.6" fill={p.skin} />
      <path d="M-9 -3.4A9 9.4 0 0 1 9 -3.4Q5 -8 0 -7.6Q-5 -8 -9 -3.4Z" fill={p.hair} />
      <circle cx="-3.1" cy="-2.2" r="1.1" fill="#1a2a30" /><circle cx="3.1" cy="-2.2" r="1.1" fill="#1a2a30" />
      <path d="M-2.6 1.4Q0 3.6 2.6 1.4" fill="none" stroke="#1a2a30" strokeWidth="1.1" strokeLinecap="round" />
    </g>
  );
}
