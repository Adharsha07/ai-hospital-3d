/** The town behind the hospital: two rows of houses with some lights on. The same every time. */
const HOUSES = [0, 1].map((row) => {
  let x = -10, walls = '', lights = '';
  for (let i = 0; x < 1600; i++) {
    const w = 46 + ((i * 37 + row * 13) % 5) * 13, h = (row ? 40 : 84) + ((i * 53 + row * 29) % 7) * (row ? 11 : 17), top = 220 - h;
    walls += `M${x} 220V${top}h${w}V220z`;
    for (let q = 0; q < Math.floor(w / 15) - 1; q++) for (let r = 0; r < Math.floor(h / 19) - 1; r++) if ((i * 3 + q * 5 + r * 7 + row) % 5 < 2) lights += `M${x + 11 + q * 15} ${top + 11 + r * 19}h6v8h-6z`;
    x += w + ((i * 17) % 4) * 6;
  }
  return { walls, lights };
});
export function Town() {
  return (
    <>
      <i className="stars" /><i className="stars late" /><i className="moon" />
      <svg className="town" viewBox="0 0 1600 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {HOUSES.map((r, i) => <g key={i}><path d={r.walls} fill={i ? '#0a2631' : '#123c4a'} /><path d={r.lights} fill="#ffcf8a" opacity={i ? 0.75 : 0.42} /></g>)}
      </svg>
      <svg className="ambulance" viewBox="0 0 64 34" aria-hidden="true">
        <path d="M2 27V7a4 4 0 0 1 4-4h34v24zM41 9h9l10 9v9H41z" fill="#fff" /><path d="M44 12h5l6 6H44z" fill="#1c5667" /><path d="M2 18h38v3H2z" fill="#ff5a36" />
        <path d="M17 6h5v4h4v5h-4v4h-5v-4h-4v-5h4z" fill="#ff5a36" /><rect className="siren" x="33" y="0" width="7" height="3" rx="1" fill="#5fd0ff" />
        <path d="M60 22l4 1v3h-4z" fill="#ffe2ae" /><g fill="#0a1f28" stroke="#b9d0d4" strokeWidth="2"><circle cx="13" cy="28" r="4.5" /><circle cx="50" cy="28" r="4.5" /></g>
      </svg>
    </>
  );
}
