import {
  CurvePath, DirectionalLight, Group, HemisphereLight, LineCurve3, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, Path,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, QuadraticBezierCurve3, Scene, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
  WebGLRenderer, type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TripEnd } from '../../core/types';
import { NIGHT, OFF, type Mat } from './kit';
import { glassTube, makeCapsule, shell } from './shell';
import { clamp, ease, verdict, type Act, type News } from './rooms';

/**
 * The hospital in 3D: a building without its front wall, one room per segment, and a pneumatic tube that carries the
 * question from room to room. One unit is one CSS pixel, and the front of the building lies exactly on the page: the
 * camera moves, but whatever is at z = 0 stays under its button. So the buttons and their text are ordinary HTML.
 */
export interface Room { id: string; x: number; y: number; w: number; h: number }
export interface Layout { width: number; height: number; rooms: Room[] }
/** The front of the building at dusk, the same as in the style sheet. */
const FACADE = '#1b4c5b';
const LIFE_FPS = 30;
/** Seconds between two rooms showing what they do, while nobody asks. */
const TURN_S = 3.4;

/** Rooms on the way of the question in order, how many it has reached, and whether the answer goes back to the first. */
export interface Way { stops: string[]; at: number; back: boolean; helper?: string; end: TripEnd }
export interface Hospital {
  layout(l: Layout): void;
  /** Get all materials ready without holding up the page. Nothing is drawn before. */
  prepare(): Promise<void>;
  way(w: Way | null): void;
  /** Where the visitor looks from: -1 to 1 in both directions. */
  look(x: number, y: number): void;
  hover(id: string | null): void;
  /** Everyday life in the rooms: people breathe, blink and work even when nobody asks. Off means that nothing moves by itself. */
  live(on: boolean): void;
  dispose(): void;
}

interface Built {
  id: string;
  group: Group;
  at: Vector3;
  lean: number;
  center: Vector3;
  mats: Mat[];
  /** Where a sign pops up if a question ends here, in pixels of the room. */
  spot: Vector3;
  dim: number;
  dimTo: number;
  /** Seconds since the question arrived; the furniture moves with it. */
  since: number;
  /** It moves by itself, not because of a question or a visitor. */
  own?: boolean;
  act: Act;
  life: (t: number, gaze: number) => void;
}

