import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as Drag } from 'react';
import { useReducedMotion } from '../../core/player';
import { WPM } from '../../core/pace';
import type { Segment, Trip } from '../../core/types';
import { Glossed } from '../Layers';
import { DEPT } from './Hospital';
import type { Ride as Scene } from './rideScene';

/** Long enough to read the plain words after a look at the room. */
const stayMs = (text: string) => Math.max(5500, 2500 + (text.trim().split(/\s+/).length / WPM.plain) * 60_000);

/**
 * The ride through the hospital, over the whole screen: the same trip as on the page, one room at a time. The pictures are
 * decoration; everything they say is in the text.
 */
export default function Ride({ segments, trip, question, who, onClose, onRoom, onChoice }: { segments: Segment[]; trip: Trip; question: string; who: string; onClose: () => void; onRoom: (id: string) => void; onChoice: (id: string) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const still = useReducedMotion();
  const last = trip.stops.length - 1;
  const final = trip.end === 'answer' ? last + 1 : last;
  /** Where the capsule is going, and the stop it has reached. */
  const [to, setTo] = useState(0);
  const [at, setAt] = useState(-1);
  const [playing, setPlaying] = useState(!still);
  const [state, setState] = useState<'loading' | 'on' | 'none'>('loading');
  const there = at === to;
  const done = there && at === final;

  useEffect(() => {
    const d = box.current!;
    if (!d.open) d.showModal();
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = overflow; };
  }, []);

  useEffect(() => {
    let live = true;
    let stop = () => {};
    setState('loading');
    import('./rideScene').then(async ({ createRide }) => {
      if (!live) return;
      const s = createRide(canvas.current!, { rooms: segments.map((x) => x.id), stops: trip.stops.map((x) => x.segment), helper: trip.helper, end: trip.end }, still, setAt);
      const measure = () => {
        const all = box.current!.getBoundingClientRect(), c = card.current!.getBoundingClientRect(), t = top.current!.getBoundingClientRect();
        // the text is at the side on a wide screen and at the bottom on a narrow one
        const side = c.width < all.width * 0.6;
        s.size(all.width, all.height, side ? { x: c.right, y: t.bottom, w: all.width - c.right, h: all.height - t.bottom } : { x: 0, y: t.bottom, w: all.width, h: Math.max(160, c.top - t.bottom) });
      };
      measure();
      const watch = new ResizeObserver(measure);
      watch.observe(box.current!);
      watch.observe(card.current!);
      stop = () => { watch.disconnect(); s.dispose(); scene.current = null; };
      await s.prepare();
      if (!live) return;
      scene.current = s;
      setState('on');
      s.go(0);
    }).catch(() => { if (live) { setState('none'); setAt(0); } });
    return () => { live = false; stop(); };
  }, [segments, trip, still]);

  const go = useCallback((s: number) => {
    setTo(s);
    if (scene.current) scene.current.go(s); else setAt(s);
  }, []);
  useEffect(() => { scene.current?.pause(!playing && !done && !still); }, [playing, done, still, state]);

  // while the ride opens, the first room is already announced
  const stop = at <= last ? trip.stops[Math.max(0, at)] : null;
  const answer = done || at > last;
  const text = answer ? trip.text : stop?.plain ?? '';
  useEffect(() => {
    if (!playing || !there || at < 0 || done) return;
    const t = window.setTimeout(() => go(at + 1), stayMs(text));
    return () => window.clearTimeout(t);
  }, [playing, there, at, done, text, go]);

  /** Choosing a room starts the ride again: the capsule cannot get there while everything stands still. */
  const jump = (s: number) => { if (!still) setPlaying(true); go(s); };
  const room = (s: number) => segments.findIndex((x) => x.id === trip.stops[s > last ? 0 : s].segment);
  const here = room(Math.max(0, at));
  const hand = useRef<{ x: number; y: number } | null>(null);
  const drag = {
    onPointerDown: (e: Drag) => { hand.current = { x: e.clientX, y: e.clientY }; (e.target as HTMLElement).setPointerCapture(e.pointerId); },
    onPointerMove: (e: Drag) => { const h = hand.current; if (!h) return; scene.current?.drag(e.clientX - h.x, e.clientY - h.y); hand.current = { x: e.clientX, y: e.clientY }; },
    onPointerUp: () => { hand.current = null; },
    onPointerCancel: () => { hand.current = null; },
  };

  return (
    <dialog ref={box} className={`ride ${state}`} aria-label="Ride through the hospital" onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && to < final) jump(to + 1);
        if (e.key === 'ArrowLeft' && to > 0) jump(to - 1);
      }}>
      <canvas ref={canvas} aria-hidden="true" {...drag} />
      <div className="ride-top" ref={top}>
        <p><span>{who.charAt(0).toUpperCase() + who.slice(1)} asks</span> <b>{question}</b></p>
        <button className="btn" onClick={() => box.current?.close()}>Close ×</button>
      </div>
      <div className="ride-card" ref={card} style={{ '--dept': DEPT[here] } as CSSProperties}>
        <ol className="ride-stamps" aria-label="Rooms on the way">
          {trip.stops.map((s, i) => {
            const k = room(i);
            const end = i === last && trip.end !== 'answer' && done;
            return (
              <li key={s.segment}>
                <button className={`${i <= at ? 'got' : ''} ${end ? `end-${trip.end === 'refused' ? 'stop' : 'wait'}` : ''}`} style={{ '--dept': DEPT[k] } as CSSProperties} aria-current={i === to ? 'step' : undefined}
                  aria-label={`${segments[k].title}${i <= at ? ', passed' : ''}`} title={segments[k].title} onClick={() => jump(i)}>{k + 1}</button>
              </li>
            );
          })}
        </ol>
        <div className="ride-text" role="status">
          {state === 'loading' ? <p className="ride-wait">Opening the hospital…</p> : (
            <>
              <h2>{answer ? trip.title : <><span className="tn" aria-hidden="true">{here + 1}</span>{segments[here].title}</>}</h2>
              <p>{answer && at <= last ? stop!.plain : text}</p>
              {answer && at <= last && <p><b>{trip.text}</b></p>}
              {answer && trip.source && <p className="small"><b>Source:</b> {trip.source}</p>}
              {state === 'none' && at === 0 && <p className="small">This device can’t show the 3D ride, so here it is in words.</p>}
            </>
          )}
        </div>
        {state !== 'loading' && <div className="ride-tech"><Glossed key={at} text={answer ? trip.technical : stop?.technical ?? ''} lead="Technical" /></div>}
        {done && trip.choices && (
          <div className="presets" role="group" aria-label="What do you need?">
            {trip.choices.map((c) => <button key={c.id} onClick={() => onChoice(c.id)}>{c.label}</button>)}
          </div>
        )}
        <div className="ride-nav">
          <button className="btn" onClick={() => jump(to - 1)} disabled={to === 0 || state === 'loading'}>Back</button>
          {!still && !done && <button className="btn" onClick={() => setPlaying(!playing)} disabled={state === 'loading'}>{playing ? 'Pause' : 'Play'}</button>}
          {done ? <button className="btn" onClick={() => jump(0)}>Ride again</button> : null}
          {done ? <button className="btn primary" onClick={() => onRoom(segments[here].id)}>See this room</button>
            : <button className="btn primary" onClick={() => jump(to + 1)} disabled={to >= final || state === 'loading'}>{there || to >= final ? 'Next room' : 'On the way…'}</button>}
        </div>
      </div>
    </dialog>
  );
}
