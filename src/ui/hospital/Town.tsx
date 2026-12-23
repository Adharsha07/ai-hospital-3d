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
    <svg className="town" viewBox="0 0 1600 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {HOUSES.map((r, i) => <g key={i}><path d={r.walls} fill={i ? '#0a2631' : '#123c4a'} /><path d={r.lights} fill="#ffcf8a" opacity={i ? 0.75 : 0.42} /></g>)}
    </svg>
  );
}