export function createHospital(canvas: HTMLCanvasElement, still: boolean): Hospital {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  const sharp = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(sharp);
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  // glass and metal need something to reflect: a plain bright studio
  const pm = new PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const env = pm.fromScene(studio, 0.04);
  studio.dispose();
  pm.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.34;
  scene.add(new HemisphereLight('#fff6e8', '#b9c8cc', 0.62));
  const sun = new DirectionalLight('#ffe9c8', 1.7);
  sun.castShadow = true;
  // a little light from both sides, for the side walls
  for (const x of [-1, 1]) { const side = new DirectionalLight('#eaf4ff', 0.55); side.position.set(x, 0.1, 0.25); scene.add(side); }
  scene.add(sun, sun.target);

  let size = { w: 1, h: 1 };
  let rooms: Built[] = [];
  let world = new Group();
  let curve: CurvePath<Vector3> | null = null;
  let stations: number[] = [];
  let capsule: Group | null = null;
  let glow: PointLight | null = null;
  let trail: Mesh[] = [];
  let sign: { o: Mesh; room: Built; since: number } | null = null;
  let where = 0;
  let target = 0;
  let ready = false;
  let gone = false;
  let busyBefore = false;
  /** Milliseconds per picture lately, and how much is left out while things move because the device is too slow. */
  let slow = 0;
  let less = 0;
  let count = 0;
  let current: Way | null = null;
  let reached = -1;
  let show = false;
  let born = 0;
  let intro = still ? 2 : 0;
  let hovered: string | null = null;
  const eye = { x: 0, y: 0, tx: 0, ty: 0 };
  let frame = 0;
  let last = 0;
  /** Everyday life: it runs slower than a question, at most `LIFE_FPS`, and only on a device that is quick enough. */
  let alive = false;
  let clock = 0;
  let quiet = 0;
  let turnOf = 0;
  let tick = 0;
  let later = 0;

  const far = () => Math.max(size.w * 1.15, size.h * 1.15, 700);
  const eyeY = () => -size.h * 0.3;
  /** Every room leans back a little, just enough to be seen from slightly above on every floor of the building. */
  const lean = (top: number, h: number) => (top + h * 0.45 - eyeY()) / far();
  const skew = new Matrix4();
  const place = (r: Built, deep: number) => {
    skew.set(1, 0, 0, r.at.x, 0, 1, -r.lean * deep, r.at.y, 0, 0, deep, 0, 0, 0, 0, 1);
    r.group.matrix.copy(skew);
    r.group.matrixWorldNeedsUpdate = true;
  };

  const free = (o: Object3D) => o.traverse((c) => {
    const m = c as Mesh;
    m.geometry?.dispose();
    const mat = m.material as MeshStandardMaterial | undefined;
    mat?.map?.dispose();
    mat?.dispose?.();
  });

  function build(l: Layout) {
    free(world);
    scene.remove(world);
    world = new Group();
    sign = null;
    rooms = l.rooms.map((r) => room(r));
    rooms.forEach((r) => world.add(r.group));
    facade(l);
    if (rooms.length > 2) tube(l);
    else if (!still) rooms.forEach((r) => { r.since = 0; });
    scene.add(world);
    const reach = Math.max(l.width, l.height) * 0.62;
    sun.position.set(l.width * 0.5 - reach * 0.7, reach * 0.75 - l.height * 0.4, 900);
    sun.target.position.set(l.width / 2, -l.height / 2, -60);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 100, far: 2200 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.002;
    sun.shadow.normalBias = 0.6;
    sun.shadow.radius = 5;
    if (current) way(current, true);
  }

  /** The front with a hole for every room: it hides the tube where that goes through a wall. */
  function facade(l: Layout) {
    const s = new Shape([[0, 0], [l.width, 0], [l.width, -l.height], [0, -l.height]].map(([x, y]) => new Vector3(x, y)) as never);
    for (const r of l.rooms) {
      const p = new Path();
      p.moveTo(r.x, -r.y); p.lineTo(r.x + r.w, -r.y); p.lineTo(r.x + r.w, -r.y - r.h); p.lineTo(r.x, -r.y - r.h); p.closePath();
      s.holes.push(p);
    }
    const m = new Mesh(new ShapeGeometry(s), new MeshBasicMaterial({ color: FACADE, toneMapped: false }));
    world.add(m);
  }

  function room(r: Room): Built {
    const { group: g, mats, act, life, u, d, x } = shell(r);
    g.matrixAutoUpdate = false;
    const l = lean(-r.y, r.h);
    return {
      id: r.id, group: g, at: new Vector3(r.x + r.w / 2, -r.y - r.h, 0), lean: l, life, center: new Vector3(r.x + r.w / 2, -r.y - r.h * 0.2 + l * d * 0.62, -d * 0.62), mats,
      spot: new Vector3(x * u, r.h * 0.72, -d * 0.2), dim: 0, dimTo: 0, since: still ? 99 : -1, act,
    };
  }

  /** The tube: a loop through the rooms of the way, with round corners. */
  function tube(l: Layout) {
    const p = rooms.slice(0, l.rooms.length - 1).map((r) => r.center);
    const u = l.rooms[0].h / 10;
    const R = u * 2.2;
    curve = new CurvePath<Vector3>();
    let from: Vector3 | null = null;
    let first: Vector3 | null = null;
    const n = p.length;
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      const into = b.clone().add(a.clone().sub(b).setLength(R));
      const out = b.clone().add(c.clone().sub(b).setLength(R));
      if (from) curve.add(new LineCurve3(from, into)); else first = into;
      curve.add(new QuadraticBezierCurve3(into, b, out));
      from = out;
    }
    curve.add(new LineCurve3(from!, first!));
    const N = 480;
    const at = curve.getSpacedPoints(N);
    stations = p.map((c, i) => {
      let best = 0;
      at.forEach((q, k) => { if ((i === 0 ? k < N / 2 : true) && q.distanceToSquared(c) < at[best].distanceToSquared(c)) best = k; });
      return best / N;
    });
    // glass: almost nothing in the middle, bright at the edges, and one long shine along the top
    const glass = new Mesh(new TubeGeometry(curve as never, 420, u * 0.74, 20, true), glassTube());
    glass.renderOrder = 2;
    world.add(glass);
    const metal = new MeshStandardMaterial({ color: '#7d959e', metalness: 0.85, roughness: 0.28 });
    const collar = new TorusGeometry(u * 0.79, u * 0.13, 10, 28);
    for (let q = 0; q < 24; q++) {
      const c = new Mesh(collar, metal);
      const t = q / 24;
      c.position.copy(curve.getPointAt(t));
      c.lookAt(c.position.clone().add(curve.getTangentAt(t)));
      world.add(c);
    }
    capsule = makeCapsule(u);
    // the light is always there and only its strength changes: a light that comes and goes makes every material start over
    glow = new PointLight('#ff8a5c', 0, u * 16);
    glow.userData.full = 6500 * (u / 15) ** 2;
    world.add(glow);
    capsule.visible = show;
    world.add(capsule);
    // the streak behind it, as long as it is fast
    trail = Array.from({ length: 14 }, (_, i) => {
      const m = new Mesh(new SphereGeometry(u * 0.46 * (1 - i / 17), 12, 9), new MeshBasicMaterial({ color: '#ff7a55', transparent: true, opacity: 0.34 * (1 - i / 14), depthWrite: false }));
      m.visible = false;
      world.add(m);
      return m;
    });
  }

  /** The sign above the place where the question ended. */
  function ending(w: Way | null) {
    if (sign) { sign.room.group.remove(sign.o); free(sign.o); sign = null; }
    if (!w || w.at < w.stops.length) return;
    const room = rooms.find((r) => r.id === (w.back ? w.stops[0] : w.stops[w.stops.length - 1]));
    if (!room) return;
    const h = room.spot.y * 0.42;
    const o = new Mesh(new PlaneGeometry((h * 192) / 224, h), new MeshBasicMaterial({ map: verdict(w.end), transparent: true, toneMapped: false, depthTest: false }));
    o.position.copy(room.spot);
    o.renderOrder = 5;
    o.scale.setScalar(0.001);
    room.group.add(o);
    sign = { o, room, since: still ? 99 : w.back ? -0.75 : -0.25 };
  }
  /** What a room needs to know about the question. */
  const news = (r: Built): News => {
    if (!current) return {};
    const over = current.at >= current.stops.length;
    return { helper: current.helper, end: over && r.id === current.stops[current.stops.length - 1] ? current.end : undefined };
  };

  function way(w: Way | null, now = still) {
    current = w;
    ending(w);
    if (w) intro = 2;
    if (!w) {
      show = false;
      rooms.forEach((r) => { r.dimTo = 0; });
      return wake();
    }
    const at = Math.min(w.at, w.stops.length);
    if (w.at <= 1 && !now) { where = stations[0] ?? 0; reached = -1; }
    show = true;
    rooms.forEach((r) => {
      const k = w.stops.indexOf(r.id);
      const lit = k >= 0 && k < at;
      if (lit && k > reached) { r.since = now ? 99 : 0; r.own = false; }
      r.dimTo = lit ? 0 : 1;
    });
    reached = at - 1;
    const i = rooms.findIndex((r) => r.id === w.stops[at - 1]);
    target = w.back && w.at >= w.stops.length ? 1 + (stations[0] ?? 0) : stations[i] ?? 0;
    if (now) { where = target; rooms.forEach((r) => { r.dim = r.dimTo; }); }
    wake();
  }

  function draw(t: number) {
    frame = 0;
    // real time, so that a slow device shows fewer pictures and not a slower question
    const dt = Math.min(busyBefore ? 0.25 : alive ? 0.08 : 0.03, (t - last) / 1000 || 0.016);
    if (busyBefore) {
      slow += (dt * 1000 - slow) * 0.3;
      count++;
      if (((count > 8 && slow > 45) || (count > 2 && slow > 110)) && less < 2) { less++; count = 0; slow = 0; }
    }
    busyBefore = true;
    last = t;
    let busy = false;
    const lively = alive && !still && less === 0 && intro >= 2;
    if (lively) {
      clock += dt;
      quiet += dt;
      // the rooms take turns, as long as no question is on show
      if (!current && quiet > TURN_S && rooms.length) { quiet = 0; const r = rooms[turnOf++ % rooms.length]; if (r.since < 0 || r.since >= 4) { r.since = 0; r.own = true; } }
    }
    // the drawing opens up into rooms, one after the other
    if (!born) born = t;
    const age = (t - born) / 1000;
    rooms.forEach((r, i) => {
      const k = still ? 1 : ease(clamp((age - 0.15 - i * 0.09) / 0.8));
      place(r, Math.max(0.002, k));
      if (k < 1) busy = true;
      if (r.since >= 0 && r.since < 4) { r.since += dt; if (!r.own || !lively) busy = true; } else r.own = false;
      r.act(Math.max(0, r.since), news(r));
      // everybody looks a little towards the pointer
      if (!still) r.life(clock, clamp((eye.x + 1) / 2) * 2 - 1);
      if (Math.abs(r.dimTo - r.dim) > 0.004) { r.dim += (r.dimTo - r.dim) * Math.min(1, dt * 7); busy = true; } else r.dim = r.dimTo;
      const soft = hovered && hovered !== r.id ? Math.max(r.dim, 0) : r.dim;
      for (const m of r.mats) {
        if (m.userData.dim) { m.userData.dim.value = soft; continue; }
        if (m.userData.fade) { m.opacity = m.userData.fade * (1 - soft); continue; }
        m.color.copy(m.userData.base).lerp(NIGHT, soft * OFF.tint).multiplyScalar(1 - soft * OFF.loss);
        m.emissiveIntensity = m.userData.glow * (1 - soft * 0.9);
      }
    });
    const before = where;
    // before anyone asks, one capsule goes round once, to show the way
    if (curve && intro < 2) {
      if (age > 1.2) {
        intro = 1;
        show = true;
        where = Math.min(1, (age - 1.2) / 3.6);
        rooms.slice(0, -1).forEach((r, i) => { if (r.since < 0 && where >= stations[i]) r.since = 0; });
        if (where >= 1) { intro = 2; show = false; const q = rooms[rooms.length - 1]; if (q) q.since = 0; }
      }
      busy = true;
    } else if (show && Math.abs(target - where) > 0.0005) {
      where += (target - where) * Math.min(1, dt * 6.5);
      busy = true;
    } else if (show) where = target;
    if (capsule && curve && glow) {
      capsule.visible = show;
      glow.intensity = show ? glow.userData.full : 0;
      const u = ((where % 1) + 1) % 1;
      capsule.position.copy(curve.getPointAt(u));
      glow.position.copy(capsule.position);
      capsule.lookAt(capsule.position.clone().add(curve.getTangentAt(u)));
      const pace = (where - before) / dt;
      trail.forEach((m, i) => {
        m.visible = show && Math.abs(pace) > 0.02;
        if (m.visible) m.position.copy(curve!.getPointAt((((where - Math.sign(pace) * (i + 1) * Math.min(0.007, Math.abs(pace) * 0.022)) % 1) + 1) % 1));
      });
    }
    if (sign) {
      if (sign.since < 1) { sign.since += dt; busy = true; }
      const t = clamp(sign.since / 0.45);
      sign.o.scale.setScalar(Math.max(0.001, t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2));
    }
    for (const a of ['x', 'y'] as const) {
      // with a question on its way the view stays calm, so that every room can be seen whole
      const to = (a === 'x' ? eye.tx : eye.ty) * (current ? 0.3 : 1);
      if (Math.abs(to - eye[a]) > 0.002) { eye[a] += (to - eye[a]) * Math.min(1, dt * 5); busy = true; }
    }
    // an off-centre view: the camera moves sideways while the front of the building stays where it is
    const D = far(), near = 10, k = near / D;
    const cx = size.w / 2 + eye.x * size.w * 0.26, cy = eyeY() - eye.y * size.h * 0.16;
    camera.position.set(cx, cy, D);
    camera.projectionMatrix.makePerspective(-cx * k, (size.w - cx) * k, -cy * k, (-size.h - cy) * k, near, D * 3);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // too slow: fewer pixels while things move, then fewer new shadows; at rest it is always drawn in full
    const ratio = busy && less > 0 ? Math.min(1, sharp) * (less > 1 ? 0.75 : 1) : sharp;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    tick++;
    renderer.shadowMap.autoUpdate = busy ? less < 2 : !lively;
    if (tick % 6 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (busy) return wake();
    busyBefore = false;
    if (lively && !later) later = window.setTimeout(() => { later = 0; if (alive) wake(); }, 1000 / LIFE_FPS - 8);
  }
  // nothing is drawn while nothing moves
  function wake() { if (!frame && ready) frame = requestAnimationFrame(draw); }

  return {
    layout(l) {
      size = { w: l.width, h: l.height };
      renderer.setSize(l.width, l.height, false);
      build(l);
      wake();
    },
    async prepare() {
      await renderer.compileAsync(scene, camera);
      if (gone) return;
      ready = true;
      last = performance.now();
      wake();
    },
    way: (w) => way(w),
    look(x, y) { if (!still) { eye.tx = x; eye.ty = y; wake(); } },
    hover(id) { hovered = id; const r = rooms.find((x) => x.id === id); if (r && !still && (r.since < 0 || r.since > 1.6)) { r.since = 0; r.own = false; wake(); } },
    live(on) { alive = on; quiet = 0; wake(); },
    dispose() { gone = true; ready = false; alive = false; window.clearTimeout(later); cancelAnimationFrame(frame); frame = -1; free(world); env.dispose(); renderer.dispose(); },
  };
}
