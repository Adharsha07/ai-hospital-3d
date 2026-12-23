import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Architecture, Ask, Segment, Trip, TripEnd } from '../core/types';
import { useMedia, useReducedMotion } from '../core/player';
import { Both } from './Controls';
import { DEPT, Hospital } from './hospital/Hospital';
import { Town } from './hospital/Town';
import { Glossed } from './Layers';
import type { Go } from './ViewSwitch';

interface Asked {
  text: string;
  role: string;
  choice?: string;
}
const Ride = lazy(() => import('./hospital/Ride'));

/** The last question per architecture, so that coming back from a segment shows it again. Kept until the page is closed. */
const LAST = new Map<string, Asked>();
/** How long a question lights up each part of the picture. */
const HOP_MS = 640;

const TONE: Record<TripEnd, { sign: string; tone: string }> = {
  answer: { sign: '✓', tone: 'ok' },
  person: { sign: '🙋', tone: 'wait' },
  asks: { sign: '?', tone: 'wait' },
  unknown: { sign: '–', tone: 'wait' },
  refused: { sign: '✕', tone: 'stop' },
};

/** How long the camera moves into a room before its page opens. */
const ENTER_MS = 420;

/** The whole system in one picture: a room per segment, in the order a question meets them. `at` rooms are lit so far. */
function Picture({ segments, trip, at, rest, go }: { segments: Segment[]; trip: Trip | null; at: number; rest: boolean; go: Go }) {
  const reduced = useReducedMotion();
  const [into, setInto] = useState<string | null>(null);
  useEffect(() => {
    if (!into) return;
    const t = window.setTimeout(() => go(`tour/${into}`), reduced ? 0 : ENTER_MS);
    return () => window.clearTimeout(t);
  }, [into, reduced, go]);
  const arrived = !!trip && at >= trip.stops.length;
  const way = trip ? { stops: trip.stops.map((s) => s.segment), at, back: trip.end === 'answer', end: trip.end, helper: trip.helper } : null;
  return (
    <Hospital segments={segments} way={way} zoom={reduced ? null : into} rest={rest}>
      {segments.map((s, i) => {
        const k = trip ? trip.stops.findIndex((x) => x.segment === s.id) : -1;
        const lit = k >= 0 && k < at;
        const stop = arrived && trip.end !== 'answer' && k === trip.stops.length - 1;
        const state = !trip ? '' : stop ? `lit end-${TONE[trip.end].tone}` : lit ? `lit ${k === at - 1 && !arrived ? 'now' : ''}` : 'rest';
        return (
          <button key={s.id} className={`room ${s.offline ? 'offline' : ''} ${state}`} data-room={s.id} style={{ '--dept': DEPT[i] } as CSSProperties} onClick={() => setInto(s.id)}>
            <span className="sign">
              <span className="tn" aria-hidden="true">{stop ? TONE[trip.end].sign : i + 1}</span>
              <b><span className="sr-only">Room {i + 1}: </span>{s.title}</b>
              <span className="does">{s.tile.plain}</span>
              <small>{s.tile.tech}</small>
              {arrived && lit && <span className="sr-only">{stop ? 'Your question ends here.' : 'Your question passed here.'}</span>}
            </span>
          </button>
        );
      })}
    </Hospital>
  );
}

