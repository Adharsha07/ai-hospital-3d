import {
  BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CurvePath, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight,
  LineCurve3, Matrix4, Mesh, MeshLambertMaterial, PCFShadowMap, Path, PerspectiveCamera, PlaneGeometry, PointLight, QuadraticBezierCurve3, Scene, Shape, ShapeGeometry,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Object3D,
} from 'three';

/**
 * The hospital in 3D: a building without its front wall, one room per segment, and a pneumatic tube that carries the
 * question from room to room. One unit is one CSS pixel, and the front of the building lies exactly on the page: the
 * camera moves, but whatever is at z = 0 stays under its button. So the buttons and their text are ordinary HTML.
 */
export interface Room { id: string; x: number; y: number; w: number; h: number }
export interface Layout { width: number; height: number; rooms: Room[] }
/** Rooms on the way of the question in order, how many it has reached, and whether the answer goes back to the first. */
export interface Way { stops: string[]; at: number; back: boolean }
export interface Hospital {
  layout(l: Layout): void;
  way(w: Way | null): void;
  /** Where the visitor looks from: -1 to 1 in both directions. */
  look(x: number, y: number): void;
  hover(id: string | null): void;
  dispose(): void;
}

export const ROOM_COLORS: Record<string, string> = {
  people: '#2f6cc4', door: '#8b4a92', router: '#0e8580', work: '#c98a12', data: '#2f7f52', safety: '#d5573b', quality: '#5a6c7c',
};
const GREY = new Color('#aebcc0');
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

interface Built {
  id: string;
  group: Group;
  at: Vector3;
  lean: number;
  center: Vector3;
  mats: { m: MeshLambertMaterial; base: Color }[];
  dim: number;
  dimTo: number;
  /** Seconds since the question arrived; the furniture moves with it. */
  since: number;
  act: (s: number) => void;
}

