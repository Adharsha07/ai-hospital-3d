import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Segment } from '../../core/types';
import { useReducedMotion } from '../../core/player';
import type { Hospital as Scene, Way } from './scene';

/** Colours of the departments, also used for the signs. */
export const DEPT = ['#2f6cc4', '#8b4a92', '#0e8580', '#8a5c00', '#2f7f52', '#b8432a', '#5a6c7c'];

/** Whether the visitor has stopped the everyday life in the rooms. Kept until the page is closed. */
let wasCalm = false;

/** Which side of the building the visitor stands on: the pointer on a computer, the scroll position on a phone. */
function follow(el: HTMLElement, look: (x: number, y: number) => void) {
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    look(Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)));
  };
  const scroll = () => {
    if (window.matchMedia('(hover: hover)').matches) return;
    const r = el.getBoundingClientRect();
    const y = Math.max(-1, Math.min(1, (window.innerHeight / 2 - (r.top + r.height / 2)) / window.innerHeight));
    look(y * 0.7, y);
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('scroll', scroll, { passive: true });
  return () => { window.removeEventListener('pointermove', move); window.removeEventListener('scroll', scroll); };
}

/**
 * The building: rooms are ordinary buttons in a grid (`children`), and the 3D picture is drawn behind them, measured
 * from where they are. Until it has loaded, or without 3D, the same building is shown flat.
 */
export function Hospital({ segments, way, zoom, rest, children }: { segments: Segment[]; way: Way | null; zoom: string | null; rest?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const latest = useRef(way);
  latest.current = way;
  const still = useReducedMotion();
  const [on, setOn] = useState(false);
  const [origin, setOrigin] = useState('50% 50%');
  const [calm, setCalm] = useState(wasCalm);
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    const el = box.current!;
    let live = true;
    let stop = () => {};
    import('./scene').then(({ createHospital }) => {
      if (!live) return;
      const s = createHospital(canvas.current!, still);
      let known = '';
      const measure = () => {
        const at = el.getBoundingClientRect();
        const k = el.offsetWidth / at.width || 1;
        const rooms = [...el.querySelectorAll<HTMLElement>('.room')].map((r) => {
          const a = r.getBoundingClientRect();
          const sign = r.querySelector<HTMLElement>('.sign')?.offsetHeight ?? 0;
          return { id: r.dataset.room!, x: (a.left - at.left) * k, y: (a.top - at.top) * k, w: a.width * k, h: a.height * k - sign };
        });
        const l = { width: el.offsetWidth, height: el.offsetHeight, rooms };
        // building takes a moment, so only when a size really changed
        const now = JSON.stringify(l, (_, v) => (typeof v === 'number' ? Math.round(v) : v));
        if (now === known) return;
        known = now;
        performance.mark('hospital');
        s.layout(l);
        performance.measure('hospital-build', 'hospital');
      };
      measure();
      s.way(latest.current);
      scene.current = s;
      const watch = new ResizeObserver(measure);
      watch.observe(el);
      const unfollow = follow(el, s.look);
      stop = () => { watch.disconnect(); unfollow(); s.dispose(); scene.current = null; };
      return s.prepare().then(() => { if (live) setOn(true); });
    }).catch(() => { /* no 3D on this device: the flat building stays */ });
    return () => { live = false; stop(); };
  }, [still]);

  const key = way ? `${way.stops.join()}|${way.at}|${way.back}|${way.helper}` : '';
  useEffect(() => { scene.current?.way(latest.current); }, [key]);

  useLayoutEffect(() => {
    const r = zoom && box.current?.querySelector<HTMLElement>(`[data-room="${zoom}"]`);
    if (r) setOrigin(`${r.offsetLeft + r.offsetWidth / 2}px ${r.offsetTop + r.offsetHeight / 2}px`);
  }, [zoom]);

  // life in the rooms costs power, so only while somebody can see it
  useEffect(() => {
    let near = true;
    const check = () => setSeen(near && !document.hidden);
    const watch = new IntersectionObserver(([e]) => { near = e.isIntersecting; check(); });
    watch.observe(box.current!);
    document.addEventListener('visibilitychange', check);
    return () => { watch.disconnect(); document.removeEventListener('visibilitychange', check); };
  }, []);
  useEffect(() => { scene.current?.live(on && seen && !calm && !rest); }, [on, seen, calm, rest, still]);

  const enter = (e: { target: EventTarget }) => scene.current?.hover((e.target as HTMLElement).closest<HTMLElement>('.room')?.dataset.room ?? null);
  return (
    <div className={`hosp ${on ? 'is-3d' : ''} ${zoom ? 'zoom' : ''} ${calm ? 'is-calm' : ''}`} ref={box} style={{ transformOrigin: origin } as CSSProperties} role={segments.length > 1 ? 'group' : 'presentation'} aria-label={segments.length > 1 ? `The whole system as a hospital with ${segments.length} rooms` : undefined}
      onPointerOver={enter} onFocus={enter}>
      {segments.length > 1 && <Roof />}
      <canvas ref={canvas} aria-hidden="true" />
      {children}
      {on && !still && segments.length > 1 && (
        <button className="btn small calm" onClick={() => { wasCalm = !calm; setCalm(!calm); }}>{calm ? 'Start motion' : 'Stop motion'}</button>
      )}
    </div>
  );
}

/** What stands on top of the building: the lit sign, the machines and a mast. */
function Roof() {
  return (
    <svg className="roof" viewBox="0 0 900 58" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <g fill="#2b6474">
        <path d="M60 58V34h74v24zM146 58V42h40v16zM716 58V38h96v20zM640 58V46h50v12z" />
        <path d="M838 58V24h3v34z" />
      </g>
      <g stroke="#184351" strokeWidth="3"><path d="M70 41h54M70 47h54M728 46h72M728 52h72" /></g>
      <circle className="beacon" cx="839.5" cy="22" r="4" fill="#ff5a36" />
      <path d="M426 58V46M474 58V46" stroke="#2b6474" strokeWidth="5" />
      <circle className="halo" cx="450" cy="26" r="26" />
      <rect x="427" y="3" width="46" height="46" rx="11" fill="#ff5a36" />
      <path d="M444.5 12h11v8.5h8.5v11h-8.5V40h-11v-8.5H436v-11h8.5z" fill="#fff" />
    </svg>
  );
}

/** One room by itself, at the top of the page about its segment. Decoration: the text next to it says the same. */
export function RoomView({ segment, n }: { segment: Segment; n: number }) {
  return (
    <div className="room-view" aria-hidden="true">
      <Hospital key={segment.id} segments={[segment]} way={null} zoom={null}>
        <div className="room" data-room={segment.id} style={{ '--dept': DEPT[n] } as CSSProperties} />
      </Hospital>
    </div>
  );
}