/** The first thing on the first page: ask a question, and see its way light up in the picture of the whole system. */
export function AskPicture({ arch, segments, ask, go }: { arch: Architecture; segments: Segment[]; ask: Ask; go: Go }) {
  const before = LAST.get(arch.id);
  const [asked, setAsked] = useState<Asked | null>(before ?? null);
  const [text, setText] = useState(before?.text ?? '');
  const [role, setRole] = useState(before?.role ?? ask.examples[0].role);
  const trip = useMemo(() => (asked ? ask.run(asked.text, asked.role, asked.choice) : null), [ask, asked]);
  const [at, setAt] = useState(trip ? trip.stops.length : 0);
  const [riding, setRiding] = useState(false);
  const reduced = useReducedMotion();
  const narrow = useMedia('(max-width: 999px)');
  const chips = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const arrived = !!trip && at >= trip.stops.length;

  useEffect(() => {
    if (!trip || at >= trip.stops.length) return;
    const t = window.setTimeout(() => setAt(at + 1), HOP_MS);
    return () => window.clearTimeout(t);
  }, [trip, at]);

  const send = (q: Asked, from = 1) => {
    LAST.set(arch.id, q);
    setAsked(q);
    setText(q.text);
    setRole(q.role);
    setAt(reduced ? 99 : from);
    field.current?.blur(); // closes the keyboard of a phone, which would cover the picture
    // the questions to try, the picture and the answer fit on one screen of a phone
    if (narrow) window.requestAnimationFrame(() => chips.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }));
  };
  const first = ask.examples[0];
  const typed = (): Asked => (text.trim() ? { text: text.trim(), role } : { text: first.text, role: first.role });
  /** The same question, seen from inside the tube. The page shows its answer already when the visitor comes back. */
  const ride = () => {
    const q = asked && asked.text === text.trim() && asked.role === role ? asked : typed();
    LAST.set(arch.id, q);
    setAsked(q); setText(q.text); setRole(q.role); setAt(99);
    setRiding(true);
  };
  const now = trip && !arrived ? segments.find((s) => s.id === trip.stops[at - 1].segment) : null;

  return (
    <section className="ask" aria-label="Ask a question and see where it goes">
      <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send(typed()); }}>
        <p className="ask-as">
          <label htmlFor={`${id}q`}><b>Ask it something</b></label> as{' '}
          <select value={role} aria-label="Who is asking" onChange={(e) => (asked && asked.text === text.trim() ? send({ ...asked, role: e.target.value, choice: undefined }) : setRole(e.target.value))}>
            {ask.roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </p>
        <div className="ask-row">
          <input id={`${id}q`} ref={field} type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a question, or pick one" maxLength={160} autoComplete="off" enterKeyHint="send" />
          <button className="btn primary">Ask</button>
        </div>
        <div className="presets" ref={chips} role="group" aria-label="Questions to try">
          {ask.examples.map((x) => {
            const on = asked?.text === x.text && asked.role === x.role;
            return <button key={x.label} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => send({ text: x.text, role: x.role })}>{x.label}</button>;
          })}
        </div>
        <button type="button" className="btn ride-go" onClick={ride}><span aria-hidden="true" className="ride-pill" /><b>Ride along in 3D</b> <span>from inside the tube</span></button>
      </form>
      {riding && trip && asked && (
        <Suspense fallback={null}>
          <Ride key={asked.choice ?? ''} segments={segments} trip={trip} question={asked.text} who={ask.roles.find((r) => r.id === asked.role)?.label ?? ''} onClose={() => setRiding(false)} onRoom={(id) => go(`tour/${id}`)}
            onChoice={(choice) => { const q = { ...asked, choice }; LAST.set(arch.id, q); setAsked(q); }} />
        </Suspense>
      )}

      <div className="dusk" aria-hidden="true"><Town /></div>
      <Picture segments={segments} trip={trip} at={at} rest={riding} go={go} />

      <div className={`ask-out ${trip ? 'on-paper' : ''}`}>
        <div role="status" className={`ask-end ${arrived ? TONE[trip.end].tone : ''}`}>
          {trip && arrived && (
            <>
              <h3><span aria-hidden="true">{TONE[trip.end].sign} </span>{trip.title}</h3>
              <p className="ans">{trip.text}</p>
              {trip.lines && <ul>{trip.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
              {trip.source && <p className="small"><b>Source:</b> {trip.source}</p>}
            </>
          )}
          {now && <p className="on-way"><b>On its way…</b> now at {segments.indexOf(now) + 1}, {now.title}</p>}
        </div>
        {trip && arrived && trip.choices && asked && (
          <div className="presets choices" role="group" aria-label="What do you need?">
            {trip.choices.map((c) => <button key={c.id} onClick={() => send({ ...asked, choice: c.id }, trip.stops.length)}>{c.label}</button>)}
          </div>
        )}
        {trip && arrived && <div className="ask-tech"><Glossed key={trip.technical} text={trip.technical} lead="Technical" /></div>}
        {!trip && (
          <>
            <p className="ask-tip">This hospital is the whole system: each room is one part of it. Ask something and follow the red capsule, or tap a room to look inside.</p>
            <Both plain={arch.plain ?? arch.summary} tech={ask.technical} under={2} />
          </>
        )}
      </div>
      {trip && arrived && (
        <div className="ask-way">
          <h3 className="k">What happened on the way</h3>
          <ol className="stops">
            {trip.stops.map((s, i) => {
              const seg = segments.find((x) => x.id === s.segment)!;
              const end = i === trip.stops.length - 1 && trip.end !== 'answer';
              return (
                <li key={s.segment} className={end ? `end-${TONE[trip.end].tone}` : ''}>
                  <span className="n" aria-hidden="true">{segments.indexOf(seg) + 1}</span>
                  <div>
                    <button className="link" onClick={() => go(`tour/${seg.id}`)}>{seg.title}</button>
                    <p>{s.plain}</p>
                    <div className="stop-tech"><Glossed key={s.technical} text={s.technical} lead="Technical" /></div>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="small muted">Your browser worked this out with made-up hospital data. Nothing you type is sent anywhere.</p>
        </div>
      )}
    </section>
  );
}
