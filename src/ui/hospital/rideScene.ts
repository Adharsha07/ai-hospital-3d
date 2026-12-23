import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, ExtrudeGeometry, Fog, Group,
  HemisphereLight, IcosahedronGeometry, InstancedMesh, Line, LineBasicMaterial, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, PointLight, Points, PointsMaterial, Quaternion, RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TripEnd } from '../../core/types';
import { picture, type Mat } from './kit';
import { clamp, ease, HELPERS, verdict, type Act, type News } from './rooms';
import { glassTube, holed, makeCapsule, ROOM_COLORS, shell } from './shell';

/**
 * The ride: the same rooms stand around a courtyard at dusk, and the camera travels with the capsule. Between two rooms
 * it flies behind it through the tube; in a room it steps back into the courtyard and watches what happens there.
 */
export interface RidePlan { rooms: string[]; stops: string[]; helper?: string; end: TripEnd }
/** The part of the canvas that no text covers, in pixels. */
export interface Free { x: number; y: number; w: number; h: number }
export interface Ride {
  size(w: number, h: number, free: Free): void;
  prepare(): Promise<void>;
  /** Travel to a stop. The one after the last is the way home with the answer. */
  go(stop: number): void;
  pause(on: boolean): void;
  /** Look around: how far the pointer was dragged, in pixels. */
  drag(dx: number, dy: number): void;
  dispose(): void;
}

const H = 240, W = 500, U = H / 10;
/** Where the tube runs through a room, as a share of its height and depth. */
const UP = 0.845, DEEP = 0.62, R = U * 0.78;
const OPENING_S = 3.6, HOP_S = 2.9, HOME_S = 4.2;

interface Place { id: string; group: Group; mats: Mat[]; act: Act; life: (t: number, gaze: number) => void; d: number; x: number; since: number; station: number }
interface Pose { at: Vector3; to: Vector3 }

