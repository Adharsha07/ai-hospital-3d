import { useCallback, useEffect, useRef, useState } from 'react';
import type { Architecture } from './core/types';
import { loadArchitecture, REGISTRY } from './architectures';
import Explorer from './ui/Explorer';
import QuizView from './ui/Quiz';
import { SegmentTour, StartHere } from './ui/Segments';
import StagesView, { type StagePos } from './ui/StagesView';

/** The site this one grew out of: this system and three others, as flat maps. */
const EXPLORER = 'https://adharsha07.github.io/Adharsha07/';
const AUTHOR = 'https://github.com/Adharsha07';

/**
 * Everything has an address:
 *   #/<architecture>                              its first screen (Start here when it has segments)
 *   #/<architecture>/<walkthrough>/<step>         a walkthrough, open at a step
 *   #/<architecture>/box/<component>              the map with one component open
 *   #/<architecture>/start                        the overview in numbered segments
 *   #/<architecture>/tour/<segment>               one segment at a time
 *   #/<architecture>/stages/<path>/<stage>/<box>  the simplified stages
 *   #/<architecture>/quiz/<segment | order>       the quiz: how you did, or one quick check
 */
function parseHash() {
  const [a, view, x, y, z] = window.location.hash.replace(/^#\/?/, '').split('/');
  return { arch: REGISTRY.some((r) => r.id === a) ? a : REGISTRY[0].id, view: view || '', pos: { path: x || '', stage: y || '', step: z || '' } };
}

/** Change the address without adding to the history. Safari allows only so many changes per minute, so a refusal is ignored. */
function replaceHash(hash: string) {
  try {
    window.history.replaceState(null, '', hash);
  } catch {
    /* the address stays one step behind; nothing else depends on it */
  }
}

export default function App() {
  const [at, setAt] = useState(() => ({ ...parseHash(), visit: 0 }));
  const [arch, setArch] = useState<Architecture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { arch: archId, view, pos } = at;

  useEffect(() => {
    let live = true;
    setArch(null);
    setError(null);
    loadArchitecture(archId)
      .then((a) => live && setArch(a))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [archId]);

  useEffect(() => {
    const on = () => setAt((was) => ({ ...parseHash(), visit: was.visit + 1 }));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const movePos = useCallback((p: StagePos) => {
    setAt((was) => ({ ...was, pos: p }));
    replaceHash(`#/${archId}/stages/${p.path}/${p.stage}/${p.step}`);
  }, [archId]);

  const go = useCallback((to: string) => {
    window.location.hash = `/${archId}/${to}`;
    window.scrollTo({ top: 0 });
  }, [archId]);

  const ready = arch?.id === archId ? arch : null;
  const scenarioId = ready?.scenarios.some((s) => s.id === view) ? view : ready?.defaultScenario ?? '';
  const onScenario = useCallback((id: string) => {
    setAt((was) => ({ ...was, view: id, pos: { path: '', stage: '', step: '' } }));
    replaceHash(`#/${archId}/${id}`);
  }, [archId]);
  const onStep = useCallback((i: number) => {
    // the overview keeps whatever address opened it
    if (i >= 0 || /\/\d+$/.test(window.location.hash)) replaceHash(`#/${archId}/${scenarioId}${i >= 0 ? `/${i + 1}` : ''}`);
  }, [archId, scenarioId]);

  let page = null;
  if (ready?.segments && (view === 'start' || view === '')) page = <StartHere arch={ready} segments={ready.segments} go={go} />;
  else if (ready?.segments && view === 'tour') page = <SegmentTour arch={ready} segments={ready.segments} id={pos.path} go={go} />;
  else if (ready?.segments && ready.quiz && view === 'quiz') page = <QuizView arch={ready} quiz={ready.quiz} segments={ready.segments} part={pos.path} go={go} />;
  else if (ready?.pipelines?.length && view === 'stages') page = <StagesView key={`${ready.id}-stages`} arch={ready} paths={ready.pipelines} pos={pos} onPos={movePos} go={go} />;
  else if (ready) {
    const step = view === scenarioId ? Number(pos.path) : 0;
    page = (
      <Explorer key={`${ready.id}-${at.visit}`} arch={ready} scenarioId={scenarioId} start={Number.isInteger(step) ? step - 1 : -1}
        box={view === 'box' && ready.nodes.some((n) => n.id === pos.path) ? pos.path : null} onScenario={onScenario} onStep={onStep} go={go} />
    );
  }

  return (
    <div className="app">
      <Header arch={ready} />
      {error && <main className="loading" role="alert">Could not load this architecture: {error}</main>}
      {!ready && !error && <main className="loading" aria-busy="true">Loading architecture…</main>}
      {page}
      <footer className="foot">
        <p>All data is fictional and every run is simulated in your browser. No API keys, no network calls, no model is contacted.</p>
        <p>Built by <a href={AUTHOR}>Adharsha Velen</a>. <a href={EXPLORER}>More AI systems, explained the same way</a>.</p>
      </footer>
    </div>
  );
}

function Header({ arch }: { arch: Architecture | null }) {
  const dlg = useRef<HTMLDialogElement>(null);
  return (
    <header className="top">
      <div className="brand">
        <svg width="36" height="36" viewBox="0 0 64 64" aria-hidden="true"><path d="M10 54 V30 A18 18 0 0 1 28 12 H56" fill="none" stroke="#7fc4cf" strokeWidth="17" strokeLinecap="round" opacity="0.55" /><path d="M33 12 H47" stroke="#ff5a36" strokeWidth="11" strokeLinecap="round" /><path d="M40 6.5 V17.5" stroke="#fff" strokeWidth="4" /></svg>
        <div>
          <h1>Inside an AI Hospital</h1>
          <p>How an AI system works, room by room</p>
        </div>
      </div>
      <nav className="arch-tabs" aria-label="Site">
        <a className="tab" href={EXPLORER}><b>More AI systems</b> <span>AI Architecture Explorer</span></a>
        <button className="tab about" onClick={() => dlg.current?.showModal()} disabled={!arch}><b>About</b> <span>What is real here</span></button>
      </nav>
      <dialog ref={dlg} className="about-dlg" aria-labelledby="about-title" onClick={(e) => e.target === dlg.current && dlg.current?.close()}>
        <form method="dialog">
          {/* the first button gets the focus, so the window opens at the top instead of at the last line */}
          <div className="about-head"><h2 id="about-title">What is real here, and what is made up?</h2><button className="btn small">Close ×</button></div>
          <div className="layers">
            <section className="layer layer-plain">
              <h3>In plain words</h3>
              <p>This is a place to learn, not a real service. The people, the companies and the questions are made up. No AI service is contacted: what “the AI” writes was prepared in advance. The searches, sums and scores are real, and your browser works them out. Your quiz results stay on this device.</p>
            </section>
          </div>
          <h3>Technical: {arch?.title}</h3>
          <p><b>Setting:</b> {arch?.setting}</p>
          <p><b>Technologies shown:</b> {arch?.stack.join(', ')}</p>
          <ul>{arch?.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          <p className="muted small">Payload tags: <b>computed</b> values are calculated live from the demo data; <b>simulated</b> values stand in for a model or service; <b>illustrative</b> values are simplified for teaching; <b>synthetic</b> data is fictional.</p>
          <button className="btn primary">Close</button>
        </form>
      </dialog>
    </header>
  );
}
