import {
  CapsuleGeometry, CurvePath, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, LineCurve3, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NeutralToneMapping, PCFShadowMap, Path, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, QuadraticBezierCurve3, Scene, ShaderMaterial, Shape, ShapeGeometry,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer, type Object3D, type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TripEnd } from '../../core/types';
import { corners, kit, NIGHT, picture, type Mat } from './kit';
import { clamp, ease, furnish, verdict, type Act, type News } from './rooms';

/**
 * The hospital in 3D: a building without its front wall, one room per segment, and a pneumatic tube that carries the
 * question from room to room. One unit is one CSS pixel, and the front of the building lies exactly on the page: the
 * camera moves, but whatever is at z = 0 stays under its button. So the buttons and their text are ordinary HTML.
 */
export interface Room { id: string; x: number; y: number; w: number; h: number }
export interface Layout { width: number; height: number; rooms: Room[] }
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
  dispose(): void;
}

export const ROOM_COLORS: Record<string, string> = {
  people: '#2f6cc4', door: '#8b4a92', router: '#0e8580', work: '#c98a12', data: '#2f7f52', safety: '#d5573b', quality: '#5a6c7c',
};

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
  act: Act;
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
  scene.environmentIntensity = 0.38;
  scene.add(new HemisphereLight('#ffffff', '#c4d0cc', 0.72));
  const sun = new DirectionalLight('#fff1dc', 1.75);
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

  /** The white front with a hole for every room: it hides the tube where that goes through a wall. */
  function facade(l: Layout) {
    const s = new Shape([[0, 0], [l.width, 0], [l.width, -l.height], [0, -l.height]].map(([x, y]) => new Vector3(x, y)) as never);
    for (const r of l.rooms) {
      const p = new Path();
      p.moveTo(r.x, -r.y); p.lineTo(r.x + r.w, -r.y); p.lineTo(r.x + r.w, -r.y - r.h); p.lineTo(r.x, -r.y - r.h); p.closePath();
      s.holes.push(p);
    }
    const m = new Mesh(new ShapeGeometry(s), new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    world.add(m);
  }

  function room(r: Room): Built {
    const g = new Group();
    const u = r.h / 10;
    const wide = r.w > r.h * 4;
    const d = wide ? r.h * 1.1 : Math.min(r.h * 1.05, r.w * 0.8);
    g.matrixAutoUpdate = false;
    const mats: Mat[] = [];
    const k = kit(g, u, mats);
    const flat = (w: number, h: number, color: string, map: Texture, x: number, y: number, z: number, rx = 0, ry = 0, rough = 0.85) => {
      const o = k.live(new Mesh(new PlaneGeometry(w, h), k.mat(color, { map, roughness: rough })));
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, 0);
      o.receiveShadow = true;
      g.add(o);
    };
    const shade = (sides: [number, number, number, number], reach?: number) => picture(128, 128, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); corners(c, sides, reach); });
    const color = ROOM_COLORS[r.id] ?? '#5a6c7c';
    // hospital corridors are painted in two halves, with a rail to hold on to: the colour of the department below, white above
    const low = r.h * 0.36;
    const wall = '#f7faf8';
    for (const [w, x, z, ry] of [[r.w, 0, -d, 0], [d, -r.w / 2, -d / 2, Math.PI / 2], [d, r.w / 2, -d / 2, -Math.PI / 2]]) {
      const out = new Vector3(ry > 0 ? 1 : ry < 0 ? -1 : 0, 0, ry ? 0 : 1).multiplyScalar(0.6);
      flat(w, r.h, wall, shade([0.3, 0.2, 0, 0.2]), x, r.h / 2, z, 0, ry);
      flat(w, low, color, shade([0, 0.28, 0.4, 0.28]), x + out.x, low / 2, z + out.z, 0, ry, 0.6);
      const long = w / u;
      const rail = k.add(ry ? k.box(0.24, 0.34, long) : k.box(long, 0.34, 0.24), k.mat('#ffffff'), (x + out.x) / u, low / u, (z + out.z) / u);
      rail.castShadow = false;
      const skirt = k.add(ry ? k.box(0.16, 0.45, long) : k.box(long, 0.45, 0.16), k.mat('#ffffff'), (x + out.x) / u, 0.22, (z + out.z) / u);
      skirt.castShadow = false;
    }
    // a shiny floor of tiles, with the line in it that leads the way
    const cols = Math.round(r.w / (u * 1.9)), rows = Math.round(d / (u * 1.9));
    const floor = picture(Math.min(1024, cols * 40), rows * 40, (c) => {
      const { width: W, height: H } = c.canvas;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { c.fillStyle = (i + j) % 2 ? '#e9f0ee' : '#dbe5e3'; c.fillRect((i * W) / cols, (j * H) / rows, W / cols + 1, H / rows + 1); }
      c.fillStyle = color; c.fillRect(0, H * 0.83, W, H * 0.055);
      corners(c, [0.42, 0.3, 0, 0.3], 0.35);
    });
    flat(r.w, d, '#ffffff', floor, 0, 0, -d / 2, -Math.PI / 2, 0, 0.28);
    flat(r.w, d, '#eef3f2', shade([0, 0.2, 0.3, 0.2]), 0, r.h, -d / 2, Math.PI / 2);
    const X = r.w / 2 / u;
    const act = furnish(r.id, k, X, -d / u);
    k.join(g);
    const l = lean(-r.y, r.h);
    const x = { people: -X * 0.24, door: X * 0.62, router: X * 0.7, safety: X * 0.66 }[r.id] ?? 0;
    return {
      id: r.id, group: g, at: new Vector3(r.x + r.w / 2, -r.y - r.h, 0), lean: l, center: new Vector3(r.x + r.w / 2, -r.y - r.h * 0.2 + l * d * 0.62, -d * 0.62), mats,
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
    const glass = new Mesh(new TubeGeometry(curve as never, 420, u * 0.74, 20, true), new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'varying vec3 vN; varying vec3 vP; varying float vUp; void main() { vN = normalize(normalMatrix * normal); vUp = normal.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vP; varying float vUp; void main() { vec3 n = normalize(vN); float f = 1.0 - abs(dot(n, normalize(-vP))); float edge = smoothstep(0.25, 1.0, f); float shine = gl_FrontFacing ? smoothstep(0.9, 1.0, dot(n, normalize(vec3(-0.35, 0.62, 0.7)))) : 0.0; vec3 c = mix(vec3(0.62, 0.86, 0.9), vec3(0.2, 0.5, 0.58), edge); gl_FragColor = vec4(mix(c, vec3(1.0), shine), 0.13 + edge * 0.5 + shine * 0.75); }',
    }));
    glass.renderOrder = 2;
    world.add(glass);
    const metal = new MeshStandardMaterial({ color: '#7d959e', metalness: 0.85, roughness: 0.28 });
    const collar = new TorusGeometry(u * 0.79, u * 0.13, 10, 28);
    for (let q = 0; q < 24; q++) {
      const c = new Mesh(collar, metal);
      const t = q / 24;
      c.position.copy(curve.getPointAt(t));
      c.lookAt(c.position.clone().add(curve.getTangentAt(t)));
      c.castShadow = true;
      world.add(c);
    }
    capsule = new Group();
    const red = new MeshStandardMaterial({ color: '#ff5a36', emissive: '#ff4a22', emissiveIntensity: 0.55, roughness: 0.25 });
    const body = new Mesh(new CapsuleGeometry(u * 0.5, u * 1.15, 8, 20), red);
    const band = new Mesh(new CylinderGeometry(u * 0.54, u * 0.54, u * 0.5, 20), new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 0.3 }));
    body.rotation.x = band.rotation.x = Math.PI / 2;
    // the light is always there and only its strength changes: a light that comes and goes makes every material start over
    glow = new PointLight('#ff8a5c', 0, u * 16);
    glow.userData.full = 6500 * (u / 15) ** 2;
    world.add(glow);
    capsule.add(body, band);
    for (const e of [-1, 1]) { const felt = new Mesh(new TorusGeometry(u * 0.52, u * 0.07, 8, 20), new MeshStandardMaterial({ color: '#22333b' })); felt.position.z = e * u * 0.62; capsule.add(felt); }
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
    // real time, so that a slow device shows fewer pictures and not a slower question
    const dt = Math.min(busyBefore ? 0.25 : 0.03, (t - last) / 1000 || 0.016);
    if (busyBefore) {
      slow += (dt * 1000 - slow) * 0.3;
      count++;
      if (((count > 8 && slow > 45) || (count > 2 && slow > 110)) && less < 2) { less++; count = 0; slow = 0; }
    }
    busyBefore = true;
    last = t;
    let busy = false;
    // the drawing opens up into rooms, one after the other
    if (!born) born = t;
    const age = (t - born) / 1000;
    rooms.forEach((r, i) => {
      const k = still ? 1 : ease(clamp((age - 0.15 - i * 0.09) / 0.8));
      place(r, Math.max(0.002, k));
      if (k < 1) busy = true;
      if (r.since >= 0 && r.since < 4) { r.since += dt; busy = true; }
      r.act(Math.max(0, r.since), news(r));
      if (Math.abs(r.dimTo - r.dim) > 0.004) { r.dim += (r.dimTo - r.dim) * Math.min(1, dt * 7); busy = true; } else r.dim = r.dimTo;
      const soft = hovered && hovered !== r.id ? Math.max(r.dim, 0) : r.dim;
      for (const m of r.mats) {
        if (m.userData.dim) { m.userData.dim.value = soft; continue; }
        m.color.copy(m.userData.base).lerp(NIGHT, soft * 0.5).multiplyScalar(1 - soft * 0.42);
        m.emissiveIntensity = m.userData.glow * (1 - soft * 0.85);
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
    renderer.shadowMap.autoUpdate = !busy || less < 2;
    if (count % 6 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (busy) wake(); else busyBefore = false;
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
    hover(id) { hovered = id; const r = rooms.find((x) => x.id === id); if (r && !still && (r.since < 0 || r.since > 1.6)) { r.since = 0; wake(); } },
    dispose() { gone = true; ready = false; cancelAnimationFrame(frame); frame = -1; free(world); env.dispose(); renderer.dispose(); },
  };
}