export function createHospital(canvas: HTMLCanvasElement, still: boolean): Hospital {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  scene.add(new HemisphereLight('#ffffff', '#b9c9c8', 2.1));
  const sun = new DirectionalLight('#fff6e6', 1.7);
  sun.castShadow = true;
  scene.add(sun, sun.target);

  let size = { w: 1, h: 1 };
  let rooms: Built[] = [];
  let world = new Group();
  let curve: CurvePath<Vector3> | null = null;
  let stations: number[] = [];
  let capsule: Group | null = null;
  let where = 0;
  let target = 0;
  let speed = 0;
  let current: Way | null = null;
  let reached = -1;
  let show = false;
  let born = 0;
  let intro = still ? 2 : 0;
  let hovered: string | null = null;
  const eye = { x: 0, y: 0, tx: 0, ty: 0 };
  let frame = 0;
  let last = 0;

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
    (m.material as MeshLambertMaterial | undefined)?.dispose?.();
  });

  function build(l: Layout) {
    free(world);
    scene.remove(world);
    world = new Group();
    rooms = l.rooms.map((r) => room(r));
    rooms.forEach((r) => world.add(r.group));
    facade(l);
    if (rooms.length > 2) tube(l);
    else if (!still) rooms.forEach((r) => { r.since = 0; });
    scene.add(world);
    const reach = Math.max(l.width, l.height) * 0.62;
    sun.position.set(l.width * 0.2, l.height * 0.35, 900);
    sun.target.position.set(l.width / 2, -l.height / 2, -60);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 100, far: 2200 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.002;
    sun.shadow.normalBias = 0.6;
    sun.shadow.radius = 3;
    if (current) way(current, true);
  }

  /** The white front with a hole for every room: it hides the tube where that goes through a wall. */
  function facade(l: Layout) {
    const s = new Shape([[0, 0], [l.width, 0], [l.width, -l.height], [0, -l.height]].map(([x, y]) => new Vector3(x, y)) as never);
    for (const r of l.rooms) {
      const p = new Path();
      p.moveTo(r.x, -r.y); p.lineTo(r.x + r.w, -r.y); p.lineTo(r.x + r.w, -r.y - r.h); p.lineTo(r.x, -r.y - r.h); p.closePath();
      s.holes.push(p);
    }
    const m = new Mesh(new ShapeGeometry(s), new MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25 }));
    world.add(m);
  }

  function room(r: Room): Built {
    const g = new Group();
    const wide = r.w > r.h * 4;
    const d = wide ? r.h * 1.1 : Math.min(r.h * 1.05, r.w * 0.8);
    g.matrixAutoUpdate = false;
    const mats: Built['mats'] = [];
    const mat = (color: string, more: object = {}) => {
      const m = new MeshLambertMaterial({ color, ...more });
      mats.push({ m, base: new Color(color) });
      return m;
    };
    const add = (geo: BufferGeometry, m: MeshLambertMaterial, x: number, y: number, z: number, parent: Object3D = g) => {
      const o = new Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      parent.add(o);
      return o;
    };
    const flat = (w: number, h: number, m: MeshLambertMaterial, x: number, y: number, z: number, rx = 0, ry = 0) => {
      const o = add(new PlaneGeometry(w, h), m, x, y, z);
      o.rotation.set(rx, ry, 0);
      o.castShadow = false;
    };
    const color = ROOM_COLORS[r.id] ?? '#5a6c7c';
    // hospital corridors are painted in two halves: the colour of the department below, white above
    const low = r.h * 0.36;
    const wall = mat('#f3f8f7'), paint = mat(color), floor = mat('#d5e0df'), ceil = mat('#e4ecec');
    for (const [h, y, m] of [[low, low / 2, paint], [r.h - low, low + (r.h - low) / 2, wall]] as const) {
      flat(r.w, h, m, 0, y, -d);
      flat(d, h, m, -r.w / 2, y, -d / 2, 0, Math.PI / 2);
      flat(d, h, m, r.w / 2, y, -d / 2, 0, -Math.PI / 2);
    }
    flat(r.w, d, floor, 0, 0, -d / 2, -Math.PI / 2);
    flat(r.w, d, ceil, 0, r.h, -d / 2, Math.PI / 2);
    // the line on the floor that leads the way
    flat(r.w, d * 0.05, mat(color), 0, 0.4, -d * 0.16, -Math.PI / 2);
    const act = furnish(r.id, { u: r.h / 10, w: r.w, d, color, mat, add, g });
    const k = lean(-r.y, r.h);
    return { id: r.id, group: g, at: new Vector3(r.x + r.w / 2, -r.y - r.h, 0), lean: k, center: new Vector3(r.x + r.w / 2, -r.y - r.h * 0.2 + k * d * 0.62, -d * 0.62), mats, dim: 0, dimTo: 0, since: still ? 99 : -1, act };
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
    const glass = new Mesh(new TubeGeometry(curve as never, 420, u * 0.62, 12, true), new MeshLambertMaterial({ color: '#7fc4cf', transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide }));
    world.add(glass);
    const collar = new MeshLambertMaterial({ color: '#56707a' });
    for (let k = 0; k < 24; k++) {
      const c = new Mesh(new TorusGeometry(u * 0.66, u * 0.1, 8, 20), collar);
      const t = k / 24;
      c.position.copy(curve.getPointAt(t));
      c.lookAt(c.position.clone().add(curve.getTangentAt(t)));
      world.add(c);
    }
    capsule = new Group();
    const body = new Mesh(new CapsuleGeometry(u * 0.42, u * 1.1, 6, 14), new MeshLambertMaterial({ color: '#ff5a36', emissive: '#ff5a36', emissiveIntensity: 0.55 }));
    body.rotation.x = Math.PI / 2;
    const band = new Mesh(new CylinderGeometry(u * 0.46, u * 0.46, u * 0.35, 14), new MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.4 }));
    band.rotation.x = Math.PI / 2;
    const glow = new PointLight('#ff8a5c', 9000 * (u / 15) ** 2, u * 16);
    capsule.add(body, band, glow);
    capsule.visible = show;
    world.add(capsule);
  }

  function way(w: Way | null, now = still) {
    current = w;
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
      if (lit && k > reached) r.since = now ? 99 : 0;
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
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    let busy = false;
    // the drawing opens up into rooms, one after the other
    if (!born) born = t;
    const age = (t - born) / 1000;
    rooms.forEach((r, i) => {
      const k = still ? 1 : ease(clamp((age - 0.15 - i * 0.09) / 0.8));
      place(r, Math.max(0.002, k));
      if (k < 1) busy = true;
      if (Math.abs(r.dimTo - r.dim) > 0.004) { r.dim += (r.dimTo - r.dim) * Math.min(1, dt * 7); busy = true; } else r.dim = r.dimTo;
      const soft = hovered && hovered !== r.id ? Math.max(r.dim, 0) : r.dim;
      for (const { m, base } of r.mats) m.color.copy(base).lerp(GREY, soft * 0.62);
      if (r.since >= 0 && r.since < 4) { r.since += dt; busy = true; }
      if (r.since >= 0) r.act(r.since);
    });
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
      speed += (Math.min(1, Math.abs(target - where) * 9) - speed) * Math.min(1, dt * 10);
      where += (target - where) * Math.min(1, dt * 6.5);
      busy = true;
    } else if (show) where = target;
    if (capsule && curve) {
      capsule.visible = show;
      const u = ((where % 1) + 1) % 1;
      capsule.position.copy(curve.getPointAt(u));
      capsule.lookAt(capsule.position.clone().add(curve.getTangentAt(u)));
    }
    for (const a of ['x', 'y'] as const) {
      const to = a === 'x' ? eye.tx : eye.ty;
      if (Math.abs(to - eye[a]) > 0.002) { eye[a] += (to - eye[a]) * Math.min(1, dt * 5); busy = true; }
    }
    // an off-centre view: the camera moves sideways while the front of the building stays where it is
    const D = far(), near = 10, k = near / D;
    const cx = size.w / 2 + eye.x * size.w * 0.38, cy = eyeY() - eye.y * size.h * 0.16;
    camera.position.set(cx, cy, D);
    camera.projectionMatrix.makePerspective(-cx * k, (size.w - cx) * k, -cy * k, (-size.h - cy) * k, near, D * 3);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.render(scene, camera);
    if (busy) wake();
  }
  // nothing is drawn while nothing moves
  function wake() { if (!frame) frame = requestAnimationFrame(draw); }

  return {
    layout(l) {
      size = { w: l.width, h: l.height };
      renderer.setSize(l.width, l.height, false);
      build(l);
      wake();
    },
    way: (w) => way(w),
    look(x, y) { if (!still) { eye.tx = x; eye.ty = y; wake(); } },
    hover(id) { hovered = id; const r = rooms.find((x) => x.id === id); if (r && !still && (r.since < 0 || r.since > 1.6)) { r.since = 0; wake(); } },
    dispose() { cancelAnimationFrame(frame); frame = -1; free(world); renderer.dispose(); },
  };
}