/** What a polished floor mirrors: more when seen from the side, softer the further away it is, and never like glass. */
const SHINE = {
  name: 'Shine',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: 'uniform mat4 textureMatrix; attribute float gloss; varying vec4 at; varying vec3 view; varying vec3 up; varying float shine; void main() { at = textureMatrix * vec4(position, 1.0); vec4 v = modelViewMatrix * vec4(position, 1.0); view = v.xyz; up = normalMatrix * vec3(0.0, 0.0, 1.0); shine = gloss; gl_Position = projectionMatrix * v; }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec4 at; varying vec3 view; varying vec3 up; varying float shine;
    void main() {
      vec2 p = at.xy / at.w; vec3 sum = vec3(0.0); float all = 0.0;
      for (int i = -3; i <= 3; i++) for (int j = -1; j <= 1; j++) { float k = exp(-float(i * i) * 0.16 - float(j * j) * 0.5); sum += min(texture2D(tDiffuse, p + vec2(float(j) * 0.0016, float(i) * 0.0034)).rgb, vec3(2.0)) * k; all += k; }
      float low = 1.0 - abs(dot(normalize(view), normalize(up)));
      gl_FragColor = vec4(sum / all, shine * (0.06 + 0.42 * low * low * low));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

const smooth = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const between = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

export function createRide(canvas: HTMLCanvasElement, plan: RidePlan, still: boolean, arrived: (stop: number) => void): Ride {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const sharp = Math.min(window.devicePixelRatio || 1, 2);
  let ratio = sharp;
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new Scene();
  scene.fog = new Fog('#b98a86', 2200, 6800);
  const pm = new PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const env = pm.fromScene(studio, 0.04);
  studio.dispose();
  pm.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.34;
  scene.add(new HemisphereLight('#ffeedd', '#8fa9b4', 0.78));
  const sun = new DirectionalLight('#ffe6c6', 1.75);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 50, far: 1700 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.6;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const camera = new PerspectiveCamera(42, 1, 2, 9000);

  /* ---------- the hospital, in a circle ---------- */
  const n = plan.rooms.length;
  const turn = (Math.PI * 2) / n;
  const front = (W + 130) / (2 * Math.tan(turn / 2));
  /** From the middle of the front of a room, seen from the courtyard, to the world. */
  const world = (i: number, x: number, y: number, z: number) => {
    const a = i * turn;
    return new Vector3(Math.sin(a) * (front - z) + Math.cos(a) * x, y, -Math.cos(a) * (front - z) + Math.sin(a) * x);
  };
  /** A soft round spot of light. */
  const pool = picture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#8a8a8a'); g.addColorStop(0.7, '#262626'); g.addColorStop(1, '#000000');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  const outside = new MeshStandardMaterial({ color: '#245a6a', roughness: 0.8 });
  const eaves = new MeshBasicMaterial({ color: '#ffe2ae' });
  const places: Place[] = plan.rooms.map((id, i) => {
    const through = i < n - 1;
    const s = shell({ id, w: W, h: H }, through ? { up: UP, deep: DEEP, r: R * 1.04 } : undefined);
    s.group.position.copy(world(i, 0, 0, 0));
    s.group.rotation.y = -i * turn;
    // from outside: walls with a hole for the tube, and a roof with the number of the room
    const wall = (o: Mesh, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; o.receiveShadow = true; s.group.add(o); };
    for (const e of [-1, 1]) {
      const g = through ? new ExtrudeGeometry(holed(s.d + 12, H + 12, (s.d + 12) * (DEEP - 0.5), H * (UP - 0.5), R * 1.04), { depth: 9, bevelEnabled: false, curveSegments: 20 }) : new BoxGeometry(s.d + 12, H + 12, 9);
      wall(new Mesh(g, outside), e * (W / 2 + (through ? 1 : 6)) + (through && e < 0 ? -9 : 0), H / 2, -s.d / 2, Math.PI / 2);
    }
    wall(new Mesh(new BoxGeometry(W + 20, H + 12, 9), outside), 0, H / 2, -s.d - 6);
    const color = ROOM_COLORS[id] ?? '#5a6c7c';
    const roof = picture(512, 256, (c) => {
      c.fillStyle = color; c.fillRect(0, 0, 512, 256);
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 10; c.strokeRect(16, 16, 480, 224);
      c.fillStyle = '#fff'; c.font = '800 170px "Atkinson Hyperlegible Next Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(i + 1), 256, 136);
    });
    const top = new Mesh(new BoxGeometry(W + 20, 14, s.d + 14), [outside, outside, new MeshStandardMaterial({ map: roof, roughness: 0.7 }), outside, new MeshStandardMaterial({ color, roughness: 0.6 }), outside]);
    wall(top, 0, H + 9, -s.d / 2 + 2);
    // a line of light under the edge of the roof, and light that falls out of the room onto the stones
    wall(new Mesh(new BoxGeometry(W + 8, 3, 3), eaves), 0, H + 1, 7);
    const spill = new Mesh(new PlaneGeometry(W * 1.25, 230), new MeshBasicMaterial({ map: pool, color: '#e8a268', transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, fog: false }));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(0, -1.5, 70);
    s.group.add(spill);
    scene.add(s.group);
    return { id, group: s.group, mats: s.mats, act: s.act, life: s.life, d: s.d, x: s.x, since: still ? 99 : -1, station: 0 };
  });

  /* ---------- the tube ---------- */
  const points: Vector3[] = [];
  places.forEach((p, i) => {
    const y = H * UP, z = -p.d * DEEP;
    // the AI is marked behind the scenes: a question passes over that room and never goes in
    const xs: [number, number, number][] = i === n - 1 ? [[-W * 0.3, H * 1.42, z], [W * 0.3, H * 1.42, z]] : [[-W * 0.56, y, z], [0, y, z], [W * 0.56, y, z]];
    xs.forEach(([x, up, deep]) => points.push(world(i, x, up, deep)));
  });
  // it starts in the middle of the first room
  points.push(points.shift()!);
  const curve = new CatmullRomCurve3(points, true, 'centripetal');
  curve.arcLengthDivisions = 900;
  const N = 1200;
  const dense = curve.getSpacedPoints(N);
  places.forEach((p, i) => {
    if (!i || i === n - 1) return;
    const c = world(i, 0, H * UP, -p.d * DEEP);
    let best = 0;
    dense.forEach((q, k) => { if (q.distanceToSquared(c) < dense[best].distanceToSquared(c)) best = k; });
    p.station = best / N;
  });
  const glass = new Mesh(new TubeGeometry(curve, 700, R, 24, true), glassTube());
  glass.renderOrder = 2;
  scene.add(glass);
  const RINGS = 84;
  const steel = new InstancedMesh(new TorusGeometry(R * 1.03, U * 0.11, 8, 32), new MeshStandardMaterial({ color: '#8ba3ac', metalness: 0.8, roughness: 0.28 }), RINGS);
  const lit = new InstancedMesh(new TorusGeometry(R * 0.97, U * 0.045, 6, 32), new MeshBasicMaterial({ color: '#ffffff' }), RINGS);
  const posed = new Matrix4(), spun = new Quaternion(), one = new Vector3(1, 1, 1), ahead = new Vector3(0, 0, 1);
  for (let i = 0; i < RINGS; i++) {
    posed.compose(curve.getPointAt(i / RINGS), spun.setFromUnitVectors(ahead, curve.getTangentAt(i / RINGS)), one);
    steel.setMatrixAt(i, posed);
    lit.setMatrixAt(i, posed);
    lit.setColorAt(i, new Color('#8fd8de'));
  }
  scene.add(steel, lit);
  const capsule = makeCapsule(U * 0.92);
  scene.add(capsule);
  const glow = new PointLight('#ff8a5c', 15000, U * 15);
  scene.add(glow);

  /* ---------- outside: a courtyard, the town and the evening ---------- */
  /** Rings of stone around the middle, as in the square in front of a hospital. */
  const paving = () => picture(1024, 1024, (c) => {
    c.fillStyle = '#c9c6bd'; c.fillRect(0, 0, 1024, 1024);
    c.translate(512, 512);
    for (let q = 0; q < 14; q++) {
      const r = 330 + q * 13, parts = Math.round(r / 5.5);
      for (let i = 0; i < parts; i++) {
        const a = ((i + (q % 2) / 2) / parts) * Math.PI * 2, tone = ['#d6d1c5', '#cbc7bd', '#dedacf', '#c2c0b8'][(i * 7 + q * 3) % 4];
        c.strokeStyle = tone; c.lineWidth = 12; c.beginPath(); c.arc(0, 0, r, a + 0.004, a + (Math.PI * 2) / parts - 0.004); c.stroke();
      }
    }
  });
  const sky = picture(1024, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    for (const [at, color] of [[0, '#0a1f2b'], [0.2, '#123c4c'], [0.33, '#2b6477'], [0.41, '#8d8a96'], [0.46, '#f0977c'], [0.495, '#ffd09c'], [0.52, '#c98c82'], [1, '#4d6a6c']] as const) g.addColorStop(at, color);
    c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
    c.fillStyle = '#fff';
    for (let i = 0; i < 220; i++) { c.globalAlpha = 0.25 + ((i * 7) % 10) / 14; const r = i % 9 ? 1.3 : 2; c.fillRect((i * 389) % 1024, (i * 97) % 165, r, r); }
    // long thin clouds, lit from below
    for (let i = 0; i < 26; i++) {
      const x = (i * 211) % 1024, y = 186 + ((i * 17) % 52), long = 46 + ((i * 31) % 60);
      c.globalAlpha = 0.16 + ((i * 3) % 5) * 0.05;
      c.fillStyle = y > 212 ? '#ffc9a0' : '#d99b98';
      for (const dx of [-1024, 0, 1024]) { c.beginPath(); c.ellipse(x + dx, y, long, 2.4 + (i % 3), 0, 0, 7); c.fill(); }
    }
    c.globalAlpha = 1;
  });
  scene.add(new Mesh(new SphereGeometry(7000, 40, 24), new MeshBasicMaterial({ map: sky, side: BackSide, fog: false, toneMapped: false })));
  const flat = (o: Mesh, y: number) => { o.rotation.x = -Math.PI / 2; o.position.y = y; o.receiveShadow = true; scene.add(o); };
  flat(new Mesh(new CircleGeometry(6500, 64), new MeshStandardMaterial({ color: '#3f7a66', roughness: 1 })), -6);
  flat(new Mesh(new CircleGeometry(front + 70, 64), new MeshStandardMaterial({ map: paving(), roughness: 0.9 })), -4);
  flat(new Mesh(new RingGeometry(front * 0.2, front * 0.62, 64), new MeshStandardMaterial({ color: '#4f9b72', roughness: 1 })), -2);
  // a cross of stone in the middle, as a helicopter would see it
  // It shines at the bottom of a fountain.
  const POOL = front * 0.17;
  const cross = new MeshBasicMaterial({ color: '#ff6a48' });
  for (const [w, d] of [[1, 0.31], [0.31, 1]]) flat(new Mesh(new PlaneGeometry(w * POOL, d * POOL), cross), w > d ? 6 : 6.2);
  flat(new Mesh(new CircleGeometry(POOL, 48), new MeshStandardMaterial({ color: '#0f5c6e', emissive: '#1a8da0', emissiveIntensity: 0.55, roughness: 0.2 })), 5);
  const rim = new Mesh(new TorusGeometry(POOL + 5, 9, 12, 64), new MeshStandardMaterial({ color: '#efe6d6', roughness: 0.6 }));
  flat(rim, 7); rim.castShadow = true;
  const DROPS = 260;
  const water = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(DROPS * 3), 3)), new PointsMaterial({ color: '#c8f4ff', size: 5, transparent: true, opacity: 0.85, depthWrite: false, map: pool, blending: AdditiveBlending }));
  water.frustumCulled = false;
  scene.add(water);
  /** Ten jets in a ring, each an arc towards the middle, and one that goes straight up. */
  function splash(t: number) {
    const at = water.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < DROPS; i++) {
      const jet = i % 13, s = (t * 0.62 + i * 0.6180339) % 1, high = 4 * s * (1 - s);
      const a = (Math.min(jet, 9) / 10) * Math.PI * 2, r = jet < 10 ? POOL * (0.88 - 0.62 * s) : POOL * 0.1 * s;
      const b = jet < 10 ? a : i;
      at.setXYZ(i, Math.cos(b) * r, 7 + high * (jet < 10 ? 46 : 92), Math.sin(b) * r);
    }
    at.needsUpdate = true;
  }
  splash(0);
  // small lights that drift over the lawn
  const FLIES = 70;
  const flies = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(FLIES * 3), 3)), new PointsMaterial({ color: '#ffd98a', size: 9, transparent: true, opacity: 0.9, depthWrite: false, map: pool, blending: AdditiveBlending }));
  flies.frustumCulled = false;
  scene.add(flies);
  function drift(t: number) {
    const at = flies.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < FLIES; i++) {
      const a = i * 2.399 + Math.sin(t * 0.13 + i) * 0.12, r = front * (0.25 + ((i * 37) % 60) / 100);
      at.setXYZ(i, Math.sin(a) * r, 24 + ((i * 29) % 90) + Math.sin(t * 0.7 + i * 1.3) * 12, Math.cos(a) * r);
    }
    at.needsUpdate = true;
  }
  drift(0);
  // strings of lights along the roofs
  const PER = 13, HANG = H + 74, posts: Vector3[] = [];
  for (let i = 0; i < n; i++) for (const e of [-1, 1]) posts.push(world(i, e * (W / 2 + 4), HANG, 4));
  const bulbs = new InstancedMesh(new SphereGeometry(3.6, 10, 8), new MeshBasicMaterial({ color: '#ffffff', fog: false, toneMapped: false }), n * PER);
  const wires: Vector3[] = [];
  for (let i = 0; i < n; i++) for (let q = 0; q < PER; q++) {
    const s = q / (PER - 1), p = posts[i * 2].clone().lerp(posts[i * 2 + 1], s);
    p.y -= 4 * s * (1 - s) * 34;
    wires.push(p);
    bulbs.setMatrixAt(i * PER + q, new Matrix4().makeTranslation(p.x, p.y - 5, p.z));
    bulbs.setColorAt(i * PER + q, new Color(['#ffe6b0', '#ffb27a', '#ffe6b0', '#ff8a66', '#ffe6b0', '#8fe0e0'][(q + i) % 6]));
  }
  scene.add(bulbs, new Line(new BufferGeometry().setFromPoints([...wires, wires[0]]), new LineBasicMaterial({ color: '#16323d' })));
  for (const p of posts) {
    const mast = new Mesh(new CylinderGeometry(2.4, 2.4, HANG - H, 8), outside);
    mast.position.set(p.x, (HANG + H) / 2, p.z);
    scene.add(mast);
  }
  // lamps on the lawn, each with its own spot of light, and flower beds between them
  const post = new MeshStandardMaterial({ color: '#173642', roughness: 0.5 }), bulb = new MeshBasicMaterial({ color: '#fff0c8', fog: false, toneMapped: false });
  const shine = new SpriteMaterial({ map: pool, color: '#ffb868', transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  const blooms = ['#ff8a66', '#ffcf4a', '#ffffff', '#c58ad0'].map((color) => new MeshStandardMaterial({ color, roughness: 0.8 }));
  const hedge = new MeshStandardMaterial({ color: '#2f7a55', roughness: 0.95 });
  for (let i = 0; i < n; i++) {
    // between two rooms, where they never hide one
    const a = (i + 0.5) * turn, x = Math.sin(a), z = -Math.cos(a), far = front * 0.8;
    const pole = new Mesh(new CylinderGeometry(2.6, 4, 116, 10), post), lamp = new Mesh(new SphereGeometry(11, 18, 14), bulb), aura = new Sprite(shine);
    pole.position.set(x * far, 54, z * far); pole.castShadow = true;
    lamp.position.set(x * far, 118, z * far);
    aura.position.copy(lamp.position); aura.scale.setScalar(130);
    const spot = new Mesh(new PlaneGeometry(300, 300), new MeshBasicMaterial({ map: pool, color: '#c98a4e', transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, fog: false }));
    spot.rotation.x = -Math.PI / 2; spot.position.set(x * far, -1, z * far);
    const bed = new Mesh(new TorusGeometry(26, 9, 8, 24), hedge);
    bed.rotation.x = -Math.PI / 2; bed.position.set(x * far, 2, z * far); bed.receiveShadow = true;
    scene.add(pole, lamp, aura, spot, bed);
    for (let q = 0; q < 14; q++) {
      const b = q * 2.399, r = 8 + (q % 4) * 5, flower = new Mesh(new IcosahedronGeometry(4 + (q % 3), 1), blooms[(q + i) % 4]);
      flower.position.set(x * far + Math.cos(b) * r, 6 + (q % 3) * 2, z * far + Math.sin(b) * r);
      scene.add(flower);
    }
  }
  const leaves = ['#2c7354', '#4a9468', '#6fae78'].map((color) => new MeshStandardMaterial({ color, roughness: 0.9 }));
  const bark = new MeshStandardMaterial({ color: '#7a5a43', roughness: 1 });
  for (let i = 0; i < 44; i++) {
    // behind the building, where a tree is never in the way
    const a = i * 2.399, far = front + 420 + ((i * 53) % 9) * 95, s = 0.85 + ((i * 7) % 5) * 0.16;
    const tree = new Group();
    const trunk = new Mesh(new CylinderGeometry(9, 13, 90, 8), bark), crown = new Mesh(new IcosahedronGeometry(58, 2), leaves[i % 3]);
    trunk.position.y = 40; crown.position.y = 128; crown.scale.y = 1.15;
    // a few smaller balls make it a tree and not a lollipop
    for (let q = 0; q < 4; q++) {
      const part = new Mesh(new IcosahedronGeometry(30 + (q % 2) * 7, 2), leaves[(i + q) % 3]);
      part.position.set(Math.cos(q * 1.9 + i) * 42, 112 + q * 21, Math.sin(q * 1.9 + i) * 42);
      tree.add(part);
    }
    tree.add(trunk, crown);
    tree.position.set(Math.sin(a) * far, 0, -Math.cos(a) * far);
    tree.scale.setScalar(s);
    scene.add(tree);
  }
  const windows = picture(128, 256, (c) => {
    // darker towards the sky, with haze between the houses
    const wall = c.createLinearGradient(0, 0, 0, 256);
    wall.addColorStop(0, '#21495a'); wall.addColorStop(1, '#8f7f86');
    c.fillStyle = wall; c.fillRect(0, 0, 128, 256);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 12; y++) { const on = (x * 7 + y * 5 + ((x * y) % 3)) % 7 < 3; c.fillStyle = on ? (x + y) % 3 ? '#e9bd84' : '#cf9470' : '#33596a'; c.fillRect(10 + x * 23, 12 + y * 20, 13, 11); }
  });
  // the moon, and hills far away
  const moon = new Mesh(new CircleGeometry(150, 40), new MeshBasicMaterial({ color: '#fff3d8', fog: false, toneMapped: false })), aura = new Sprite(new SpriteMaterial({ map: pool, color: '#c9a98c', transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false, fog: false }));
  moon.position.set(2300, 2050, -5600); moon.lookAt(0, 300, 0);
  aura.position.copy(moon.position).multiplyScalar(0.99); aura.scale.setScalar(1300);
  scene.add(moon, aura);
  const ridge = new MeshBasicMaterial({ color: '#5f6f7e', fog: false });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.1, hill = new Mesh(new SphereGeometry(1, 24, 10), ridge);
    hill.scale.set(1150 + ((i * 31) % 5) * 130, 420 + ((i * 47) % 6) * 75, 300);
    hill.position.set(Math.sin(a) * 5600, -40, -Math.cos(a) * 5600);
    hill.rotation.y = -a;
    scene.add(hill);
  }
  const TOWN = 84;
  const town = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ map: windows }), TOWN);
  for (let i = 0; i < TOWN; i++) {
    const a = (i / TOWN) * Math.PI * 2, far = 2300 + ((i * 37) % 11) * 170, tall = 230 + ((i * 29) % 11) * 50 + (i % 17 === 0 ? 260 : 0);
    town.setMatrixAt(i, posed.compose(new Vector3(Math.sin(a) * far, tall / 2 - 10, Math.cos(a) * far), spun.setFromAxisAngle(new Vector3(0, 1, 0), a), new Vector3(200 + ((i * 11) % 5) * 26, tall, 180)));
  }
  scene.add(town);

  /* ---------- a shine on the floors and the stones: the hospital once more, upside down ---------- */
  const ground: number[] = [], shiny: number[] = [];
  const piece = (gloss: number, ...corner: Vector3[]) => corner.slice(2).forEach((c, i) => { for (const p of [corner[0], corner[i + 1], c]) { ground.push(p.x, -p.z, 0); shiny.push(gloss); } });
  const middle = new Vector3(), side = front * Math.tan(turn / 2);
  places.forEach((p, i) => {
    piece(0.55, middle, world(i, side, 0, 0), world(i, -side, 0, 0));
    piece(1, world(i, -W / 2, 0, 0), world(i, W / 2, 0, 0), world(i, W / 2, 0, -p.d), world(i, -W / 2, 0, -p.d));
  });
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(ground), 3)).setAttribute('gloss', new BufferAttribute(new Float32Array(shiny), 1));
  const mirror = new Reflector(shape, { textureWidth: 1024, textureHeight: 640, multisample: 0, clipBias: 0.001, shader: SHINE });
  Object.assign(mirror.material, { transparent: true, depthWrite: false, side: DoubleSide });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = 0.7;
  mirror.renderOrder = 0;
  scene.add(mirror);

  /* ---------- how it ends ---------- */
  const last = plan.stops.length - 1;
  const home = plan.end === 'answer';
  const final = home ? last + 1 : last;
  const roomOf = (stop: number) => places[Math.max(0, plan.rooms.indexOf(plan.stops[stop > last ? 0 : stop]))];
  const goal = roomOf(final);
  const sign = new Mesh(new PlaneGeometry((H * 0.32 * 192) / 224, H * 0.32), new MeshBasicMaterial({ map: verdict(plan.end), transparent: true, toneMapped: false, depthTest: false }));
  sign.position.set(goal.x, H * 0.68, -goal.d * 0.18);
  sign.renderOrder = 5;
  sign.visible = false;
  goal.group.add(sign);
  const PAPERS = 110;
  const papers = home && !still ? new InstancedMesh(new PlaneGeometry(9, 6), new MeshBasicMaterial({ side: 2 }), PAPERS) : null;
  if (papers) {
    const inks = Object.values(ROOM_COLORS).map((c) => new Color(c));
    for (let i = 0; i < PAPERS; i++) papers.setColorAt(i, i % 4 ? inks[i % inks.length] : new Color('#ffcf4a'));
    papers.instanceMatrix.setUsage(DynamicDrawUsage);
    papers.frustumCulled = false;
    papers.visible = false;
    goal.group.add(papers);
  }

  /* ---------- the camera ---------- */
  const view = { w: 1, h: 1, free: { x: 0, y: 0, w: 1, h: 1 } as Free, to: null as Free | null };
  const look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0 };
  let stop = -1;
  let where = 0, from = 0, target = 0;
  let trip = 1, long = 1;
  /** Wider while flying, which makes it feel faster. */
  let lens = 42;
  let there = 0;
  let clock = 0;
  let paused = false, ready = false, gone = false;
  let frame = 0, before = 0, slow = 16, seen = 0;
  const start: Pose = { at: new Vector3(), to: new Vector3() };
  const pose: Pose = { at: new Vector3(), to: new Vector3() };

  const upright = () => view.free.w < view.free.h * 1.05;
  /** The room stands in the middle of the part without text, and slides there when the text grows. */
  function frameUp(step: number) {
    if (!view.to) return;
    const f = view.free, t = view.to;
    for (const k of ['x', 'y', 'w', 'h'] as const) f[k] = Math.abs(t[k] - f[k]) < 0.5 ? t[k] : f[k] + (t[k] - f[k]) * step;
    camera.setViewOffset(view.w, view.h, view.w / 2 - (f.x + f.w / 2), view.h / 2 - (f.y + f.h / 2), view.w, view.h);
  }
  /** From the courtyard into a room: the whole room on a wide screen, its busiest part on a phone. */
  function inRoom(s: number): Pose {
    const p = roomOf(s), i = places.indexOf(p);
    const part = upright() ? 0.74 : 1.12;
    const perPixel = (W * part) / view.free.w;
    const high = (H * 1.28) / view.free.h;
    const far = (Math.max(perPixel, high) * view.h) / 2 / Math.tan((lens * Math.PI) / 360);
    let x = 0;
    if (p.id === 'work' && plan.helper) x = (HELPERS.findIndex(([h]) => h === plan.helper) - 2) * W * 0.11;
    else if (s === final) x = p.x * 0.45;
    else if (upright()) x = { people: -30, safety: 30, data: 40 }[p.id] ?? 0;
    // a slow step forward while watching
    const near = still ? 1 : 1 - 0.1 * smooth(there / 7);
    const sway = still ? 0 : Math.sin(clock * 0.35) * 0.05;
    const yaw = look.yaw + sway, pitch = Math.max(-0.05, 0.13 + look.pitch);
    const to = new Vector3(x, H * 0.47, -p.d * 0.3);
    const eye = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far * near).add(to);
    return { at: world(i, eye.x, eye.y, eye.z), to: world(i, to.x, to.y, to.z) };
  }
  const turned = (u: number) => ((u % 1) + 1) % 1;
  const metre = 1 / curve.getLength();
  /** Inside the tube, right behind the capsule. */
  const behind = (): Pose => ({ at: curve.getPointAt(turned(where - 125 * metre)).add(new Vector3(0, R * 0.5, 0)), to: curve.getPointAt(turned(where + 60 * metre)) });
  const above = (): Pose => {
    const k = upright() ? 1.55 : 1;
    return { at: new Vector3(front * 0.5, front * 1.75 * k, front * 2.15 * k), to: new Vector3(0, 0, 0) };
  };
  const mix = (a: Pose, b: Pose, t: number): Pose => ({ at: a.at.clone().lerp(b.at, t), to: a.to.clone().lerp(b.to, t) });

  const news = (p: Place): News => ({ helper: plan.helper, end: stop >= last && p === roomOf(last) ? plan.end : undefined });

  function arrive() {
    trip = 1;
    there = 0;
    where = target;
    roomOf(stop).since = still ? 99 : 0;
    arrived(stop);
  }

  function draw(t: number) {
    frame = 0;
    const real = Math.min(0.25, (t - before) / 1000 || 0.016);
    before = t;
    const dt = paused || still ? 0 : real;
    // a slow device gets fewer pixels
    if (!still && ++seen > 6) {
      slow += (real * 1000 - slow) * 0.08;
      if (slow > 36 && mirror.visible) { mirror.visible = false; slow = 16; seen = 0; }
      else if (slow > 36 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.75); renderer.setPixelRatio(ratio); slow = 16; seen = 0; }
    }
    clock += dt;
    frameUp(still ? 1 : Math.min(1, real * 5));
    for (const [now, to] of [['yaw', 'tYaw'], ['pitch', 'tPitch']] as const) look[now] = still ? look[to] : look[now] + (look[to] - look[now]) * Math.min(1, real * 9);

    if (trip < 1) {
      trip = Math.min(1, trip + dt / long);
      where = from + (target - from) * between(trip, stop === 0 ? 0.99 : 0.2, 0.86);
      const room = inRoom(stop);
      if (stop === 0) Object.assign(pose, mix(above(), room, between(trip, 0.18, 1)));
      else {
        const tube = behind();
        Object.assign(pose, trip < 0.5 ? mix(start, tube, between(trip, 0, 0.32)) : mix(tube, room, between(trip, 0.74, 1)));
      }
      if (trip >= 1) arrive();
    } else {
      there += dt;
      Object.assign(pose, inRoom(stop));
    }

    const wider = trip < 1 && stop > 0 ? 20 * between(trip, 0.05, 0.4) * (1 - between(trip, 0.7, 1)) : 0;
    if (camera.fov !== lens + wider) { camera.fov = lens + wider; camera.updateProjectionMatrix(); }

    const u = turned(where);
    capsule.position.copy(curve.getPointAt(u));
    capsule.lookAt(capsule.position.clone().add(curve.getTangentAt(u)));
    capsule.rotateZ(where * 60);
    glow.position.copy(capsule.position);
    // a wave of light runs along the tube with the capsule
    for (let i = 0; i < RINGS; i++) {
      const gap = Math.abs(turned(i / RINGS - u + 0.5) - 0.5);
      const passed = i / RINGS <= where + 0.001;
      lit.setColorAt(i, tone.set(passed ? '#ff9a78' : '#8fd8de').lerp(WHITE, Math.max(0, 1 - gap * 28)));
    }
    lit.instanceColor!.needsUpdate = true;

    for (const p of places) {
      if (p.since >= 0 && p.since < 90) p.since = Math.min(90, p.since + dt);
      p.act(Math.max(0, p.since), news(p));
      if (!still) p.life(clock, 0);
      for (const m of p.mats) if (!m.userData.dim) { m.color.copy(m.userData.base); m.emissiveIntensity = m.userData.glow; }
    }
    if (!still) { splash(clock); drift(clock); }
    const over = stop === final && trip >= 1;
    sign.visible = over;
    if (over) {
      const s = still ? 1 : clamp((there - 0.35) / 0.5);
      sign.scale.setScalar(Math.max(0.001, s >= 1 ? 1 + Math.sin(clock * 2) * 0.02 : 1 + 2.7 * (s - 1) ** 3 + 1.7 * (s - 1) ** 2));
    }
    // a refusal turns the light of the capsule red and lets it beat
    const no = over && plan.end === 'refused';
    glow.color.set(no ? '#ff2a1a' : '#ff8a5c');
    glow.intensity = no ? 26000 + Math.sin(clock * 6) * 16000 : 15000;
    if (papers) {
      papers.visible = over && there < 6;
      if (papers.visible) {
        for (let i = 0; i < PAPERS; i++) {
          const a = i * 2.399, r = 40 + ((i * 37) % 23) * 8, s = Math.max(0, there - 0.35 - (i % 9) * 0.03);
          const fly = ease(clamp(s / 1.1));
          const y = H * (0.5 + 0.42 * fly * (0.55 + ((i * 13) % 10) / 14)) - Math.max(0, s - 0.6) * (34 + (i % 5) * 9);
          posed.compose(new Vector3(Math.cos(a) * r * fly + Math.sin(s * 2 + i) * 8, y, -goal.d * 0.25 + Math.sin(a) * r * 0.55 * fly), spun.setFromAxisAngle(new Vector3(Math.sin(i), Math.cos(i), 0.4).normalize(), s * (3 + (i % 4)) + i), s > 0 && y > 2 ? one : NONE);
          papers.setMatrixAt(i, posed);
        }
        papers.instanceMatrix.needsUpdate = true;
      }
    }

    camera.position.copy(pose.at);
    camera.lookAt(pose.to);
    // the sun stands behind the shoulder of the visitor, so every room is lit from its open side
    const at = roomOf(Math.max(0, stop)), i = places.indexOf(at);
    sun.position.lerp(world(i, -330, 620, 520), still || sun.position.y < 1 ? 1 : Math.min(1, dt * 2.5));
    sun.target.position.lerp(world(i, 0, 60, -100), still ? 1 : Math.min(1, dt * 2.5));
    if (still || seen % 3 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    if (!still && !(paused && settled())) wake();
  }
  const tone = new Color(), WHITE = new Color('#ffffff'), NONE = new Vector3(0, 0, 0);
  const settled = () => Math.abs(look.yaw - look.tYaw) + Math.abs(look.pitch - look.tPitch) < 0.002 && (['x', 'y', 'w', 'h'] as const).every((k) => view.free[k] === view.to?.[k]);
  function wake() { if (!frame && ready && !gone) frame = requestAnimationFrame(draw); }

  const free = (o: Object3D) => o.traverse((c) => {
    const m = c as Mesh;
    m.geometry?.dispose();
    for (const x of ([] as Material[]).concat(m.material ?? [])) { ((x as MeshStandardMaterial).map as CanvasTexture | null)?.dispose(); x.dispose(); }
  });

  return {
    size(w, h, f) {
      const same = view.to && w === view.w && h === view.h;
      Object.assign(view, { w, h, to: f });
      if (same) return wake();
      Object.assign(view.free, f);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = lens = w < h ? 56 : 42;
      frameUp(1);
      camera.updateProjectionMatrix();
      wake();
    },
    async prepare() {
      await renderer.compileAsync(scene, camera);
      if (gone) return;
      ready = true;
      before = performance.now();
      wake();
    },
    go(s) {
      const p = roomOf(s);
      const opening = stop < 0;
      start.at.copy(pose.at); start.to.copy(pose.to);
      from = stop > last ? 0 : turned(where);
      target = s > last ? 1 : p.station;
      stop = s;
      // whoever goes back, or starts again, sees it happen again
      places.forEach((x) => { const k = plan.stops.indexOf(x.id); if (!still && (k < 0 || k >= s)) x.since = -1; });
      look.tYaw = look.tPitch = 0;
      there = 0;
      long = s === 0 ? OPENING_S * (opening ? 1 : 0.7) : s > last ? HOME_S : HOP_S;
      if (s === 0) { from = target = where = 0; }
      if (still) arrive(); else trip = 0;
      wake();
    },
    pause(on) { paused = on; before = performance.now(); wake(); },
    drag(dx, dy) {
      look.tYaw = Math.max(-0.75, Math.min(0.75, look.tYaw - dx * 0.0045));
      look.tPitch = Math.max(-0.12, Math.min(0.5, look.tPitch + dy * 0.0035));
      wake();
    },
    dispose() { gone = true; cancelAnimationFrame(frame); mirror.dispose(); free(scene); env.dispose(); renderer.dispose(); },
  };
}