interface Kit {
  /** A tenth of the height of the room. */
  u: number;
  w: number;
  d: number;
  color: string;
  mat: (color: string, more?: object) => MeshLambertMaterial;
  add: (g: BufferGeometry, m: MeshLambertMaterial, x: number, y: number, z: number, parent?: Object3D) => Mesh;
  g: Group;
}

/** What is in the room, and how it moves in the seconds after the question arrives. */
function furnish(id: string, k: Kit): (s: number) => void {
  const { u, w, d, mat, add, g, color } = k;
  const box = (x: number, y: number, z: number) => new BoxGeometry(x * u, y * u, z * u);
  const white = mat('#ffffff'), wood = mat('#d9b78c'), dark = mat('#29414b'), steel = mat('#9fb2b8');
  const pulse = (s: number, at = 0, len = 0.7) => Math.sin(clamp((s - at) / len) * Math.PI);
  const X = w / 2 / u;
  const Z = -d / u;
  const person = (x: number, z: number, coat: string, skin: string, hair: string) => {
    const p = new Group();
    p.position.set(x * u, 0, z * u);
    add(new CapsuleGeometry(0.72 * u, 1.9 * u, 6, 14), mat(coat), 0, 1.75 * u, 0, p);
    add(new SphereGeometry(0.62 * u, 18, 14), mat(skin), 0, 4.05 * u, 0, p);
    const h = add(new SphereGeometry(0.66 * u, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(hair), 0, 4.12 * u, -0.06 * u, p);
    h.rotation.x = -0.25;
    g.add(p);
    return p;
  };
  const desk = (x: number, z: number, len: number, deep = 1.8) => {
    add(box(len, 0.28, deep), wood, x * u, 2.1 * u, z * u);
    for (const s of [-1, 1]) add(box(0.25, 2, deep * 0.9), white, (x + s * (len / 2 - 0.3)) * u, u, z * u);
  };
  const screen = (x: number, y: number, z: number, wide: number, high: number, light: string) => {
    add(box(wide, high, 0.2), dark, x * u, y * u, z * u);
    const m = mat(light, { emissive: light, emissiveIntensity: 0.35 });
    add(new PlaneGeometry((wide - 0.3) * u, (high - 0.3) * u), m, x * u, y * u, (z + 0.13) * u);
    return m;
  };

  switch (id) {
    case 'people': {
      const who = [person(-X * 0.62, Z * 0.42, '#ffffff', '#8a5a3c', '#2a1c16'), person(-X * 0.24, Z * 0.34, '#3f8fd2', '#e9b994', '#7a4a24'), person(X * 0.66, Z * 0.45, '#e3a52c', '#c98d64', '#33231b')];
      desk(X * 0.22, Z * 0.3, X * 0.55);
      const lit = screen(X * 0.22, 3.2, Z * 0.32, 2.6, 1.7, '#8ad1ff');
      return (s) => {
        who.forEach((p, i) => { p.position.y = pulse(s, i * 0.14, 0.45) * u * 0.8; });
        lit.emissiveIntensity = 0.35 + pulse(s, 0.2, 1) * 0.6;
      };
    }
    case 'door': {
      // a doorway in a screen across the room; the doors slide apart
      const z = Z * 0.5;
      for (const s of [-1, 1]) add(box(X - 2.5, 5.6, 0.35), mat('#dfe9ea'), s * (X / 2 + 1.25) * u, 2.8 * u, z * u);
      add(box(5.8, 0.6, 0.6), dark, 0, 5.8 * u, z * u);
      const glass = mat('#9ad0d8', { transparent: true, opacity: 0.75 });
      const doors = [-1, 1].map((s) => add(box(2.45, 5.4, 0.18), glass, s * 1.25 * u, 2.7 * u, z * u));
      const lamp = mat('#ffcf4a', { emissive: '#ffcf4a', emissiveIntensity: 0.5 });
      add(new SphereGeometry(0.32 * u, 14, 10), lamp, 0, 5.8 * u, (z + 0.35) * u);
      person(X * 0.6, Z * 0.26, '#24444f', '#d9a27c', '#1d1613');
      add(box(1.1, 2.6, 0.6), steel, -X * 0.52 * u, 1.3 * u, Z * 0.26 * u);
      screen(-X * 0.52, 3, Z * 0.26, 1.5, 1.1, '#b7f0d8');
      return (s) => {
        const o = ease(clamp((s - 0.1) / 0.5)) * (1 - ease(clamp((s - 2.4) / 0.8)));
        doors.forEach((m, i) => { m.position.x = (i ? 1 : -1) * (1.25 + o * 2.1) * u; });
        lamp.emissiveIntensity = 0.5 + o * 0.5;
      };
    }
    case 'router': {
      // a signpost whose arms turn until one points the way
      const post = new Group();
      post.position.set(0, 0, Z * 0.36 * u);
      g.add(post);
      add(new CylinderGeometry(0.2 * u, 0.2 * u, 5.4 * u, 12), dark, 0, 2.7 * u, 0, post);
      add(new CylinderGeometry(1.2 * u, 1.4 * u, 0.4 * u, 24), steel, 0, 0.2 * u, 0, post);
      const arms = [[1, 4.9, '#c98a12'], [-1, 3.9, '#2f6cc4'], [1, 2.9, '#d5573b']].map(([s, y, c]) => {
        const a = new Group();
        a.position.y = (y as number) * u;
        const m = mat(c as string);
        add(box(3.2, 0.78, 0.22), m, (s as number) * 1.5 * u, 0, 0.2 * u, a);
        const tip = add(new ConeGeometry(0.56 * u, 0.8 * u, 4), m, (s as number) * 3.4 * u, 0, 0.2 * u, a);
        tip.rotation.z = -(s as number) * Math.PI / 2;
        tip.scale.z = 0.3;
        post.add(a);
        return a;
      });
      desk(-X * 0.64, Z * 0.36, X * 0.42);
      screen(-X * 0.64, 3.2, Z * 0.38, 2.4, 1.6, '#a9ecdf');
      person(X * 0.68, Z * 0.42, '#0e8580', '#7a4c31', '#15100e');
      return (s) => { const t = ease(clamp(s / 1.5)); arms.forEach((a, i) => { a.rotation.y = (i % 2 ? -1 : 1) * t * Math.PI * 2 * (s < 90 ? 1 : 0); }); };
    }
    case 'work': {
      // five specialists, each with its own desk and colour
      const step = (X * 1.7) / 5;
      const cubes = ['#2f6cc4', '#d5573b', '#2f7f52', '#8b4a92', '#0e8580'].map((c, i) => {
        const x = -X * 0.85 + step * (i + 0.5);
        const z = Z * (i % 2 ? 0.58 : 0.32);
        add(box(step * 0.74, 1.9, 1.5), white, x * u, 0.95 * u, z * u);
        add(box(step * 0.8, 0.22, 1.7), wood, x * u, 2 * u, z * u);
        const shape = [new BoxGeometry(1.2 * u, 1.2 * u, 1.2 * u), new CylinderGeometry(0.7 * u, 0.7 * u, 1.2 * u, 20), new ConeGeometry(0.8 * u, 1.4 * u, 4), new SphereGeometry(0.72 * u, 18, 14), new TorusGeometry(0.55 * u, 0.24 * u, 10, 20)][i];
        return add(shape, mat(c), x * u, 2.85 * u, z * u);
      });
      return (s) => cubes.forEach((c, i) => { const p = pulse(s, i * 0.13, 0.6); c.position.y = (2.85 + p * 1.1) * u; c.rotation.y = 0.5 + ease(clamp((s - i * 0.13) / 0.9)) * Math.PI; });
    }
    case 'data': {
      // shelves of rules on the left, a machine in the middle, the AI on the right
      add(box(X * 0.72, 5.8, 0.25), wood, -X * 0.58 * u, 2.9 * u, (Z * 0.86) * u);
      const tint = ['#2f6cc4', '#d5573b', '#c98a12', '#2f7f52', '#8b4a92', '#e9eef0'];
      const inks = tint.map((c) => mat(c));
      for (let row = 0; row < 3; row++) {
        add(box(X * 0.72, 0.18, 1.2), wood, -X * 0.58 * u, (0.4 + row * 1.85) * u, (Z * 0.86 + 0.6) * u);
        const n = Math.floor((X * 0.68) / 0.42);
        for (let i = 0; i < n; i++) {
          const h = 1.05 + ((i * 7 + row * 3) % 5) * 0.09;
          add(box(0.34, h, 0.9), inks[(i * 5 + row * 2) % 6], (-X * 0.58 - X * 0.33 + i * 0.42) * u, (0.5 + row * 1.85 + h / 2) * u, (Z * 0.86 + 0.62) * u);
        }
      }
      const lamps: MeshLambertMaterial[] = [];
      for (const s of [0, 1]) {
        add(box(1.7, 5, 1.6), dark, (0.1 + s * 1.95) * u, 2.5 * u, Z * 0.62 * u);
        for (let i = 0; i < 5; i++) { const m = mat('#7df0c0', { emissive: '#7df0c0', emissiveIntensity: 0.3 }); lamps.push(m); add(box(1.15, 0.2, 0.06), m, (0.1 + s * 1.95) * u, (1 + i * 0.8) * u, (Z * 0.62 + 0.83) * u); }
      }
      add(new CylinderGeometry(0.9 * u, 1.15 * u, 1.6 * u, 24), white, X * 0.66 * u, 0.8 * u, Z * 0.4 * u);
      const mind = mat('#b79bff', { emissive: '#8a63ff', emissiveIntensity: 0.4 });
      const ball = add(new SphereGeometry(1.15 * u, 28, 20), mind, X * 0.66 * u, 3 * u, Z * 0.4 * u);
      const ring = add(new TorusGeometry(1.6 * u, 0.09 * u, 8, 40), white, X * 0.66 * u, 3 * u, Z * 0.4 * u);
      ring.rotation.x = 1.25;
      return (s) => {
        lamps.forEach((m, i) => { m.emissiveIntensity = 0.3 + (s < 1.6 ? Math.max(0, Math.sin(s * 14 + i * 1.7)) * 0.7 : 0); });
        ball.scale.setScalar(1 + pulse(s, 0.25, 0.9) * 0.16);
        mind.emissiveIntensity = 0.4 + pulse(s, 0.25, 1.2) * 0.5;
        ring.rotation.z = ease(clamp(s / 1.8)) * 4;
      };
    }
    case 'safety': {
      // the answer lies on a table; a scanner goes over it, then a person looks
      desk(-X * 0.12, Z * 0.36, X * 1.05, 2.6);
      const page = add(box(2, 0.08, 1.7), white, -X * 0.12 * u, 2.3 * u, Z * 0.36 * u);
      for (let i = 0; i < 3; i++) add(box(1.4, 0.04, 0.14), steel, -X * 0.12 * u, 2.37 * u, (Z * 0.36 - 0.45 + i * 0.42) * u);
      const beam = mat('#6fe3a5', { emissive: '#3fd48a', emissiveIntensity: 0.45 });
      const gate = new Group();
      gate.position.z = Z * 0.36 * u;
      g.add(gate);
      for (const s of [-1, 1]) add(box(0.25, 2.3, 0.5), dark, s * 1.3 * u, 3.4 * u, 0, gate);
      add(box(2.85, 0.35, 0.5), beam, 0, 4.6 * u, 0, gate);
      person(X * 0.68, Z * 0.4, '#ffffff', '#e2ae88', '#8d8d8d');
      const board = mat('#2f9d62', { emissive: '#2f9d62', emissiveIntensity: 0.15 });
      add(new CylinderGeometry(1.15 * u, 1.15 * u, 0.25 * u, 28), board, -X * 0.7 * u, 5 * u, (Z + 0.3) * u).rotation.x = Math.PI / 2;
      const tick = new Group();
      tick.position.set(-X * 0.7 * u, 4.95 * u, (Z + 0.55) * u);
      g.add(tick);
      add(box(0.28, 0.8, 0.12), white, -0.36 * u, -0.14 * u, 0, tick).rotation.z = 0.75;
      add(box(0.28, 1.45, 0.12), white, 0.22 * u, 0.1 * u, 0, tick).rotation.z = -0.65;
      return (s) => {
        const t = clamp(s / 1.5);
        gate.position.x = (-X * 0.12 - Math.cos(t * Math.PI * 2) * X * 0.36) * u;
        beam.emissiveIntensity = 0.45 + pulse(s, 0, 1.5) * 0.5;
        page.position.y = 2.3 * u;
        tick.scale.setScalar(1 + pulse(s, 1.3, 0.5) * 0.35);
      };
    }
    default: {
      // the back room: a report card on the wall, and desks for the exam
      const boardW = Math.min(X * 0.6, 12);
      add(box(boardW, 5.6, 0.25), dark, 0, 4.9 * u, (Z + 0.25) * u);
      const bars = [0.5, 0.62, 0.55, 0.78, 0.72, 0.9].map((h, i) => {
        const b = add(new BoxGeometry(boardW * 0.09 * u, 4.4 * h * u, 0.12 * u), mat(i === 2 ? '#ffb45e' : '#7fe0b0'), (-boardW * 0.36 + i * boardW * 0.145) * u, 0, (Z + 0.45) * u);
        return { b, h: 4.4 * h };
      });
      const spread = Math.min(X * 0.8, 26);
      for (const s of [-1, 1]) {
        desk(s * spread * 0.52, Z * 0.4, 4.4);
        desk(s * spread * 0.86, Z * 0.4, 4.4);
        add(box(1.4, 0.08, 1.1), white, s * spread * 0.52 * u, 2.3 * u, Z * 0.4 * u);
        add(box(1.4, 0.08, 1.1), mat(color), s * spread * 0.86 * u, 2.3 * u, Z * 0.4 * u);
        person(s * spread * 0.68, Z * 0.52, s < 0 ? '#5a6c7c' : '#d5573b', s < 0 ? '#c98d64' : '#8a5a3c', '#2a1c16');
      }
      const act = (s: number) => bars.forEach(({ b, h }, i) => { const t = 0.25 + 0.75 * ease(clamp((s - i * 0.1) / 0.7)); b.scale.y = t; b.position.y = (2.5 + (h * t) / 2) * u; });
      act(99);
      return act;
    }
  }
}
